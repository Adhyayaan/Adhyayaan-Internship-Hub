import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";

// tools/migrate.mts: the operator-approved migrations of the service databases (docs/schema-migrations.md).
// Needs the local Postgres (pnpm local up, or docker compose -f deploy/local/compose.yaml up -d --wait postgres).
const local = await import("../tools/local-stack.mts");
const { run, MigrationRefused } = await import("../tools/migrate.mts");
const database = "adhyayaan_it_migrations";

async function withPg<T>(url: string, use: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try { return await use(client); } finally { await client.end(); }
}

// Reels' roles (pnpm local setup creates them) on a throwaway database the tests own.
await local.createDatabases("adhyayaan_it");
await withPg(local.adminUrl(), async (admin) => {
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${database} OWNER adhyayaan_reels_owner`);
  await admin.query(`GRANT CONNECT ON DATABASE ${database} TO adhyayaan_reels, adhyayaan_reels_owner`);
});
await withPg(local.adminUrl(database), async (db) => {
  await db.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
  await db.query(`GRANT USAGE, CREATE ON SCHEMA public TO adhyayaan_reels_owner`);
});
const onDatabase = (url: string) => { const u = new URL(url); u.pathname = `/${database}`; return u.toString(); };
const migrateUrl = onDatabase(local.migrateUrl("reels"));
const appUrl = onDatabase(local.appUrl("reels"));
const target = [{ service: "reels" as const, url: migrateUrl }];

const dir = mkdtempSync(join(tmpdir(), "adhyayaan-migrations-"));
function write(entries: { tag: string; sql: string }[]) {
  mkdirSync(join(dir, "reels/meta"), { recursive: true });
  writeFileSync(join(dir, "reels/meta/_journal.json"), JSON.stringify({ entries: entries.map((e, idx) => ({ idx, tag: e.tag })) }));
  for (const e of entries) writeFileSync(join(dir, "reels", `${e.tag}.sql`), e.sql);
}
async function plan() {
  const lines: string[] = [];
  await run("plan", target, { dir, log: (line) => lines.push(line) });
  return lines.find((l) => l.startsWith("Plan hash: "))?.slice(11);
}
const quiet = { dir, log: () => {} };
const first = { tag: "0000_first", sql: `CREATE TABLE widgets (id serial PRIMARY KEY, name text NOT NULL);\n--> statement-breakpoint\nCREATE INDEX widgets_name ON widgets (name);` };

test("migrations apply only as approved, are recorded, and refuse a drifted history", async (t) => {
  t.after(async () => {
    rmSync(dir, { recursive: true, force: true });
    await withPg(local.adminUrl(), (admin) => admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`));
  });

  await t.test("apply needs the plan hash of exactly the reviewed files and an operator name", async () => {
    write([first]);
    const hash = await plan();
    assert.ok(hash);
    assert.equal(await run("check", target, quiet), 1);
    await assert.rejects(run("apply", target, quiet), (e) => e instanceof MigrationRefused && /--approve/.test(e.message));
    await assert.rejects(run("apply", target, { ...quiet, approve: hash }), (e) => e instanceof MigrationRefused && /--by/.test(e.message));
    write([{ ...first, sql: `${first.sql}\n-- edited after review` }]);
    await assert.rejects(run("apply", target, { ...quiet, approve: hash, by: "tester" }), (e) => e instanceof MigrationRefused && /changed since that plan/.test(e.message));
    write([first]);
    assert.equal(await run("apply", target, { ...quiet, approve: hash, by: "tester" }), 0);
    assert.equal(await run("check", target, quiet), 0);
  });

  await t.test("the ledger records who applied what; objects belong to the owner group; the runtime login can use them", async () => {
    await withPg(migrateUrl, async (db) => {
      const { rows } = await db.query(`SELECT tag, applied_by FROM adhyayaan_ops.schema_migrations`);
      assert.deepEqual(rows, [{ tag: "0000_first", applied_by: "tester" }]);
      const { rows: [owner] } = await db.query(`SELECT tableowner FROM pg_tables WHERE tablename = 'widgets'`);
      assert.equal(owner.tableowner, "adhyayaan_reels_owner");
    });
    await withPg(appUrl, async (db) => {
      await db.query(`INSERT INTO widgets (name) VALUES ('ok')`);
      await assert.rejects(db.query(`DROP TABLE widgets`), /must be owner/);
    });
  });

  await t.test("a failing migration is rolled back whole and not recorded", async () => {
    write([first, { tag: "0001_broken", sql: `CREATE TABLE gadgets (id int);\n--> statement-breakpoint\nALTER TABLE no_such_table ADD COLUMN x int;` }]);
    await assert.rejects(run("apply", target, { ...quiet, approve: await plan(), by: "tester" }), (e) => e instanceof MigrationRefused && /rolled back/.test(e.message));
    await withPg(migrateUrl, async (db) => {
      assert.equal((await db.query(`SELECT to_regclass('gadgets') AS t`)).rows[0].t, null);
      assert.equal(Number((await db.query(`SELECT count(*) FROM adhyayaan_ops.schema_migrations`)).rows[0].count), 1);
    });
  });

  await t.test("an applied file that was edited, a migration missing from the repository, and an out-of-order one are refused", async () => {
    write([{ ...first, sql: `${first.sql}\n-- edited` }]);
    await assert.rejects(run("status", target, quiet), (e) => e instanceof MigrationRefused && /changed after it was applied/.test(e.message));
    write([{ tag: "0000_other", sql: "SELECT 1;" }]);
    await assert.rejects(run("status", target, quiet), (e) => e instanceof MigrationRefused && /not in this repository/.test(e.message));
    const second = { tag: "0001_second", sql: "CREATE TABLE gizmos (id int);" };
    write([first, second]);
    assert.equal(await run("apply", target, { ...quiet, approve: await plan(), by: "tester" }), 0);
    write([first, { tag: "0001_late", sql: "SELECT 1;" }, second]);
    await assert.rejects(run("status", target, quiet), (e) => e instanceof MigrationRefused && /older than an applied migration/.test(e.message));
  });

  await t.test("only a member of the owner group may migrate", async () => {
    write([first, { tag: "0001_second", sql: "CREATE TABLE gizmos (id int);" }, { tag: "0002_third", sql: "SELECT 1;" }]);
    await assert.rejects(run("apply", [{ service: "reels", url: appUrl }], { ...quiet, approve: await plan(), by: "tester" }),
      (e) => e instanceof MigrationRefused && /migration login/.test(e.message));
  });
});
