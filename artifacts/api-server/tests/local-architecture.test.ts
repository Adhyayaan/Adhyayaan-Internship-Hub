import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { WebSocket } from "ws";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

/**
 * The new architecture end to end, as `pnpm local` runs it: nine service databases (adhyayaan_it_<service>, the tests'
 * own), the version-controlled migrations, a sanitized snapshot of the monolith's production schema (origin/main)
 * imported into them, then the gateway, eight services and the worker on Kafka and Redis. Covers the import's data
 * integrity, sign-in with imported passwords, learning progress, sequences, storage references, the outbox, Kafka
 * consumers, WebSockets across services, projection backfills, database isolation and recovery from a stopped
 * consumer and a stopped broker.
 *
 * Needs the local infrastructure (pnpm local up, or docker compose -f deploy/local/compose.yaml up -d --wait and
 * KAFKA_NAMESPACE=test node deploy/kafka/provision.mjs --local) with the local processes stopped (pnpm local stop):
 * its topics and groups are its own, but it stops and restarts the shared broker. SNAPSHOT_SCHEMA_REF picks the monolith schema (default origin/main).
 */
const repo = join(import.meta.dirname, "../../..");
const apiDir = join(repo, "artifacts/api-server");
const PREFIX = "adhyayaan_it";
const compose = ["compose", "-f", join(repo, "deploy/local/compose.yaml")];

const local = await import("../tools/local-stack.mts");
const { importSnapshot, ImportRefused } = await import("../tools/import-snapshot.mts");
const migrate = await import("../tools/migrate.mts");
const { SERVICES } = migrate;
type Service = typeof SERVICES[number];

for (const name of ["gateway", "courses", "profile"]) {
  const file = join(repo, ".local/run", `${name}.json`);
  if (existsSync(file)) {
    const { pid } = JSON.parse(readFileSync(file, "utf8")) as { pid: number };
    let running = true;
    try { process.kill(pid, 0); } catch { running = false; }
    if (running) throw new Error("Stop the local processes first (pnpm local stop): they share Kafka's consumer groups with this test.");
  }
}

const sh = (cmd: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) => {
  const result = spawnSync(cmd, args, { cwd: opts.cwd ?? repo, env: opts.env ?? process.env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${result.stderr || result.stdout}`);
  return result.stdout;
};
async function withPg<T>(url: string, use: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try { return await use(client); } finally { await client.end(); }
}
const it = (service: Service) => local.appUrl(service, PREFIX);
const maskedEmail = (email: string) => `learner-${createHash("md5").update(email.toLowerCase()).digest("hex").slice(0, 12)}@example.invalid`;
async function eventually<T>(check: () => Promise<T | null | undefined | false>, label: string, timeoutMs = 45_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

// ---- Fresh service databases from the migrations ----
await withPg(local.adminUrl(), async (admin) => {
  const { rows } = await admin.query(`SELECT datname FROM pg_database WHERE datname LIKE '${PREFIX}\\_%'`);
  for (const { datname } of rows) await admin.query(`DROP DATABASE "${datname}" WITH (FORCE)`);
});
await local.createDatabases(PREFIX);
await local.migrateAll(() => {}, PREFIX);
execFileSync(process.execPath, ["build.mjs"], { cwd: apiDir, stdio: "ignore" });

// ---- The monolith as production has it: origin/main's schema, with representative data ----
const ref = process.env.SNAPSHOT_SCHEMA_REF ?? "origin/main";
const schemaDir = join(repo, "lib/db/.local/main-schema");
rmSync(schemaDir, { recursive: true, force: true });
mkdirSync(join(schemaDir, "schema"), { recursive: true });
for (const file of sh("git", ["ls-tree", "--name-only", `${ref}:lib/db/src/schema`]).trim().split("\n")) {
  writeFileSync(join(schemaDir, "schema", file), sh("git", ["show", `${ref}:lib/db/src/schema/${file}`]));
}
const sourceDb = `${PREFIX}_monolith`;
writeFileSync(join(schemaDir, "drizzle.config.ts"), `import { defineConfig } from "drizzle-kit";
export default defineConfig({ schema: ${JSON.stringify(join(schemaDir, "schema/index.ts"))}, dialect: "postgresql", dbCredentials: { url: ${JSON.stringify(local.adminUrl(sourceDb))} } });\n`);
await withPg(local.adminUrl(), (admin) => admin.query(`CREATE DATABASE "${sourceDb}"`));
sh("pnpm", ["exec", "drizzle-kit", "push", "--force", "--config", join(schemaDir, "drizzle.config.ts")], { cwd: join(repo, "lib/db") });

// auth.ts loads @workspace/db, which wants a DATABASE_URL; only its password helpers are used here.
process.env.DATABASE_URL ??= local.adminUrl(sourceDb);
const { hashPassword } = await import("../src/lib/auth.ts");
const studentEmail = `Imported.Student.${randomUUID().slice(0, 6)}@College.example`;
const studentPassword = "imported student password";
const ids = { student: randomUUID(), guide: randomUUID(), enrollment: randomUUID(), log1: randomUUID(), log2: randomUUID(), message: randomUUID(), attachment: randomUUID() };
const created = new Date("2025-03-04T05:06:07.123Z");
let studentHash = "";

/** Inserts a row, filling required columns the fixture does not care about with values of the right type. */
async function insert(client: pg.Client, table: string, values: Record<string, unknown>) {
  const { rows: columns } = await client.query(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = $1`, [table]);
  assert.ok(columns.length, `${table} exists in ${ref}`);
  const row: Record<string, unknown> = { ...values };
  for (const c of columns) {
    if (c.column_name in row || c.is_nullable === "YES" || c.column_default !== null) continue;
    row[c.column_name] = /int|numeric|real|double/.test(c.data_type) ? 1 : c.data_type === "boolean" ? false
      : c.data_type.startsWith("timestamp") ? created : c.data_type === "date" ? "2025-03-04" : /json/.test(c.data_type) ? "{}"
      : c.data_type === "ARRAY" ? "{}" : c.data_type === "uuid" ? randomUUID() : `${table}-${c.column_name}`;
  }
  const keys = Object.keys(row);
  await client.query(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, keys.map((k) => row[k]));
}

await withPg(local.adminUrl(sourceDb), async (db) => {
  studentHash = await hashPassword(studentPassword);
  await insert(db, "learners", { id: ids.student, name: "Imported Student", email: studentEmail, password_hash: studentHash, role: "student", created_at: created });
  await insert(db, "learners", { id: ids.guide, name: "Imported Guide", email: `guide.${randomUUID().slice(0, 6)}@college.example`, password_hash: await hashPassword("imported guide password"), role: "guide", created_at: created });
  await insert(db, "learner_sessions", { token_hash: `session-${randomUUID()}`, user_id: ids.student, expires_at: new Date(Date.now() + 86_400_000) });
  await insert(db, "password_reset_tokens", { id: randomUUID(), user_id: ids.student, token_hash: `reset-${randomUUID()}`, expires_at: new Date(Date.now() + 60_000) });
  const [course] = JSON.parse(readFileSync(join(apiDir, "src/content-seed/courses.json"), "utf8")) as { id: string }[];
  await insert(db, "learning_enrollments", { id: ids.enrollment, user_id: ids.student, guide_id: ids.guide, course_id: course!.id, hours: 60, created_at: created });
  await insert(db, "learning_work_logs", { id: ids.log1, enrollment_id: ids.enrollment, user_id: ids.student, date: "2025-03-04", hours: 2, activity: "Planned the survey", learning: "How to frame neutral questions" });
  await insert(db, "learning_work_logs", { id: ids.log2, enrollment_id: ids.enrollment, user_id: ids.student, date: "2025-03-05", hours: 3, activity: "Ran the pilot", learning: "Pilots catch unclear wording" });
  await insert(db, "learning_mentorship_messages", { id: ids.message, enrollment_id: ids.enrollment, sender_id: ids.student, sender_role: "student", kind: "text", body: "Hello", created_at: created });
  await insert(db, "learning_mentorship_attachments", { id: ids.attachment, message_id: ids.message, uploaded_by: ids.student, object_path: `mentorship/${ids.attachment}`, file_name: "notes.pdf", content_type: "application/pdf", size: 1234, created_at: created });
  // Serial ids (AI's conversations and messages): the copies must keep the ids and their sequences continue past them.
  const { rows: [conversation] } = await db.query(`INSERT INTO conversations (title) VALUES ('Imported') RETURNING id`).catch(async () => {
    await insert(db, "conversations", { title: "Imported" });
    return db.query(`SELECT max(id) AS id FROM conversations`);
  });
  for (let i = 0; i < 5; i++) await insert(db, "messages", { conversation_id: conversation.id, role: "user", content: `message ${i}` });
  // The monolith's own event plumbing, which the new architecture replaces.
  const plumbing = (await db.query(`SELECT to_regclass('event_deliveries') AS t`)).rows[0].t;
  if (plumbing) await db.query(`INSERT INTO event_deliveries DEFAULT VALUES`).catch(() => {});
});
// The catalogue and study books, as production has them (content_documents, content_assets and the image bytes).
const storageDir = mkdtempSync(join(tmpdir(), "adhyayaan-storage-"));
sh("pnpm", ["--silent", "--filter", "@workspace/scripts", "run", "content:seed"], {
  env: { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: local.adminUrl(sourceDb), STORAGE_PROVIDER: "local", LOCAL_STORAGE_ROOT: storageDir, NODE_ENV: "development" } as NodeJS.ProcessEnv,
});
const snapshotDir = mkdtempSync(join(tmpdir(), "adhyayaan-snapshot-"));
const snapshot = join(snapshotDir, "monolith.dump");
writeFileSync(snapshot, execFileSync("docker", [...compose, "exec", "-T", "postgres", "pg_dump", "-Fc", "-U", "adhyayaan_local", "-d", sourceDb], { maxBuffer: 1 << 30 }));

const mailDir = mkdtempSync(join(tmpdir(), "adhyayaan-mail-"));
const keysDir = mkdtempSync(join(tmpdir(), "adhyayaan-keys-"));
const { startServices, createKeysDir, topology } = await import("../run-services.mjs");
createKeysDir(keysDir);
const env = {
  NODE_ENV: "production", PUBLIC_APP_ORIGIN: "https://example.test",
  ...Object.fromEntries(SERVICES.map((s) => [`DATABASE_URL_${s.toUpperCase()}`, it(s)])),
  DATABASE_URL: it("identity"),
  KAFKA_BROKERS: local.LOCAL.kafka, REDIS_URL: local.LOCAL.redisApp,
  EXTERNAL_SIDE_EFFECTS: "off", LOCAL_MAIL_DIR: mailDir, STORAGE_PROVIDER: "local", LOCAL_STORAGE_ROOT: storageDir,
  JOBHUNT_SCHEDULER: "off", SESSION_SECRET: "test-session-secret-test-session-secret",
  AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1", AI_INTEGRATIONS_OPENAI_API_KEY: "test-config",
  SERVICE_KEYS_DIR: keysDir,
};
const BASE_PORT = 5600;

test("the new architecture, from a monolith snapshot to the running services", { timeout: 900_000 }, async (t) => {
  let running: Awaited<ReturnType<typeof startServices>> | undefined;
  const sockets: WebSocket[] = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await running?.stop();
    // Leave the broker running for whoever comes next, even if a subtest stopped it.
    spawnSync("docker", [...compose, "start", "kafka"], { stdio: "ignore" });
    for (const dir of [snapshotDir, mailDir, storageDir, keysDir, schemaDir]) rmSync(dir, { recursive: true, force: true });
  });

  let report!: Awaited<ReturnType<typeof importSnapshot>>;
  await t.test("the import copies every service's data exactly and sanitizes it", async () => {
    report = await importSnapshot({ snapshot, prefix: PREFIX, log: () => {} });
    assert.equal(report.tables.learners?.rows, 2);
    assert.equal(report.tables.learning_enrollments?.service, "learning");
    assert.equal(report.tables.learning_work_logs?.rows, 2);
    assert.equal(report.tables.messages?.rows, 5);
    assert.ok(report.skippedSourceTables.every((table) => !report.tables[table]), "skipped tables are not copied");
    assert.ok(report.profileActivity >= 3, "profile activity is built from the enrolment and both logs");
    assert.equal(report.storageReferences["learning_mentorship_attachments.object_path"], 1);
    assert.ok((report.tables.content_documents?.rows ?? 0) > 0, "the catalogue is imported");
    assert.equal(report.storageReferences["content_assets.storage_key"], report.tables.content_assets?.rows);

    await withPg(it("identity"), async (db) => {
      const { rows: [student] } = await db.query(`SELECT * FROM learners WHERE id = $1`, [ids.student]);
      assert.equal(student.email, maskedEmail(studentEmail), "emails are masked");
      assert.equal(student.password_hash, studentHash, "password hashes are kept unless --dev-password");
      assert.equal(student.created_at.toISOString(), created.toISOString(), "timestamps are kept to the millisecond");
      assert.equal(Number((await db.query(`SELECT count(*) FROM learner_sessions`)).rows[0].count), 0, "sessions are not imported");
      assert.equal(Number((await db.query(`SELECT count(*) FROM password_reset_tokens`)).rows[0].count), 0, "reset tokens are not imported");
    });
    await withPg(it("learning"), async (db) => {
      const { rows } = await db.query(`SELECT id, guide_id, user_id FROM learning_enrollments`);
      assert.deepEqual(rows, [{ id: ids.enrollment, guide_id: ids.guide, user_id: ids.student }], "ids and references are kept");
      const { rows: logs } = await db.query(`SELECT id FROM learning_work_logs WHERE enrollment_id = $1 ORDER BY date`, [ids.enrollment]);
      assert.deepEqual(logs.map((r) => r.id), [ids.log1, ids.log2]);
    });
    await withPg(it("ai"), async (db) => {
      // As the service's own runtime login: the sequence continues past the imported ids.
      const max = Number((await db.query(`SELECT max(id) FROM messages`)).rows[0].max);
      const { rows: [next] } = await db.query(`INSERT INTO messages (conversation_id, role, content) SELECT conversation_id, 'user', 'after import' FROM messages LIMIT 1 RETURNING id`);
      assert.ok(next.id > max, `new id ${next.id} follows the imported ${max}`);
    });
    await withPg(it("profile"), async (db) => {
      assert.ok(Number((await db.query(`SELECT count(*) FROM profile_activity WHERE learner_id = $1`, [ids.student])).rows[0].count) >= 3);
    });
  });

  await t.test("a second import needs --replace, and a snapshot column with no place in the new schema stops it", async () => {
    await assert.rejects(importSnapshot({ snapshot, prefix: PREFIX, log: () => {} }), (error) => error instanceof ImportRefused && /--replace/.test(error.message));
    await withPg(local.adminUrl(sourceDb), (db) => db.query(`ALTER TABLE learning_work_logs ADD COLUMN legacy_note text DEFAULT 'kept'`));
    const changed = join(snapshotDir, "changed.dump");
    writeFileSync(changed, execFileSync("docker", [...compose, "exec", "-T", "postgres", "pg_dump", "-Fc", "-U", "adhyayaan_local", "-d", sourceDb], { maxBuffer: 1 << 30 }));
    await assert.rejects(importSnapshot({ snapshot: changed, prefix: PREFIX, replace: true, log: () => {} }),
      (error) => error instanceof ImportRefused && /learning_work_logs: legacy_note/.test(error.message));
    // Refused before any copy: the first import's data is untouched.
    await withPg(it("learning"), async (db) => assert.equal(Number((await db.query(`SELECT count(*) FROM learning_work_logs`)).rows[0].count), 2));
  });

  await t.test("the migrations the import ran on are the repository's, all applied", async () => {
    const targets = SERVICES.map((service) => ({ service, url: local.migrateUrl(service, PREFIX) }));
    assert.equal(await migrate.run("check", targets, { log: () => {} }), 0);
  });

  await t.test("each service's login reaches only its own database and cannot change its schema", async () => {
    await assert.rejects(withPg(local.appUrl("reels", PREFIX).replace(`${PREFIX}_reels`, `${PREFIX}_identity`), (db) => db.query("SELECT 1")),
      /permission denied for database/);
    await assert.rejects(withPg(it("reels"), (db) => db.query("CREATE TABLE intruder (id int)")), /permission denied/);
    await assert.rejects(withPg(it("learning"), (db) => db.query("DROP TABLE learning_work_logs")), /must be owner|permission denied/);
  });

  running = await startServices({ basePort: BASE_PORT, quiet: true, env, keysDir });
  const gateway = running.gateway;
  const call = (path: string, cookie?: string, init: RequestInit & { json?: unknown } = {}) => fetch(`${gateway}/api${path}`, {
    ...init,
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers as Record<string, string> },
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
  });
  const cookieOf = (response: Response) => response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const mails = () => readdirSync(mailDir).sort().map((f) => JSON.parse(readFileSync(join(mailDir, f), "utf8")) as { to: string; subject: string; text: string });
  async function register(email: string, password: string) {
    assert.equal((await call("/auth/register/code", undefined, { method: "POST", json: { email } })).status, 202);
    const mail = await eventually(async () => mails().find((m) => m.to === email.toLowerCase()), "the sign-up code email", 10_000);
    const code = mail.text.match(/\b(\d{6})\b/)![1];
    const response = await call("/auth/register", undefined, { method: "POST", json: { name: "New Learner", email, password, lifeStage: "undergraduate", college: "Test College", discipline: "Statistics", code } });
    assert.equal(response.status, 201, await response.clone().text());
    return { cookie: cookieOf(response), id: ((await response.json()) as { user: { id: string } }).user.id };
  }

  let studentCookie = "";
  await t.test("imported learners sign in with their own passwords and see their progress", async () => {
    const login = await call("/auth/login", undefined, { method: "POST", json: { email: maskedEmail(studentEmail), password: studentPassword } });
    assert.equal(login.status, 200, await login.clone().text());
    studentCookie = cookieOf(login);
    const me = (await (await call("/auth/me", studentCookie)).json()) as { user: { id: string; name: string } };
    assert.deepEqual([me.user.id, me.user.name], [ids.student, "Imported Student"]);
    const enrollments = (await (await call("/enrollments", studentCookie)).json()) as { id: string }[];
    assert.deepEqual(enrollments.map((e) => e.id), [ids.enrollment]);
    const logs = (await (await call(`/logs?enrollmentId=${ids.enrollment}`, studentCookie)).json()) as { id: string }[];
    assert.deepEqual(logs.map((l) => l.id).sort(), [ids.log1, ids.log2].sort());
    const wrong = await call("/auth/login", undefined, { method: "POST", json: { email: maskedEmail(studentEmail), password: "not the password" } });
    assert.equal(wrong.status, 401);
  });

  await t.test("projection backfills fill every service's directories over gRPC", async () => {
    const { processSpec } = topology({ basePort: BASE_PORT, env, keysDir });
    for (const service of ["identity", "profile", "learning", "communication", "projects"]) {
      const spec = processSpec(service === "identity" ? "gateway" : service);
      sh(process.execPath, ["--import", "tsx", join(apiDir, "tools/projection-backfill.mts"), service], { cwd: join(repo, "scripts"), env: { ...spec.env, LOG_LEVEL: "warn" } as NodeJS.ProcessEnv });
    }
    await withPg(it("profile"), async (db) => {
      const { rows } = await db.query(`SELECT email FROM profile_learner_directory WHERE id = $1`, [ids.student]);
      assert.deepEqual(rows, [{ email: maskedEmail(studentEmail) }]);
      assert.equal(Number((await db.query(`SELECT count(*) FROM profile_enrollment_directory WHERE id = $1`, [ids.enrollment])).rows[0].count), 1);
    });
    await withPg(it("identity"), async (db) => {
      assert.equal(Number((await db.query(`SELECT count(*) FROM identity_enrollment_directory WHERE id = $1`, [ids.enrollment])).rows[0].count), 1);
    });
  });

  let fresh: { cookie: string; id: string };
  await t.test("a new account goes through the outbox and Kafka to the other services; no email leaves the machine", async () => {
    fresh = await register(`new.${randomUUID().slice(0, 8)}@example.test`, "a brand new password");
    await eventually(() => withPg(it("identity"), async (db) => (await db.query(`SELECT 1 FROM event_outbox WHERE learner_id = $1 AND type = 'learner.registered' AND published_at IS NOT NULL`, [fresh.id])).rowCount), "the outbox relay");
    await eventually(() => withPg(it("profile"), async (db) => (await db.query(`SELECT 1 FROM profile_learner_directory WHERE id = $1`, [fresh.id])).rowCount), "Profile's consumer");
    assert.ok(mails().some((m) => /code/i.test(m.subject)), "the sign-up code was written to LOCAL_MAIL_DIR");
  });

  await t.test("WebSockets reach Communication through the gateway, and a password reset in Identity closes them", async () => {
    const port = new URL(gateway).port;
    const upgrade = (headers: Record<string, string>) => new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${gateway}/ws`, { headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", ...headers } });
      req.on("upgrade", (res, socket) => { socket.destroy(); resolve(res.statusCode ?? 0); });
      req.on("response", (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.on("error", reject);
      req.end();
    });
    const anonymous = await upgrade({});
    assert.equal(await upgrade({ Cookie: studentCookie, Origin: "https://attacker.example" }), 403, "another site's page cannot open the socket");
    assert.equal(anonymous, 401);
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { Cookie: studentCookie }, origin: gateway });
    sockets.push(socket);
    await new Promise((resolve, reject) => { socket.once("open", resolve); socket.once("error", reject); });
    const closed = new Promise<number>((resolve) => socket.once("close", (code) => resolve(code)));
    const before = mails().length;
    assert.equal((await call("/auth/password/forgot", undefined, { method: "POST", json: { email: maskedEmail(studentEmail) } })).status, 202);
    const mail = await eventually(async () => mails().slice(before).find((m) => /reset/i.test(m.subject)), "the reset email", 10_000);
    const token = mail.text.match(/reset-password#token=([A-Za-z0-9_-]{43})/)![1];
    assert.equal((await call("/auth/password/reset", undefined, { method: "POST", json: { token, newPassword: "a new imported password" } })).status, 200);
    assert.equal(await Promise.race([closed, new Promise<number>((resolve) => setTimeout(() => resolve(-1), 30_000))]), 1008);
    assert.equal((await call("/auth/me", studentCookie).then((r) => r.json()) as { user: unknown }).user, null);
  });

  await t.test("a consumer that was down catches up from its committed offset", async () => {
    await running!.stopOne("profile");
    const late = await register(`late.${randomUUID().slice(0, 8)}@example.test`, "a password for later");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await withPg(it("profile"), async (db) => assert.equal((await db.query(`SELECT 1 FROM profile_learner_directory WHERE id = $1`, [late.id])).rowCount, 0));
    await running!.start("profile");
    await eventually(() => withPg(it("profile"), async (db) => (await db.query(`SELECT 1 FROM profile_learner_directory WHERE id = $1`, [late.id])).rowCount), "Profile after its restart");
  });

  await t.test("with the broker down, events wait in the outbox and are delivered once it is back", async () => {
    sh("docker", [...compose, "stop", "kafka"]);
    let waiting: { id: string };
    try {
      waiting = await register(`offline.${randomUUID().slice(0, 8)}@example.test`, "a password while offline");
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await withPg(it("identity"), async (db) => {
        const { rows } = await db.query(`SELECT published_at FROM event_outbox WHERE learner_id = $1 AND type = 'learner.registered'`, [waiting.id]);
        assert.equal(rows.length, 1, "the event is in the outbox");
        assert.equal(rows[0].published_at, null, "and not yet published");
      });
    } finally {
      sh("docker", [...compose, "up", "-d", "--wait", "kafka"]);
    }
    await eventually(() => withPg(it("profile"), async (db) => (await db.query(`SELECT 1 FROM profile_learner_directory WHERE id = $1`, [waiting!.id])).rowCount), "delivery after the broker returned", 120_000);
  });

  await t.test("the import with --dev-password lets developers sign in as anyone", async () => {
    await running!.stop();
    running = undefined;
    await importSnapshot({ snapshot, prefix: PREFIX, replace: true, devPassword: "local dev password", log: () => {} });
    await withPg(it("identity"), async (db) => {
      const { rows: [student] } = await db.query(`SELECT password_hash FROM learners WHERE id = $1`, [ids.student]);
      const { verifyPassword } = await import("../src/lib/auth.ts");
      assert.equal(await verifyPassword("local dev password", student.password_hash), true);
      assert.equal(await verifyPassword(studentPassword, student.password_hash), false);
    });
  });
});
