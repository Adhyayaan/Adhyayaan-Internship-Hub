/**
 * Imports a sanitized snapshot of the monolith's database into the local service databases (docs/local-development.md,
 * "Importing a snapshot"). The temporary copy always lives in the compose Postgres on 127.0.0.1:15432; the service
 * databases are the compose ones too, or, with .local/remote.env, the remote <prefix>_<service> ones (targetUrl).
 *
 *   pnpm local import <snapshot.dump|snapshot.sql> [--dev-password <password>] [--replace] [--keep-temp]
 *
 * 1. Restores the snapshot (pg_dump custom format or plain SQL) into a new temporary database, adhyayaan_import_<time>.
 * 2. Sanitizes the temporary copy (unless exact: a cutover rehearsal, with local email capture on), whatever the snapshot claims: sessions, sign-up codes and reset tokens are deleted,
 *    Google tokens cleared, every email becomes learner-<hash>@example.invalid (the same address in every table).
 *    --dev-password sets every account's password to the given one (the same scrypt format the app uses).
 * 3. Builds Profile's tables from the existing activity (src/lib/profile-backfill.ts), which needs every table in one database.
 * 4. Copies each service's own tables into its database: same ids, timestamps and values, columns both schemas have.
 *    A column only the snapshot has stops the import (that data would be lost); a column only the new schema has
 *    takes its default. Tables of the old plumbing (event_deliveries, event_failures) are not copied.
 * 5. Verifies: identical row counts and checksums per table, no broken foreign key inside a service, no reference to a
 *    learner or enrolment that does not exist, sequences past every copied id, the storage references kept.
 * The CLI then starts the stack and fills the projections from Identity and Learning over gRPC (tools/projection-backfill.mts).
 */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, openSync, readSync, closeSync } from "node:fs";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { CROSS_SERVICE_REFERENCES } from "@workspace/db/schema";
import { TABLE_OWNERS } from "../src/services/data-ownership.ts";
import { PLATFORM_SLICES } from "../src/services/platform-slices.ts";
import { adminUrl, databaseOf, LOCAL } from "./local-config.mts";
import { SERVICES, type Service } from "./migrate.mts";

const scrypt = promisify(scryptCallback) as (password: string, salt: string, length: number) => Promise<Buffer>;
const repo = path.join(import.meta.dirname, "../../..");
const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;
const BATCH = 1000;

export class ImportRefused extends Error {}

export type ImportOptions = {
  snapshot: string;
  devPassword?: string;
  replace?: boolean;
  keepTemp?: boolean;
  log?: (line: string) => void;
  /** Tests: the compose project's postgres service (default: deploy/local/compose.yaml). */
  composeFile?: string;
  /** Database name prefix of the service databases (default adhyayaan; the integration test uses its own). */
  prefix?: string;
  /** Where each service's database is, when not in the compose Postgres (remote infrastructure). */
  targetUrl?: (service: Service) => string;
  /** Copy as it is: nothing masked or removed. Only with email captured locally (the CLI checks). */
  exact?: boolean;
};

export type ImportReport = {
  tempDatabase: string;
  tables: Record<string, { service: Service; rows: number }>;
  skippedSourceTables: string[];
  newTables: string[];
  storageReferences: Record<string, number>;
  sequences: Record<string, number>;
  profileActivity: number;
};

async function connect(database: string) {
  const client = new pg.Client({ connectionString: adminUrl(database), application_name: "adhyayaan-import" });
  await client.connect();
  return client;
}

/** Same format as hashPassword in src/lib/auth.ts (salt:hex, scrypt, 64 bytes), so sign-in accepts it. */
export async function devPasswordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

function composeArgs(file?: string) {
  return ["compose", "-f", file ?? path.join(repo, "deploy/local/compose.yaml")];
}

/** pg_restore or psql inside the postgres container, the snapshot on stdin (works the same on every OS). */
async function restore(snapshot: string, database: string, composeFile?: string) {
  const header = Buffer.alloc(5);
  const fd = openSync(snapshot, "r");
  readSync(fd, header, 0, 5, 0);
  closeSync(fd);
  const custom = header.toString("latin1") === "PGDMP";
  const tool = custom
    ? ["pg_restore", "--no-owner", "--no-privileges", "--no-comments", "--exit-on-error", "-U", LOCAL.pgAdmin, "-d", database]
    : ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", LOCAL.pgAdmin, "-d", database];
  await new Promise<void>((resolve, reject) => {
    const child = spawn("docker", [...composeArgs(composeFile), "exec", "-T", "postgres", ...tool], { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    createReadStream(snapshot).pipe(child.stdin);
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new ImportRefused(`Restoring the snapshot failed (${tool[0]} exited ${code}): ${stderr.trim().slice(-2000)}`))));
  });
}

async function tableNames(client: pg.Client): Promise<string[]> {
  return (await client.query(`SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') ORDER BY 1`)).rows.map((r) => r.relname);
}

async function columnsOf(client: pg.Client, table: string): Promise<string[]> {
  return (await client.query(`SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`, [ident(table)])).rows.map((r) => r.attname);
}

async function hasColumn(client: pg.Client, table: string, column: string) {
  return (await client.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`, [table, column])).rowCount! > 0;
}

/** Applied to the temporary copy before anything leaves it. */
async function sanitize(temp: pg.Client, devPassword: string | undefined, log: (line: string) => void) {
  const tables = new Set(await tableNames(temp));
  for (const table of ["learner_sessions", "signup_codes", "password_reset_tokens"]) {
    if (tables.has(table)) await temp.query(`DELETE FROM ${ident(table)}`);
  }
  if (tables.has("oauth_accounts")) {
    for (const column of ["access_token_encrypted", "refresh_token_encrypted", "access_token_expires_at"]) {
      if (await hasColumn(temp, "oauth_accounts", column)) await temp.query(`UPDATE oauth_accounts SET ${ident(column)} = NULL`);
    }
  }
  // The same original address becomes the same masked one everywhere, so projections and joins still agree.
  const mask = (column: string) => `CASE WHEN ${column} = '' OR ${column} LIKE '%@example.invalid' THEN ${column} ELSE 'learner-' || substr(md5(lower(${column})), 1, 12) || '@example.invalid' END`;
  const emailColumns = (await temp.query(`SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name ~ '(^|_)email$' AND data_type IN ('text', 'character varying')`)).rows;
  for (const { table_name, column_name } of emailColumns) {
    await temp.query(`UPDATE ${ident(table_name)} SET ${ident(column_name)} = ${mask(ident(column_name))} WHERE ${ident(column_name)} IS NOT NULL`);
  }
  if (devPassword !== undefined) {
    if (devPassword.length < 8) throw new ImportRefused("--dev-password must be at least 8 characters.");
    if (tables.has("learners")) {
      // One hash for everyone is fine for a local copy: the salt protects nothing here.
      await temp.query(`UPDATE learners SET password_hash = $1, must_change_password = false`, [await devPasswordHash(devPassword)]);
      log("Every account's password is now the --dev-password.");
    }
  }
  const leftover = tables.has("learner_sessions") ? Number((await temp.query(`SELECT count(*) FROM learner_sessions`)).rows[0].count) : 0;
  if (leftover) throw new ImportRefused("Sanitizing failed: sessions are still present.");
  log(`Sanitized: sessions, sign-up codes, reset tokens and Google tokens removed; ${emailColumns.length} email columns masked.`);
}

/** Profile's activity, rebuilt from the monolith's tables while they are all in one database. */
async function buildProfile(temp: pg.Client, tempDatabase: string, log: (line: string) => void) {
  const tables = new Set(await tableNames(temp));
  if (!tables.has("learning_enrollments")) { log("Profile backfill skipped: the snapshot has no learning tables."); return 0; }
  // Profile's tables as the profile migration creates them, where the snapshot predates them.
  const { repoMigrations } = await import("./migrate.mts");
  for (const migration of repoMigrations("profile")) {
    for (const statement of migration.sql.split("--> statement-breakpoint")) {
      if (!statement.trim()) continue;
      try { await temp.query(statement); } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "42P07" && code !== "42710" && code !== "42P16") throw error; // already exists
      }
    }
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", path.join(repo, "artifacts/api-server/src/scripts/profile-backfill.ts")], {
      cwd: path.join(repo, "scripts"),
      env: { PATH: process.env.PATH ?? "", DATABASE_URL: adminUrl(tempDatabase), NODE_ENV: "development", LOG_LEVEL: "warn" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new ImportRefused(`Profile backfill failed: ${output.trim().slice(-2000)}`))));
  });
  const count = Number((await temp.query(`SELECT count(*) FROM profile_activity`)).rows[0].count);
  log(`Profile: ${count} activity rows built from existing learning activity.`);
  return count;
}

async function fingerprint(client: pg.Client, table: string, columns: string[], where = "true") {
  const list = columns.map(ident).join(", ");
  const { rows: [row] } = await client.query(`SELECT count(*)::bigint AS rows, coalesce(md5(string_agg(h, '' ORDER BY h)), '') AS sum
    FROM (SELECT md5(row_to_json(t)::text) AS h FROM (SELECT ${list} FROM ${ident(table)} WHERE ${where}) t) x`);
  return { rows: Number(row.rows), sum: row.sum as string };
}

async function copyTable(from: pg.Client, to: pg.Client, table: string, columns: string[], where = "true") {
  const list = columns.map(ident).join(", ");
  await from.query("BEGIN");
  try {
    // Postgres serialises each row, so timestamps, numerics and json keep their exact values.
    await from.query(`DECLARE c NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM (SELECT ${list} FROM ${ident(table)} WHERE ${where}) t`);
    let total = 0;
    for (;;) {
      const { rows } = await from.query(`FETCH ${BATCH} FROM c`);
      if (!rows.length) break;
      await to.query(`INSERT INTO ${ident(table)} (${list}) OVERRIDING SYSTEM VALUE SELECT ${list} FROM json_populate_recordset(NULL::${ident(table)}, $1::json)`,
        [`[${rows.map((r) => r.row).join(",")}]`]);
      total += rows.length;
    }
    await from.query("COMMIT");
    return total;
  } catch (error) {
    await from.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

/** Sequences continue past the largest copied id and past where the monolith's sequence had got to. */
async function carrySequences(from: pg.Client, to: pg.Client, table: string) {
  const carried: Record<string, number> = {};
  const { rows } = await to.query(`SELECT a.attname AS column, pg_get_serial_sequence(format('%I', c.relname), a.attname) AS sequence
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid WHERE c.relnamespace = 'public'::regnamespace AND c.relname = $1
    AND a.attnum > 0 AND NOT a.attisdropped AND pg_get_serial_sequence(format('%I', c.relname), a.attname) IS NOT NULL`, [table]);
  for (const { column, sequence } of rows) {
    const { rows: [mine] } = await to.query(`SELECT coalesce(max(${ident(column)}), 0)::bigint AS max FROM ${ident(table)}`);
    const source = (await from.query(`SELECT pg_get_serial_sequence($1, $2) AS s`, [ident(table), column]).catch(() => ({ rows: [{ s: null }] }))).rows[0].s;
    const sourceValue = source ? Number((await from.query(`SELECT last_value FROM ${source}`)).rows[0].last_value) : 0;
    const value = Math.max(Number(mine.max), sourceValue, 1);
    await to.query(`SELECT setval($1, $2, $3)`, [sequence, value, Number(mine.max) > 0 || sourceValue > 0]);
    carried[`${table}.${column}`] = value;
  }
  return carried;
}

/** Inside the load's transaction: replica mode where allowed, otherwise the foreign keys dropped, to add back after. */
async function withoutForeignKeyChecks(to: pg.Client): Promise<{ table: string; name: string; definition: string }[]> {
  await to.query("SAVEPOINT replica");
  try {
    await to.query("SET LOCAL session_replication_role = replica");
    await to.query("RELEASE SAVEPOINT replica");
    return [];
  } catch (error) {
    if ((error as { code?: string }).code !== "42501") throw error;
    await to.query("ROLLBACK TO SAVEPOINT replica");
  }
  const { rows } = await to.query(`SELECT conrelid::regclass::text AS table, conname AS name, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace ORDER BY conrelid::regclass::text, conname`);
  for (const { table, name } of rows) await to.query(`ALTER TABLE ${table} DROP CONSTRAINT ${ident(name)}`);
  return rows;
}

/** Every foreign key inside a service database still holds after a load that bypassed them. */
async function brokenForeignKeys(client: pg.Client): Promise<string[]> {
  const { rows } = await client.query(`SELECT con.conname, con.conrelid::regclass::text AS child, con.confrelid::regclass::text AS parent,
      array_agg(ca.attname::text ORDER BY k.ord) AS child_cols, array_agg(pa.attname::text ORDER BY k.ord) AS parent_cols
    FROM pg_constraint con CROSS JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(child_att, parent_att, ord)
    JOIN pg_attribute ca ON ca.attrelid = con.conrelid AND ca.attnum = k.child_att
    JOIN pg_attribute pa ON pa.attrelid = con.confrelid AND pa.attnum = k.parent_att
    WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace GROUP BY con.conname, con.conrelid, con.confrelid`);
  const broken: string[] = [];
  for (const fk of rows) {
    const notNull = fk.child_cols.map((c: string) => `c.${ident(c)} IS NOT NULL`).join(" AND ");
    const match = fk.child_cols.map((c: string, i: number) => `p.${ident(fk.parent_cols[i])} = c.${ident(c)}`).join(" AND ");
    const { rows: [r] } = await client.query(`SELECT count(*)::int AS n FROM ${fk.child} c WHERE ${notNull} AND NOT EXISTS (SELECT 1 FROM ${fk.parent} p WHERE ${match})`);
    if (r.n) broken.push(`${fk.conname}: ${r.n} rows of ${fk.child} point at missing ${fk.parent}`);
  }
  return broken;
}

/** References to another service's learners or enrolments, checked while everything is still in one database. */
async function brokenCrossServiceReferences(temp: pg.Client): Promise<string[]> {
  const tables = new Set(await tableNames(temp));
  const parentKey = { learners: "id", learning_enrollments: "id" } as const;
  const broken: string[] = [];
  for (const ref of CROSS_SERVICE_REFERENCES) {
    if (!tables.has(ref.table) || !tables.has(ref.references) || !(await hasColumn(temp, ref.table, ref.column))) continue;
    const { rows: [r] } = await temp.query(`SELECT count(*)::int AS n FROM ${ident(ref.table)} c WHERE c.${ident(ref.column)} IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ${ident(ref.references)} p WHERE p.${parentKey[ref.references]} = c.${ident(ref.column)})`);
    if (r.n) broken.push(`${ref.table}.${ref.column}: ${r.n} rows point at a missing ${ref.references} row`);
  }
  return broken;
}

export async function importSnapshot(options: ImportOptions): Promise<ImportReport> {
  const log = options.log ?? ((line: string) => console.log(line));
  if (!existsSync(options.snapshot)) throw new ImportRefused(`No snapshot at ${options.snapshot}.`);
  const tempDatabase = `adhyayaan_import_${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
  const report: ImportReport = { tempDatabase, tables: {}, skippedSourceTables: [], newTables: [], storageReferences: {}, sequences: {}, profileActivity: 0 };

  // Refuse before changing anything if the service databases hold data and --replace was not given.
  const targets = new Map<Service, pg.Client>();
  try {
    for (const service of SERVICES) {
      if (!options.targetUrl) { targets.set(service, await connect(databaseOf(service, options.prefix))); continue; }
      const client = new pg.Client({ connectionString: options.targetUrl(service), application_name: "adhyayaan-import" });
      await client.connect();
      targets.set(service, client);
    }
    const occupied: string[] = [];
    for (const [service, client] of targets) {
      for (const table of TABLE_OWNERS[service]) {
        const { rows } = await client.query(`SELECT EXISTS (SELECT 1 FROM ${ident(table)}) AS any`).catch(() => ({ rows: [{ any: false }] }));
        if (rows[0].any) occupied.push(`${service}.${table}`);
      }
    }
    if (occupied.length && !options.replace) {
      throw new ImportRefused(`The service databases already hold data (${occupied.slice(0, 5).join(", ")}${occupied.length > 5 ? ", ..." : ""}). Run again with --replace to discard the local data, or pnpm local down --volumes first.`);
    }

    const admin = await connect("postgres");
    try { await admin.query(`CREATE DATABASE ${ident(tempDatabase)}`); } finally { await admin.end(); }
    log(`Restoring ${path.basename(options.snapshot)} into ${tempDatabase}...`);
    await restore(options.snapshot, tempDatabase, options.composeFile);
    const temp = await connect(tempDatabase);
    try {
      if (options.exact) {
        if (options.devPassword !== undefined) throw new ImportRefused("--dev-password changes the data; it cannot be combined with an exact copy.");
        log("Exact copy: nothing is masked or removed.");
      } else await sanitize(temp, options.devPassword, log);
      const brokenRefs = await brokenCrossServiceReferences(temp);
      if (brokenRefs.length) throw new ImportRefused(`The snapshot has references to missing rows:\n  ${brokenRefs.join("\n  ")}`);
      report.profileActivity = await buildProfile(temp, tempDatabase, log);

      const sourceTables = new Set(await tableNames(temp));
      const owned = new Set(SERVICES.flatMap((s) => TABLE_OWNERS[s]));
      const slices = new Set(Object.keys(PLATFORM_SLICES));
      report.skippedSourceTables = [...sourceTables].filter((t) => !owned.has(t) && !slices.has(t));

      // Check every table before copying any, so a schema mismatch changes nothing.
      const plan: { service: Service; table: string; columns: string[]; where: string }[] = [];
      const dropped: string[] = [];
      for (const service of SERVICES) {
        const to = targets.get(service)!;
        const tables = [...TABLE_OWNERS[service], ...slices];
        for (const table of tables) {
          const isSlice = slices.has(table);
          if (!sourceTables.has(table)) { if (!isSlice) report.newTables.push(`${service}.${table}`); continue; }
          const targetColumns = await columnsOf(to, table);
          const sourceColumns = await columnsOf(temp, table);
          const lost = sourceColumns.filter((c) => !targetColumns.includes(c));
          if (lost.length) dropped.push(`${table}: ${lost.join(", ")}`);
          plan.push({ service, table, columns: sourceColumns.filter((c) => targetColumns.includes(c)), where: isSlice ? PLATFORM_SLICES[table]!(service) : "true" });
        }
      }
      if (dropped.length) throw new ImportRefused(`These snapshot columns have no place in the service schemas, so their data would be lost:\n  ${dropped.join("\n  ")}`);

      for (const service of SERVICES) {
        const to = targets.get(service)!;
        const mine = plan.filter((p) => p.service === service);
        await to.query("BEGIN");
        try {
          // Foreign keys are checked after the load (brokenForeignKeys), so the copy order does not matter. Without
          // superuser (a shared server), the table owner drops them for the load and adds them back, which re-checks them.
          const foreignKeys = await withoutForeignKeyChecks(to);
          for (const table of TABLE_OWNERS[service]) await to.query(`TRUNCATE ${ident(table)} CASCADE`).catch(() => {});
          for (const table of slices) await to.query(`TRUNCATE ${ident(table)}`).catch(() => {});
          for (const { table, columns, where } of mine) {
            const rows = await copyTable(temp, to, table, columns, where);
            if (!slices.has(table)) report.tables[table] = { service, rows };
          }
          for (const { table, name, definition } of foreignKeys) await to.query(`ALTER TABLE ${table} ADD CONSTRAINT ${ident(name)} ${definition}`);
          await to.query("COMMIT");
        } catch (error) {
          await to.query("ROLLBACK").catch(() => {});
          throw new ImportRefused(`${service}: copy failed and was rolled back: ${(error as Error).message}`);
        }
        for (const { table, columns, where } of mine) {
          const [a, b] = [await fingerprint(temp, table, columns, where), await fingerprint(to, table, columns)];
          if (a.rows !== b.rows || a.sum !== b.sum) throw new ImportRefused(`${service}.${table}: the copy differs from the snapshot (${a.rows} rows vs ${b.rows}).`);
          Object.assign(report.sequences, await carrySequences(temp, to, table));
          for (const column of ["object_path", "storage_key"]) {
            if (columns.includes(column)) {
              const { rows: [r] } = await to.query(`SELECT count(${ident(column)})::int AS n FROM ${ident(table)}`);
              if (r.n) report.storageReferences[`${table}.${column}`] = r.n;
            }
          }
        }
        const broken = await brokenForeignKeys(to);
        if (broken.length) throw new ImportRefused(`${service}: broken relationships after the copy:\n  ${broken.join("\n  ")}`);
        const rows = mine.filter((p) => !slices.has(p.table)).reduce((n, p) => n + (report.tables[p.table]?.rows ?? 0), 0);
        log(`${service.padEnd(14)} ${mine.length} tables, ${rows} rows, verified`);
      }
    } finally {
      await temp.end();
    }
    if (report.skippedSourceTables.length) log(`Not copied (no owner in the new architecture): ${report.skippedSourceTables.join(", ")}`);
    if (report.newTables.length) log(`New in this version (start empty or are filled by the backfills): ${report.newTables.length} tables`);
    const refs = Object.values(report.storageReferences).reduce((a, b) => a + b, 0);
    if (refs) log(`Storage references kept: ${refs}. The files themselves are not in the snapshot; copy them into .local/storage to open them locally.`);
    return report;
  } finally {
    for (const client of targets.values()) await client.end().catch(() => {});
    if (!options.keepTemp) {
      const admin = await connect("postgres").catch(() => null);
      if (admin) {
        await admin.query(`DROP DATABASE IF EXISTS ${ident(tempDatabase)} WITH (FORCE)`).catch(() => {});
        await admin.end();
      }
    } else log(`Kept the temporary database ${tempDatabase} (pnpm local psql cannot open it by name; use docker compose exec postgres psql -U ${LOCAL.pgAdmin} -d ${tempDatabase}).`);
  }
}
