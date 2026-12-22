/**
 * Moves one service's tables from the shared database to its own database, and back (phase 4). Operator-run,
 * one step at a time; every step is recorded in adhyayaan_ops.database_moves on the shared database.
 * docs/database-moves.md is the runbook. In order:
 *
 *   create-target  CREATE DATABASE adhyayaan_<service> (owner adhyayaan_<service>_owner), connect rights (also for the
 *                  --target-replication-url login), default grants.
 *                  Then push its schema: SERVICE=<service> DATABASE_URL=<as _migrate> pnpm --filter @workspace/db run push:service
 *   preflight      wal_level=logical on both clusters, slots free, replication logins work, schema present; a backup of
 *                  the service's tables from an exported snapshot, restored into a scratch database and its row counts
 *                  checked against that snapshot. Cutover refuses without a passing preflight from the last 24 hours.
 *   prepare        publication on the shared database, subscription (initial copy, then streaming) on the new one.
 *   verify         waits for the copy, then compares row counts and checksums table by table (exit 1 on a difference).
 *   cutover        refuses while any login of the service is connected (stop its units first); revokes its writes on
 *                  the shared tables; waits for replication to reach that point; requires identical counts and checksums;
 *                  copies the service's rows of the plumbing tables (outbox, consumer bookkeeping, tombstones, file
 *                  deletions); carries sequences over; starts reverse replication (new -> old) for the rollback window.
 *   rollback       the same in the other direction, within the window: old tables brought level, verified, plumbing
 *                  rows copied back, sequences carried, reverse replication stopped, grants on the shared tables restored.
 *   reset-target   after a rollback, empties the new database's tables so the move can be prepared again.
 *   finish         ends the rollback window (refused until 14 days after the cutover): stops reverse replication.
 *   drop-old       after finish and a fresh preflight: drops the old tables and the service's plumbing rows (--confirm <service>).
 *   status         replication state, lag and the ledger.
 *
 * Options: --service <name> --operator "<who>" --source-admin-url <shared db, superuser> --target-admin-url <new db, superuser>
 *          --source-replication-url <conninfo the new db uses to reach the shared db> --target-replication-url <the reverse>
 *          --backup-dir <dir> (preflight) --timeout-seconds <n> (default 600) --confirm <service> (drop-old)
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { TABLE_OWNERS } from "../src/services/data-ownership.ts";
import { PLATFORM_SLICES } from "../src/services/platform-slices.ts";
import { SERVICES, type ServiceName } from "../src/services/registry.ts";

const run = promisify(execFile);
const ROLLBACK_WINDOW_MS = 14 * 24 * 60 * 60_000;
const PREFLIGHT_VALID_MS = 24 * 60 * 60_000;

export class MoveRefused extends Error {}

export type MoveOptions = {
  service: ServiceName; operator: string;
  sourceAdminUrl: string; targetAdminUrl: string; sourceReplicationUrl?: string; targetReplicationUrl?: string;
  backupDir?: string; timeoutSeconds?: number; confirm?: string; log?: (line: string) => void;
};

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;
/** The login a replication connection string uses: it needs CONNECT, SELECT on the published tables and REPLICATION. */
const loginOf = (url: string) => decodeURIComponent(new URL(url).username) || (() => { throw new MoveRefused("Replication URLs must name their login."); })();
const literal = (text: string) => `'${text.replaceAll("'", "''")}'`;
const names = (service: ServiceName) => ({
  database: `adhyayaan_${service}`, runtime: `adhyayaan_${service}`, owner: `adhyayaan_${service}_owner`, migrate: `adhyayaan_${service}_migrate`,
  forward: `adhyayaan_move_${service}`, reverse: `adhyayaan_back_${service}`, restoreCheck: `adhyayaan_restore_check_${service}`,
});
const ownedTables = (service: ServiceName) => [...TABLE_OWNERS[service]];
const sliceTables = () => Object.keys(PLATFORM_SLICES);

async function connect(url: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("SET TimeZone = 'UTC'; SET DateStyle = 'ISO'; SET extra_float_digits = 1; SET client_min_messages = warning");
  return client;
}
async function withClient<T>(url: string, use: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = await connect(url);
  try { return await use(client); } finally { await client.end(); }
}
const withDatabase = (url: string, database: string) => { const next = new URL(url); next.pathname = `/${database}`; return next.toString(); };

// ---- Ledger (on the shared database) ----

async function ensureLedger(source: pg.Client) {
  await source.query(`CREATE SCHEMA IF NOT EXISTS adhyayaan_ops`);
  await source.query(`CREATE TABLE IF NOT EXISTS adhyayaan_ops.database_moves (
    id bigserial PRIMARY KEY, service text NOT NULL, step text NOT NULL, outcome text NOT NULL, operator text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL DEFAULT now())`);
}
async function record(source: pg.Client, options: MoveOptions, step: string, outcome: "done" | "failed", details: unknown) {
  await source.query(`INSERT INTO adhyayaan_ops.database_moves (service, step, outcome, operator, details) VALUES ($1, $2, $3, $4, $5)`,
    [options.service, step, outcome, options.operator, JSON.stringify(details)]);
}
type LedgerRow = { id: number; step: string; outcome: string; at: Date; details: Record<string, unknown> };
async function ledger(source: pg.Client, service: ServiceName): Promise<LedgerRow[]> {
  return (await source.query<LedgerRow>(`SELECT id::float8 AS id, step, outcome, at, details FROM adhyayaan_ops.database_moves WHERE service = $1 ORDER BY id`, [service])).rows;
}
const lastDone = (rows: LedgerRow[], ...steps: string[]) => [...rows].reverse().find((row) => row.outcome === "done" && steps.includes(row.step));

// ---- Facts about a database ----

async function serialSequences(client: pg.Client, tables: string[]): Promise<{ table: string; column: string; sequence: string }[]> {
  return (await client.query(`SELECT c.relname AS table, a.attname AS column, pg_get_serial_sequence(format('%I', c.relname), a.attname) AS sequence
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY ($1) AND a.attnum > 0 AND NOT a.attisdropped
      AND pg_get_serial_sequence(format('%I', c.relname), a.attname) IS NOT NULL`, [tables])).rows;
}
async function columnsOf(client: pg.Client, table: string): Promise<string[]> {
  return (await client.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY column_name`, [table])).rows.map((r) => r.column_name);
}
/** Row count and an order-independent checksum over the named columns (sorted by name, so column order does not matter). */
async function fingerprint(client: pg.Client, table: string, columns: string[], where = "true"): Promise<{ rows: number; sum: string }> {
  const row = columns.map(ident).join(", ");
  const { rows: [result] } = await client.query(`SELECT count(*)::bigint AS rows,
    coalesce(sum(('x' || substr(md5(ROW(${row})::text), 1, 16))::bit(64)::bigint::numeric), 0)::text AS sum FROM ${ident(table)} WHERE ${where}`);
  return { rows: Number(result.rows), sum: result.sum };
}
async function compareTables(source: pg.Client, target: pg.Client, tables: string[], where: (table: string) => string = () => "true") {
  const report: { table: string; source: { rows: number; sum: string }; target: { rows: number; sum: string }; equal: boolean }[] = [];
  for (const table of tables) {
    const [sourceColumns, targetColumns] = await Promise.all([columnsOf(source, table), columnsOf(target, table)]);
    if (sourceColumns.join() !== targetColumns.join()) throw new MoveRefused(`${table}: the columns differ (shared: ${sourceColumns.join(", ")}; new: ${targetColumns.join(", ")}). Push the same schema to both.`);
    const [a, b] = await Promise.all([fingerprint(source, table, sourceColumns, where(table)), fingerprint(target, table, targetColumns, where(table))]);
    report.push({ table, source: a, target: b, equal: a.rows === b.rows && a.sum === b.sum });
  }
  return report;
}
async function setting(client: pg.Client, name: string) { return (await client.query(`SELECT current_setting($1) AS value`, [name])).rows[0].value as string; }
/** Logins that can act as the service (members of its runtime role, or the monolith) connected to this database. */
async function serviceSessions(client: pg.Client, service: ServiceName): Promise<string[]> {
  const { runtime } = names(service);
  return (await client.query(`SELECT DISTINCT usename FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND usename IS NOT NULL
      AND (pg_has_role(usename, $1, 'MEMBER') OR (to_regrole('adhyayaan_monolith') IS NOT NULL AND pg_has_role(usename, 'adhyayaan_monolith', 'MEMBER')))
      AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = usename)`, [runtime])).rows.map((r) => r.usename);
}
/**
 * Creates the slot before the subscription: CREATE SUBSCRIPTION that makes its own slot never returns when both
 * databases share a cluster, and a separate step works the same across hosts.
 */
async function ensureSlot(slotHost: pg.Client, slot: string) {
  if (!(await slotHost.query(`SELECT 1 FROM pg_replication_slots WHERE slot_name = $1`, [slot])).rowCount) {
    await slotHost.query(`SELECT pg_create_logical_replication_slot($1, 'pgoutput')`, [slot]);
  }
}
async function waitForSlot(slotHost: pg.Client, slot: string, lsn: string, timeoutSeconds: number) {
  const deadline = Date.now() + timeoutSeconds * 1000;
  for (;;) {
    const { rows: [state] } = await slotHost.query(`SELECT confirmed_flush_lsn >= $2::pg_lsn AS caught_up, pg_wal_lsn_diff($2::pg_lsn, confirmed_flush_lsn)::bigint AS behind FROM pg_replication_slots WHERE slot_name = $1`, [slot, lsn]);
    if (!state) throw new MoveRefused(`Replication slot ${slot} does not exist.`);
    if (state.caught_up) return;
    if (Date.now() > deadline) throw new MoveRefused(`Replication did not reach ${lsn} within ${timeoutSeconds}s (${state.behind} bytes behind).`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
async function waitForInitialCopy(target: pg.Client, subscription: string, timeoutSeconds: number) {
  const deadline = Date.now() + timeoutSeconds * 1000;
  for (;;) {
    const { rows: [state] } = await target.query(`SELECT count(*) FILTER (WHERE r.srsubstate <> 'r')::int AS pending, count(*)::int AS total
      FROM pg_subscription s JOIN pg_subscription_rel r ON r.srsubid = s.oid WHERE s.subname = $1`, [subscription]);
    if (state.total > 0 && state.pending === 0) return;
    if (Date.now() > deadline) throw new MoveRefused(`The initial copy is not finished after ${timeoutSeconds}s (${state.pending} of ${state.total} tables pending).`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
/** Copies the service's rows of the plumbing tables, replacing what the destination had for it. */
async function copySlices(from: pg.Client, to: pg.Client, service: ServiceName) {
  const copied: Record<string, number> = {};
  await to.query("BEGIN");
  try {
    for (const [table, slice] of Object.entries(PLATFORM_SLICES)) {
      const where = slice(service);
      await to.query(`DELETE FROM ${ident(table)} WHERE ${where}`);
      const columns = await columnsOf(to, table);
      const list = columns.map(ident).join(", ");
      let total = 0;
      const cursor = `move_${table}`;
      await from.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      // Postgres writes the JSON itself: going through JS values would cut timestamps to milliseconds.
      await from.query(`DECLARE ${cursor} NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM (SELECT ${list} FROM ${ident(table)} WHERE ${where}) t`);
      for (;;) {
        const { rows } = await from.query<{ row: string }>(`FETCH 2000 FROM ${cursor}`);
        if (!rows.length) break;
        await to.query(`INSERT INTO ${ident(table)} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${ident(table)}, $1::json)`, [`[${rows.map((r) => r.row).join(",")}]`]);
        total += rows.length;
      }
      await from.query("COMMIT");
      copied[table] = total;
    }
    await to.query("COMMIT");
  } catch (error) {
    await to.query("ROLLBACK").catch(() => {});
    await from.query("ROLLBACK").catch(() => {});
    throw error;
  }
  const check = await compareTables(from, to, Object.keys(PLATFORM_SLICES), (table) => PLATFORM_SLICES[table]!(service));
  const different = check.filter((row) => !row.equal);
  if (different.length) throw new MoveRefused(`Plumbing rows differ after the copy: ${different.map((row) => row.table).join(", ")}`);
  return copied;
}
/**
 * The plumbing tables' sequences (event_outbox.id, storage_deletions.id) are shared by every service on the shared
 * database and keep advancing there while this service runs on its own; its own copies start this far ahead, so
 * rows copied back on a rollback can never collide with ids handed out in the meantime.
 */
const SHARED_SEQUENCE_GAP = 2 ** 40;

/** Sequences on `to` continue past everything either side has handed out (plus the gap for shared sequences). */
async function carrySequences(from: pg.Client, to: pg.Client, tables: string[], gapFor: string[] = []) {
  const carried: Record<string, number> = {};
  for (const { table, column, sequence } of await serialSequences(to, tables)) {
    const [sourceSequence] = (await serialSequences(from, [table])).filter((row) => row.column === column);
    const fromValue = sourceSequence ? Number((await from.query(`SELECT last_value FROM ${sourceSequence.sequence}`)).rows[0].last_value) : 0;
    const { rows: [mine] } = await to.query(`SELECT coalesce(max(${ident(column)}), 0)::bigint AS max FROM ${ident(table)}`);
    const { rows: [current] } = await to.query(`SELECT last_value FROM ${sequence}`);
    const value = Math.max(fromValue + (gapFor.includes(table) ? SHARED_SEQUENCE_GAP : 0), Number(mine.max), Number(current.last_value), 1);
    await to.query(`SELECT setval($1, $2, true)`, [sequence, value]);
    carried[`${table}.${column}`] = value;
  }
  return carried;
}
async function grantWrites(client: pg.Client, service: ServiceName, tables: string[], grant: boolean) {
  const { runtime } = names(service);
  const list = tables.map(ident).join(", ");
  await client.query(grant ? `GRANT SELECT, INSERT, UPDATE, DELETE ON ${list} TO ${ident(runtime)}` : `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ${list} FROM ${ident(runtime)}`);
}
async function tablesWithoutKey(client: pg.Client, tables: string[]) {
  return (await client.query(`SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY ($1)
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary)`, [tables])).rows.map((r) => r.relname);
}

// ---- Steps ----

export async function createTarget(options: MoveOptions) {
  const n = names(options.service);
  await withClient(withDatabase(options.targetAdminUrl, "postgres"), async (admin) => {
    for (const role of [n.runtime, n.owner, n.migrate]) {
      if (!(await admin.query(`SELECT 1 FROM pg_roles WHERE rolname = $1`, [role])).rowCount) {
        throw new MoveRefused(`Role ${role} is missing on the new cluster: apply deploy/postgres/service-roles.sql and run deploy/postgres/create-logins.sh there first.`);
      }
    }
    if (!(await admin.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [n.database])).rowCount) {
      await admin.query(`CREATE DATABASE ${ident(n.database)} OWNER ${ident(n.owner)}`);
    }
    await admin.query(`REVOKE CONNECT, TEMPORARY ON DATABASE ${ident(n.database)} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE ${ident(n.database)} TO ${ident(n.runtime)}, ${ident(n.owner)}`);
    // The reverse subscription (rollback window) connects as this login.
    if (options.targetReplicationUrl) await admin.query(`GRANT CONNECT ON DATABASE ${ident(n.database)} TO ${ident(loginOf(options.targetReplicationUrl))}`);
  });
  await withClient(options.targetAdminUrl, async (target) => {
    if ((await target.query(`SELECT current_database() AS db`)).rows[0].db !== n.database) throw new MoveRefused(`--target-admin-url must name database ${n.database}.`);
    await target.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
    await target.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${ident(n.owner)}`);
    await target.query(`GRANT USAGE ON SCHEMA public TO ${ident(n.runtime)}`);
    // Tables the migration login creates are usable by the runtime role straight away; the runtime role can never change the schema.
    await target.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${ident(n.migrate)} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${ident(n.runtime)}`);
    await target.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${ident(n.migrate)} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${ident(n.runtime)}`);
  });
  await withClient(options.sourceAdminUrl, async (source) => { await ensureLedger(source); await record(source, options, "create-target", "done", { database: n.database }); });
  return { database: n.database, next: `SERVICE=${options.service} DATABASE_URL=<${n.database} as ${n.migrate}> pnpm --filter @workspace/db run push:service` };
}

export async function preflight(options: MoveOptions) {
  const n = names(options.service);
  if (!options.backupDir) throw new MoveRefused("Give --backup-dir for the pre-move backup.");
  if (!options.sourceReplicationUrl || !options.targetReplicationUrl) throw new MoveRefused("Give --source-replication-url and --target-replication-url.");
  const tables = [...ownedTables(options.service), ...sliceTables()];
  return withClient(options.sourceAdminUrl, async (source) => {
    await ensureLedger(source);
    const problems: string[] = [];
    await withClient(options.targetAdminUrl, async (target) => {
      for (const [label, client] of [["shared", source], ["new", target]] as const) {
        if (await setting(client, "wal_level") !== "logical") problems.push(`wal_level is not logical on the ${label} cluster (needs a restart: docs/database-moves.md).`);
        const { rows: [slots] } = await client.query(`SELECT current_setting('max_replication_slots')::int - (SELECT count(*) FROM pg_replication_slots)::int AS free`);
        if (slots.free < 2) problems.push(`Fewer than 2 free replication slots on the ${label} cluster.`);
        const { rows: [me] } = await client.query(`SELECT rolsuper OR pg_has_role(current_user, 'pg_create_subscription', 'MEMBER') AS can FROM pg_roles WHERE rolname = current_user`);
        if (!me.can) problems.push(`The admin login on the ${label} cluster cannot create subscriptions.`);
      }
      const missing = (await target.query(`SELECT t FROM unnest($1::text[]) t WHERE to_regclass(format('public.%I', t)) IS NULL`, [tables])).rows.map((r) => r.t);
      if (missing.length) problems.push(`The new database lacks tables (push its schema first): ${missing.join(", ")}`);
      const keyless = await tablesWithoutKey(source, ownedTables(options.service));
      if (keyless.length) problems.push(`Tables without a primary key cannot replicate updates: ${keyless.join(", ")}`);
    });
    for (const [label, url] of [["shared", options.sourceReplicationUrl!], ["new", options.targetReplicationUrl!]] as const) {
      try { await withClient(url, async (client) => { await client.query("SELECT 1"); }); } catch (error) { problems.push(`The replication login cannot reach the ${label} database: ${(error as Error).message}`); }
    }
    if (problems.length) { await record(source, options, "preflight", "failed", { problems }); throw new MoveRefused(problems.join("\n")); }

    // Backup from one snapshot, then a real restore whose counts must match that snapshot.
    await mkdir(options.backupDir!, { recursive: true });
    const file = path.join(options.backupDir!, `${n.database}-${new Date().toISOString().replaceAll(":", "-")}.dump`);
    const holder = await connect(options.sourceAdminUrl);
    let counts: Record<string, number> = {};
    try {
      await holder.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const snapshot = (await holder.query("SELECT pg_export_snapshot() AS id")).rows[0].id as string;
      for (const table of tables) counts[table] = Number((await holder.query(`SELECT count(*) AS n FROM ${ident(table)}`)).rows[0].n);
      await run("pg_dump", ["--dbname", options.sourceAdminUrl, `--snapshot=${snapshot}`, "-Fc", "--no-owner", "--no-privileges", "-f", file, ...tables.flatMap((t) => ["-t", `public.${ident(t)}`])]);
    } finally {
      await holder.query("COMMIT").catch(() => {});
      await holder.end();
    }
    const sha256 = createHash("sha256").update(await readFile(file)).digest("hex");
    await run("pg_restore", ["--list", file]);
    const restoreUrl = withDatabase(options.sourceAdminUrl, n.restoreCheck);
    await withClient(withDatabase(options.sourceAdminUrl, "postgres"), async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS ${ident(n.restoreCheck)}`);
      await admin.query(`CREATE DATABASE ${ident(n.restoreCheck)}`);
    });
    try {
      await run("pg_restore", ["--dbname", restoreUrl, "--no-owner", "--no-privileges", "--exit-on-error", file]);
      const restored = await withClient(restoreUrl, async (check) => {
        const result: Record<string, number> = {};
        for (const table of tables) result[table] = Number((await check.query(`SELECT count(*) AS n FROM ${ident(table)}`)).rows[0].n);
        return result;
      });
      const differ = tables.filter((table) => restored[table] !== counts[table]);
      if (differ.length) { await record(source, options, "preflight", "failed", { backup: file, differ }); throw new MoveRefused(`The restored backup differs from its snapshot: ${differ.join(", ")}`); }
    } finally {
      await withClient(withDatabase(options.sourceAdminUrl, "postgres"), (admin) => admin.query(`DROP DATABASE IF EXISTS ${ident(n.restoreCheck)}`));
    }
    const details = { backup: file, sha256, counts, restoreChecked: true };
    await record(source, options, "preflight", "done", details);
    return details;
  });
}

export async function prepare(options: MoveOptions) {
  const n = names(options.service);
  const owned = ownedTables(options.service);
  if (!options.sourceReplicationUrl) throw new MoveRefused("Give --source-replication-url.");
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    const rows = await ledger(source, options.service);
    const state = lastDone(rows, "cutover", "rollback", "reset-target", "prepare");
    if (state?.step === "cutover") throw new MoveRefused("This service has already moved.");
    if (state?.step === "rollback") throw new MoveRefused("Run reset-target after a rollback before preparing again.");
    for (const table of owned) {
      if (Number((await target.query(`SELECT count(*) AS n FROM ${ident(table)}`)).rows[0].n) > 0) throw new MoveRefused(`${table} in the new database is not empty.`);
    }
    await target.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ident(n.runtime)}`);
    await target.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${ident(n.runtime)}`);
    await source.query(`GRANT SELECT ON ${owned.map(ident).join(", ")} TO ${ident(loginOf(options.sourceReplicationUrl!))}`);
    if (!(await source.query(`SELECT 1 FROM pg_publication WHERE pubname = $1`, [n.forward])).rowCount) {
      await source.query(`CREATE PUBLICATION ${ident(n.forward)} FOR TABLE ${owned.map(ident).join(", ")}`);
    }
    if (!(await target.query(`SELECT 1 FROM pg_subscription WHERE subname = $1`, [n.forward])).rowCount) {
      await ensureSlot(source, n.forward);
      await target.query(`CREATE SUBSCRIPTION ${ident(n.forward)} CONNECTION ${literal(options.sourceReplicationUrl!)} PUBLICATION ${ident(n.forward)} WITH (copy_data = true, create_slot = false, slot_name = ${literal(n.forward)})`);
    }
    await record(source, options, "prepare", "done", { tables: owned });
    return { publication: n.forward, subscription: n.forward };
  }));
}

export async function verify(options: MoveOptions) {
  const n = names(options.service);
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    await waitForInitialCopy(target, n.forward, options.timeoutSeconds ?? 600);
    await waitForSlot(source, n.forward, (await source.query(`SELECT pg_current_wal_lsn()::text AS lsn`)).rows[0].lsn, options.timeoutSeconds ?? 600);
    const report = await compareTables(source, target, ownedTables(options.service));
    await record(source, options, "verify", report.every((row) => row.equal) ? "done" : "failed", { report });
    return report;
  }));
}

export async function cutover(options: MoveOptions) {
  const n = names(options.service);
  const owned = ownedTables(options.service);
  if (!options.targetReplicationUrl) throw new MoveRefused("Give --target-replication-url (reverse replication for the rollback window).");
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    const rows = await ledger(source, options.service);
    const state = lastDone(rows, "cutover", "rollback", "prepare", "reset-target");
    if (state?.step !== "prepare") throw new MoveRefused(`Prepare the move first (last step: ${state?.step ?? "none"}).`);
    const check = lastDone(rows, "preflight");
    if (!check || Date.now() - check.at.getTime() > PREFLIGHT_VALID_MS) {
      throw new MoveRefused("Run preflight (backup, restore check, replication readiness) within the 24 hours before a cutover.");
    }
    await waitForInitialCopy(target, n.forward, options.timeoutSeconds ?? 600);
    const connected = await serviceSessions(source, options.service);
    if (connected.length) throw new MoveRefused(`Stop the service first: ${connected.join(", ")} still connected to the shared database.`);

    // Freeze: nothing acting as the service can write the old tables from here on.
    await grantWrites(source, options.service, owned, false);
    try {
      const lsn = (await source.query(`SELECT pg_current_wal_lsn()::text AS lsn`)).rows[0].lsn as string;
      await waitForSlot(source, n.forward, lsn, options.timeoutSeconds ?? 600);
      const report = await compareTables(source, target, owned);
      const different = report.filter((row) => !row.equal);
      if (different.length) throw new MoveRefused(`Tables differ after replication caught up: ${different.map((row) => row.table).join(", ")}`);
      const copied = await copySlices(source, target, options.service);
      const sequences = await carrySequences(source, target, [...owned, ...sliceTables()], sliceTables());
      await target.query(`DROP SUBSCRIPTION ${ident(n.forward)}`);
      await source.query(`DROP PUBLICATION IF EXISTS ${ident(n.forward)}`);
      // Reverse replication: writes on the new database flow back to the (read-only) old tables during the rollback window.
      const reverseLogin = ident(loginOf(options.targetReplicationUrl!));
      await target.query(`GRANT CONNECT ON DATABASE ${ident(n.database)} TO ${reverseLogin}`);
      await target.query(`GRANT USAGE ON SCHEMA public TO ${reverseLogin}`);
      await target.query(`GRANT SELECT ON ${owned.map(ident).join(", ")} TO ${reverseLogin}`);
      await target.query(`CREATE PUBLICATION ${ident(n.reverse)} FOR TABLE ${owned.map(ident).join(", ")}`);
      await ensureSlot(target, n.reverse);
      await source.query(`CREATE SUBSCRIPTION ${ident(n.reverse)} CONNECTION ${literal(options.targetReplicationUrl!)} PUBLICATION ${ident(n.reverse)} WITH (copy_data = false, create_slot = false, slot_name = ${literal(n.reverse)})`);
      const details = { lsn, report, copied, sequences, rollbackUntil: new Date(Date.now() + ROLLBACK_WINDOW_MS).toISOString() };
      await record(source, options, "cutover", "done", details);
      return details;
    } catch (error) {
      await grantWrites(source, options.service, owned, true);
      await record(source, options, "cutover", "failed", { error: (error as Error).message });
      throw error;
    }
  }));
}

export async function rollback(options: MoveOptions) {
  const n = names(options.service);
  const owned = ownedTables(options.service);
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    const rows = await ledger(source, options.service);
    const state = lastDone(rows, "cutover", "rollback", "finish");
    if (state?.step !== "cutover") throw new MoveRefused(state?.step === "finish" ? "The rollback window has been closed (finish)." : "This service has not moved.");
    const connected = await serviceSessions(target, options.service);
    if (connected.length) throw new MoveRefused(`Stop the service first: ${connected.join(", ")} still connected to ${n.database}.`);
    await grantWrites(target, options.service, owned, false);
    try {
      const lsn = (await target.query(`SELECT pg_current_wal_lsn()::text AS lsn`)).rows[0].lsn as string;
      await waitForSlot(target, n.reverse, lsn, options.timeoutSeconds ?? 600);
      const report = await compareTables(target, source, owned);
      const different = report.filter((row) => !row.equal);
      if (different.length) throw new MoveRefused(`Tables differ after reverse replication caught up: ${different.map((row) => row.table).join(", ")}`);
      const copied = await copySlices(target, source, options.service);
      const sequences = await carrySequences(target, source, [...owned, ...sliceTables()]);
      await source.query(`DROP SUBSCRIPTION ${ident(n.reverse)}`);
      await target.query(`DROP PUBLICATION IF EXISTS ${ident(n.reverse)}`);
      // Everything service-roles.sql grants a service that has not moved: re-applying it after the cutover took all of it away.
      const all = [...owned, ...sliceTables()];
      await grantWrites(source, options.service, all, true);
      for (const { sequence } of await serialSequences(source, all)) await source.query(`GRANT USAGE, SELECT ON SEQUENCE ${sequence} TO ${ident(n.runtime)}`);
      const details = { lsn, report, copied, sequences };
      await record(source, options, "rollback", "done", details);
      return details;
    } catch (error) {
      await grantWrites(target, options.service, owned, true);
      await record(source, options, "rollback", "failed", { error: (error as Error).message });
      throw error;
    }
  }));
}

export async function resetTarget(options: MoveOptions) {
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    if (lastDone(await ledger(source, options.service), "cutover", "rollback", "prepare", "reset-target")?.step !== "rollback") {
      throw new MoveRefused("reset-target is only for after a rollback.");
    }
    const tables = [...ownedTables(options.service), ...sliceTables()];
    await target.query(`TRUNCATE ${tables.map(ident).join(", ")}`);
    await grantWrites(target, options.service, ownedTables(options.service), true);
    await record(source, options, "reset-target", "done", { tables });
    return { emptied: tables };
  }));
}

export async function finish(options: MoveOptions) {
  const n = names(options.service);
  return withClient(options.sourceAdminUrl, (source) => withClient(options.targetAdminUrl, async (target) => {
    await ensureLedger(source);
    const state = lastDone(await ledger(source, options.service), "cutover", "rollback", "finish");
    if (state?.step !== "cutover") throw new MoveRefused("There is no open rollback window for this service.");
    const openFor = Date.now() - state.at.getTime();
    if (openFor < ROLLBACK_WINDOW_MS) throw new MoveRefused(`The 14-day rollback window ends ${new Date(state.at.getTime() + ROLLBACK_WINDOW_MS).toISOString()}; finish refuses before then.`);
    await source.query(`DROP SUBSCRIPTION IF EXISTS ${ident(n.reverse)}`);
    await target.query(`DROP PUBLICATION IF EXISTS ${ident(n.reverse)}`);
    await record(source, options, "finish", "done", { cutoverAt: state.at });
    return { closed: true };
  }));
}

export async function dropOld(options: MoveOptions) {
  if (options.confirm !== options.service) throw new MoveRefused(`This deletes ${options.service}'s old tables for good: pass --confirm ${options.service}.`);
  return withClient(options.sourceAdminUrl, async (source) => {
    await ensureLedger(source);
    const rows = await ledger(source, options.service);
    const done = lastDone(rows, "finish");
    if (!done || lastDone(rows, "cutover", "rollback", "finish")?.step !== "finish") throw new MoveRefused("Finish the move first.");
    const backup = lastDone(rows, "preflight");
    if (!backup || backup.id < done.id || Date.now() - backup.at.getTime() > PREFLIGHT_VALID_MS) throw new MoveRefused("Run preflight again (a fresh backup) after finish and within 24 hours.");
    const owned = ownedTables(options.service);
    await source.query("BEGIN");
    try {
      for (const [table, slice] of Object.entries(PLATFORM_SLICES)) await source.query(`DELETE FROM ${ident(table)} WHERE ${slice(options.service)}`);
      await source.query(`DROP TABLE ${owned.map(ident).join(", ")}`);
      await source.query("COMMIT");
    } catch (error) { await source.query("ROLLBACK"); throw error; }
    await record(source, options, "drop-old", "done", { dropped: owned, backup: backup.details.backup });
    return { dropped: owned };
  });
}

export async function status(options: MoveOptions) {
  const n = names(options.service);
  return withClient(options.sourceAdminUrl, async (source) => {
    await ensureLedger(source);
    const slots = (await source.query(`SELECT slot_name, active, pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn)::bigint AS behind_bytes FROM pg_replication_slots WHERE slot_name = ANY ($1)`, [[n.forward, n.reverse]])).rows;
    return { service: options.service, slots, ledger: await ledger(source, options.service) };
  });
}

// ---- Command line ----

const STEPS = { "create-target": createTarget, preflight, prepare, verify, cutover, rollback, "reset-target": resetTarget, finish, "drop-old": dropOld, status } as const;

if (import.meta.url === `file://${process.argv[1]}`) {
  const [step, ...rest] = process.argv.slice(2);
  const option = (name: string) => { const at = rest.indexOf(`--${name}`); return at >= 0 ? rest[at + 1] : undefined; };
  const service = option("service") as ServiceName;
  if (!step || !(step in STEPS) || !(SERVICES as readonly string[]).includes(service) || !option("operator") || !option("source-admin-url")) {
    console.error(`Usage: database-move.mts <${Object.keys(STEPS).join("|")}> --service <name> --operator "<who>" --source-admin-url <url> --target-admin-url <url> [...] (see the header)`);
    process.exit(2);
  }
  const options: MoveOptions = {
    service, operator: option("operator")!, sourceAdminUrl: option("source-admin-url")!, targetAdminUrl: option("target-admin-url") ?? "",
    sourceReplicationUrl: option("source-replication-url"), targetReplicationUrl: option("target-replication-url"), backupDir: option("backup-dir"),
    timeoutSeconds: option("timeout-seconds") ? Number(option("timeout-seconds")) : undefined, confirm: option("confirm"),
  };
  try {
    const result = await STEPS[step as keyof typeof STEPS](options);
    console.log(JSON.stringify(result, null, 2));
    if (step === "verify" && (result as { equal: boolean }[]).some((row) => !row.equal)) process.exitCode = 1;
  } catch (error) {
    if (!(error instanceof MoveRefused)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
