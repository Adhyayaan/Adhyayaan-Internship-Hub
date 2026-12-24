// Phase 4 end to end on a throwaway Postgres cluster (wal_level=logical) that this test starts itself; the
// developer's and CI's own servers are not touched. Needs initdb/pg_ctl/pg_dump/pg_restore/psql on PATH
// (or PG_BIN). Moves Reels to its own database twice: cutover, writes on the new database, rollback by reverse
// replication, then cutover again, the 14-day window, finish and drop-old.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";

const bin = (name: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);
const repo = join(import.meta.dirname, "../../..");
const freePort = () => new Promise<number>((resolve) => { const server = createServer(); server.listen(0, "127.0.0.1", () => { const { port } = server.address() as { port: number }; server.close(() => resolve(port)); }); });

const root = mkdtempSync(join(tmpdir(), "adhyayaan-move-test-"));
const dataDir = join(root, "data");
const port = await freePort();
execFileSync(bin("initdb"), ["-D", dataDir, "-U", "admin", "--auth=trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
writeFileSync(join(dataDir, "postgresql.auto.conf"), [
  "wal_level = logical", "max_replication_slots = 20", "max_wal_senders = 20", "max_logical_replication_workers = 8",
  `port = ${port}`, "listen_addresses = '127.0.0.1'", `unix_socket_directories = '${root}'`, "fsync = off",
].join("\n"));
execFileSync(bin("pg_ctl"), ["-D", dataDir, "-l", join(root, "postgres.log"), "-w", "start"], { stdio: "ignore" });

const url = (user: string, database: string) => `postgresql://${user}@127.0.0.1:${port}/${database}`;
const adminShared = url("admin", "adhyayaan");
const adminReels = url("admin", "adhyayaan_reels");
const replication = (database: string) => url("adhyayaan_replicator", database);
async function sql<T = Record<string, unknown>>(target: string, text: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: target });
  await client.connect();
  try { return (await client.query(text, params)).rows as T[]; } finally { await client.end(); }
}
const count = async (target: string, table: string, where = "true") => Number((await sql<{ n: string }>(target, `SELECT count(*) AS n FROM ${table} WHERE ${where}`))[0]!.n);
const push = (config: string, databaseUrl: string, service?: string) => execFileSync("pnpm", ["exec", "drizzle-kit", "push", "--config", config], {
  cwd: join(repo, "lib/db"), env: { ...process.env, DATABASE_URL: databaseUrl, ...(service ? { SERVICE: service } : {}) }, stdio: ["ignore", "ignore", "inherit"],
});

// The shared database as production has it after phase 3: full schema, service roles, logins, a replication login.
await sql(url("admin", "postgres"), "CREATE DATABASE adhyayaan");
push("drizzle.config.ts", adminShared);
execFileSync(bin("psql"), [adminShared, "-X", "-q", "-f", join(repo, "deploy/postgres/service-roles.sql")], { stdio: ["ignore", "ignore", "inherit"] });
execFileSync("bash", [join(repo, "deploy/postgres/create-logins.sh"), "--admin-url", adminShared, "--port", String(port), "--database", "adhyayaan", "--out", join(root, "logins"), "--local"], { stdio: ["ignore", "ignore", "inherit"] });
await sql(adminShared, "CREATE ROLE adhyayaan_replicator LOGIN REPLICATION");

const move = await import("../tools/database-move.mts");
const options = {
  service: "reels" as const, operator: "database-move test", sourceAdminUrl: adminShared, targetAdminUrl: adminReels,
  sourceReplicationUrl: replication("adhyayaan"), targetReplicationUrl: replication("adhyayaan_reels"), backupDir: join(root, "backups"), timeoutSeconds: 30,
};
const reelsApp = (database: string) => url("adhyayaan_reels_app", database);

async function seed() {
  const reel = randomUUID();
  await sql(reelsApp("adhyayaan"), `INSERT INTO reels (id, title, transcript, language, category, source) VALUES ($1, 'Reel', 't', 'en', 'c', 's')`, [reel]);
  await sql(reelsApp("adhyayaan"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'u1'), ($1, 'u2')`, [reel]);
  await sql(reelsApp("adhyayaan"), `INSERT INTO reel_comments (id, reel_id, user_id, body) VALUES ($1, $2, 'u1', 'nice')`, [randomUUID(), reel]);
  await sql(reelsApp("adhyayaan"), `INSERT INTO event_outbox (event_id, producer, type) VALUES ($1, 'reels', 'reel.liked'), ($2, 'reels', 'reel.saved')`, [randomUUID(), randomUUID()]);
  await sql(reelsApp("adhyayaan"), `UPDATE event_outbox SET published_at = now() WHERE producer = 'reels' AND type = 'reel.liked'`);
  await sql(reelsApp("adhyayaan"), `INSERT INTO event_processed (consumer, event_id) VALUES ('reels-erasure', $1)`, [randomUUID()]);
  await sql(reelsApp("adhyayaan"), `INSERT INTO erased_subjects (service, learner_id, request_id) VALUES ('reels', $1, 'r')`, [randomUUID()]);
  // Another service's rows in the same plumbing tables: they must stay where they are.
  await sql(url("adhyayaan_learning_app", "adhyayaan"), `INSERT INTO event_outbox (event_id, producer, type) VALUES ($1, 'learning', 'worklog.created')`, [randomUUID()]);
  return reel;
}

process.on("exit", () => { try { execFileSync(bin("pg_ctl"), ["-D", dataDir, "-m", "immediate", "-w", "stop"], { stdio: "ignore" }); } catch { /* already stopped */ } });

test("a service moves to its own database and back, with every safety gate", { timeout: 300_000 }, async (t) => {
  t.after(() => {
    try { execFileSync(bin("pg_ctl"), ["-D", dataDir, "-m", "immediate", "-w", "stop"], { stdio: "ignore" }); } finally { rmSync(root, { recursive: true, force: true }); }
  });
  const reel = await seed();

  await t.test("the new database is created and gets only Reels' schema", async () => {
    await move.createTarget(options);
    push("drizzle.service.config.ts", url("adhyayaan_reels_migrate", "adhyayaan_reels"), "reels");
    const tables = (await sql<{ tablename: string }>(adminReels, `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map((row) => row.tablename);
    assert.ok(tables.includes("reel_likes") && tables.includes("event_outbox"));
    assert.ok(!tables.includes("learners") && !tables.includes("learning_enrollments"), "no other service's tables");
    await assert.rejects(sql(url("adhyayaan_profile_app", "adhyayaan_reels"), "SELECT 1"), /permission denied for database/);
  });

  await t.test("cutover refuses without preparation and without a preflight", async () => {
    await assert.rejects(move.cutover(options), /Prepare the move first/);
  });

  await t.test("preflight backs up, restores and checks the counts", async () => {
    const result = await move.preflight(options);
    assert.equal(result.restoreChecked, true);
    assert.equal(result.counts.reel_likes, 2);
    assert.match(result.sha256, /^[0-9a-f]{64}$/);
  });

  await t.test("prepare copies the data and keeps streaming while the service writes", async () => {
    await move.prepare(options);
    await sql(reelsApp("adhyayaan"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'u3')`, [reel]);
    const report = await move.verify(options);
    assert.ok(report.every((row) => row.equal), JSON.stringify(report.filter((row) => !row.equal)));
    assert.equal(await count(adminReels, "reel_likes"), 3);
  });

  await t.test("cutover refuses while the service is connected", async () => {
    const live = new pg.Client({ connectionString: reelsApp("adhyayaan") });
    await live.connect();
    try { await assert.rejects(move.cutover(options), /Stop the service first/); } finally { await live.end(); }
  });

  await t.test("cutover refuses when the copies differ, and gives the service its writes back", async () => {
    await sql(adminReels, `UPDATE reel_comments SET body = 'tampered'`);
    await assert.rejects(move.cutover(options), /differ/);
    await sql(reelsApp("adhyayaan"), `INSERT INTO reel_saves (reel_id, user_id) VALUES ($1, 'u1')`, [reel]); // writes allowed again
    await sql(adminReels, `UPDATE reel_comments SET body = 'nice'`);
  });

  let outboxAtCutover = 0;
  await t.test("cutover: frozen, verified, plumbing rows and sequences carried, reverse replication on", async () => {
    outboxAtCutover = Number((await sql<{ max: string }>(adminShared, `SELECT max(id) AS max FROM event_outbox`))[0]!.max);
    const result = await move.cutover(options);
    assert.ok(result.report.every((row) => row.equal));
    assert.equal(await count(adminReels, "event_outbox"), await count(adminShared, "event_outbox", "producer = 'reels'"));
    assert.equal(await count(adminReels, "event_outbox", "producer <> 'reels'"), 0, "only Reels' outbox rows moved");
    assert.equal(await count(adminReels, "event_processed"), 1);
    assert.equal(await count(adminReels, "erased_subjects"), 1);
    await assert.rejects(sql(reelsApp("adhyayaan"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'u9')`, [reel]), /permission denied/);
    // Re-applying the role SQL does not give a moved service its old tables back.
    execFileSync(bin("psql"), [adminShared, "-X", "-q", "-f", join(repo, "deploy/postgres/service-roles.sql")], { stdio: ["ignore", "ignore", "inherit"] });
    await assert.rejects(sql(reelsApp("adhyayaan"), `SELECT count(*) FROM reels`), /permission denied/);
  });

  await t.test("the service runs on its own database, and its writes flow back to the old tables", async () => {
    const [{ id }] = await sql<{ id: string }>(reelsApp("adhyayaan_reels"), `INSERT INTO event_outbox (event_id, producer, type) VALUES ($1, 'reels', 'reel.watched') RETURNING id`, [randomUUID()]);
    assert.ok(Number(id) > outboxAtCutover + 2 ** 40 - 1, "a new outbox id cannot collide with ids the shared database hands out meanwhile");
    await sql(reelsApp("adhyayaan_reels"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'after-cutover')`, [reel]);
    await sql(reelsApp("adhyayaan_reels"), `DELETE FROM reel_comments`);
    await sql(reelsApp("adhyayaan_reels"), `UPDATE reels SET title = 'Renamed on the new database'`);
    const deadline = Date.now() + 30_000;
    while (await count(adminShared, "reel_likes", "user_id = 'after-cutover'") === 0) {
      assert.ok(Date.now() < deadline, "reverse replication did not deliver the write");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    await sql(url("adhyayaan_learning_app", "adhyayaan"), `INSERT INTO event_outbox (event_id, producer, type) VALUES ($1, 'learning', 'worklog.created')`, [randomUUID()]);
  });

  await t.test("finish refuses inside the 14-day window", async () => {
    await assert.rejects(move.finish(options), /rollback window ends/);
  });

  await t.test("rollback brings every write back to the shared database", async () => {
    const live = new pg.Client({ connectionString: reelsApp("adhyayaan_reels") });
    await live.connect();
    try { await assert.rejects(move.rollback(options), /Stop the service first/); } finally { await live.end(); }
    const result = await move.rollback(options);
    assert.ok(result.report.every((row) => row.equal));
    assert.equal((await sql<{ title: string }>(adminShared, `SELECT title FROM reels WHERE id = $1`, [reel]))[0]!.title, "Renamed on the new database");
    assert.equal(await count(adminShared, "reel_comments"), 0);
    assert.equal(await count(adminShared, "event_outbox", "producer = 'reels' AND type = 'reel.watched'"), 1, "the new database's outbox rows came back");
    assert.equal(await count(adminShared, "event_outbox", "producer = 'learning'"), 2, "other services' rows untouched");
    await sql(reelsApp("adhyayaan"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'after-rollback')`, [reel]);
    await assert.rejects(sql(reelsApp("adhyayaan_reels"), `INSERT INTO reel_likes (reel_id, user_id) VALUES ($1, 'x')`, [reel]), /permission denied/);
    const [{ nextId }] = await sql<{ nextId: string }>(reelsApp("adhyayaan"), `INSERT INTO event_outbox (event_id, producer, type) VALUES ($1, 'reels', 'reel.saved') RETURNING id AS "nextId"`, [randomUUID()]);
    assert.ok(Number(nextId) > outboxAtCutover + 2 ** 40, "the shared sequence continues past the copied-back ids");
  });

  await t.test("the move runs again after a reset, and the old tables go only after the window and a fresh backup", async () => {
    await assert.rejects(move.prepare(options), /reset-target/);
    await move.resetTarget(options);
    await move.preflight(options);
    await move.prepare(options);
    await move.verify(options);
    await move.cutover(options);
    assert.equal(await count(adminReels, "reel_likes", "user_id = 'after-rollback'"), 1);
    // The window is real time; here the ledger entry is aged instead (a fixture, not an option of the tool).
    await sql(adminShared, `UPDATE adhyayaan_ops.database_moves SET at = at - interval '15 days' WHERE service = 'reels' AND step = 'cutover' AND outcome = 'done'`);
    await move.finish(options);
    await assert.rejects(move.rollback(options), /rollback window has been closed/);
    await assert.rejects(move.dropOld(options), /--confirm reels/);
    await assert.rejects(move.dropOld({ ...options, confirm: "reels" }), /fresh backup/);
    await move.preflight(options);
    await move.dropOld({ ...options, confirm: "reels" });
    assert.equal((await sql(adminShared, `SELECT to_regclass('public.reel_likes') AS t`))[0]!.t, null);
    assert.equal(await count(adminShared, "event_outbox", "producer = 'reels'"), 0);
    assert.equal(await count(adminShared, "event_outbox", "producer = 'learning'"), 2);
    const steps = (await sql<{ step: string; outcome: string }>(adminShared, `SELECT step, outcome FROM adhyayaan_ops.database_moves WHERE service = 'reels' ORDER BY id`))
      .map((row) => `${row.step}:${row.outcome}`);
    assert.ok(steps.includes("cutover:failed") && steps.includes("rollback:done") && steps.at(-1) === "drop-old:done", steps.join(" "));
  });
});
