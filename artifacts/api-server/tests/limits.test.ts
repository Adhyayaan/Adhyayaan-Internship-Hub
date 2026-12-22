import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { Redis } from "ioredis";

// Phase 5: rate limits and the AI lock in Redis, across replicas, and what each limiter does when Redis or
// Postgres fails. Replicas are real processes from the build; Redis and Postgres are reached through TCP proxies
// the test cuts, so the shared local servers are never stopped.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
// The local Redis of deploy/local/compose.yaml.
const redisUrl = new URL(process.env.TEST_REDIS_URL ?? "redis://:local-redis-password@127.0.0.1:16379");
// What the replicas use; set it to try the production ACL user (deploy/redis), which may not list keys.
const appRedisUrl = new URL(process.env.TEST_REDIS_APP_URL ?? redisUrl.toString());

const apiDir = join(import.meta.dirname, "..");
execFileSync(process.execPath, ["build.mjs"], { cwd: apiDir, stdio: "ignore" });

const db = new pg.Pool({ connectionString: databaseUrl });
const redis = new Redis(redisUrl.toString());

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A TCP proxy that can be cut (every connection dropped, new ones refused) and restored. */
async function proxy(targetPort: number) {
  const sockets = new Set<Socket>();
  let open = true;
  const server = createServer((client) => {
    if (!open) { client.destroy(); return; }
    const upstream = connect(targetPort, "127.0.0.1");
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => { sockets.delete(socket); client.destroy(); upstream.destroy(); });
    }
    client.pipe(upstream).pipe(client);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    cut() { open = false; for (const socket of sockets) socket.destroy(); },
    restore() { open = true; },
    close: () => new Promise((resolve) => { open = false; for (const socket of sockets) socket.destroy(); server.close(resolve); }),
  };
}

async function replica(env: Record<string, string>) {
  const port = await freePort();
  const lines: string[] = [];
  const child = spawn(process.execPath, ["--enable-source-maps", "dist/index.mjs"], {
    cwd: apiDir,
    env: {
      PATH: process.env.PATH!, NODE_ENV: "production", SERVICE: "all", PORT: String(port), HOST: "127.0.0.1",
      DATABASE_URL: databaseUrl!, PUBLIC_APP_ORIGIN: "https://example.test", STORAGE_PROVIDER: "local", JOBHUNT_SCHEDULER: "off",
      AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1", AI_INTEGRATIONS_OPENAI_API_KEY: "test-config", ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let exited: number | null = null;
  child.on("exit", (code) => { exited = code ?? -1; });
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding("utf8").on("data", (chunk: string) => lines.push(...chunk.split("\n").filter(Boolean)));
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (exited !== null) throw new Error(`replica exited (${exited}):\n${lines.slice(-20).join("\n")}`);
    if (await fetch(`${url}/api/study-media/mentor-avatar.png`, { headers: { "Sec-Fetch-Site": "same-origin" } }).then((r) => r.ok, () => false)) break;
    if (Date.now() > deadline) throw new Error(`replica did not start:\n${lines.slice(-20).join("\n")}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return {
    url, lines,
    alive: () => exited === null,
    stop: async () => { if (exited === null) { child.kill("SIGTERM"); await new Promise((resolve) => child.once("exit", resolve)); } },
  };
}

const call = (base: string, path: string, init: { method?: string; json?: unknown; cookie?: string } = {}) => fetch(`${base}/api${path}`, {
  method: init.method ?? "GET",
  headers: { "Sec-Fetch-Site": "same-origin", ...(init.cookie ? { Cookie: init.cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }) },
  body: init.json === undefined ? undefined : JSON.stringify(init.json),
});
const badLogin = (base: string) => call(base, "/auth/login", { method: "POST", json: { email: "nobody@example.test", password: "not the password" } });
const postgresHits = async (prefix: string) => Number((await db.query(`SELECT coalesce(sum(hits), 0) AS n FROM service_rate_limits WHERE key LIKE $1 AND reset_at > now()`, [`${prefix}:%`])).rows[0].n);
async function freshCounters() {
  await db.query(`DELETE FROM service_rate_limits`);
  const keys = [...await redis.keys("rl:*"), ...await redis.keys("ai-lock:*")];
  if (keys.length) await redis.del(...keys);
}

test("rate limits and the AI lock hold across replicas, and each limiter keeps its failure policy", { timeout: 240_000 }, async (t) => {
  const redisProxy = await proxy(Number(redisUrl.port));
  const viaProxy = new URL(appRedisUrl); viaProxy.port = String(redisProxy.port);
  const student = randomUUID();
  const running: { stop: () => Promise<void> }[] = [];
  t.after(async () => {
    await Promise.all(running.map((r) => r.stop()));
    await redisProxy.close();
    await db.query(`DELETE FROM learners WHERE id = $1`, [student]);
    await freshCounters();
    await db.end();
    redis.disconnect();
  });
  await freshCounters();
  await db.query(`INSERT INTO learners (id, email, role, password_hash, name, college, discipline, assessment_required) VALUES ($1, $2, 'student', 'x', 'limits student', 'Test College', 'General', false)`, [student, `${student}@example.test`]);
  const token = randomBytes(32).toString("base64url");
  await db.query(`INSERT INTO learner_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [createHash("sha256").update(token).digest("hex"), student]);
  const cookie = `adhyayaan_session=${token}`;

  const [a, b] = await Promise.all([replica({ REDIS_URL: viaProxy.toString() }), replica({ REDIS_URL: viaProxy.toString() })]);
  running.push(a, b);

  await t.test("two replicas share one sign-in limit, counted in Redis", async () => {
    for (let i = 0; i < 15; i++) assert.equal((await badLogin(i % 2 ? b.url : a.url)).status, 401, `attempt ${i + 1}`);
    assert.equal((await badLogin(a.url)).status, 429);
    assert.equal((await badLogin(b.url)).status, 429);
    assert.equal(await postgresHits("auth"), 0, "nothing counted in Postgres while Redis is up");
    assert.ok((await redis.keys("rl:auth:*")).length > 0);
  });

  await t.test("the AI lock is shared: a request held on one replica blocks the other", async () => {
    await redis.set(`ai-lock:${student}`, "held-elsewhere", "PX", 60_000);
    for (const replicaUrl of [a.url, b.url]) {
      const response = await call(replicaUrl, "/practice", { method: "POST", json: {}, cookie });
      assert.equal(response.status, 429);
      assert.match(((await response.json()) as { error: string }).error, /previous AI request/);
    }
    await redis.del(`ai-lock:${student}`);
  });

  await t.test("Redis down: sign-in limits move to Postgres, cheap routes stay open, the AI lock moves to Postgres", async () => {
    await freshCounters();
    redisProxy.cut();
    for (let i = 0; i < 15; i++) assert.equal((await badLogin(i % 2 ? b.url : a.url)).status, 401, `attempt ${i + 1}`);
    assert.equal((await badLogin(b.url)).status, 429, "the limit still holds across replicas");
    assert.equal(await postgresHits("auth"), 16);
    assert.equal((await call(a.url, "/study-media/mentor-avatar.png")).status, 200);
    assert.equal(await postgresHits("study-media"), 0, "an open limiter does not fall back; it lets the request through");
    await db.query(`INSERT INTO ai_active_requests (user_id, expires_at) VALUES ($1, now() + interval '1 minute')`, [student]);
    assert.equal((await call(a.url, "/practice", { method: "POST", json: {}, cookie })).status, 429);
    await db.query(`DELETE FROM ai_active_requests WHERE user_id = $1`, [student]);
    assert.ok(a.lines.some((line) => /counting in Postgres/.test(line)));
  });

  await t.test("Redis back: the replicas count in Redis again", async () => {
    redisProxy.restore();
    await freshCounters();
    const deadline = Date.now() + 15_000;
    while ((await redis.keys("rl:auth:*")).length === 0) {
      assert.ok(Date.now() < deadline, "the replica did not reconnect to Redis");
      await badLogin(a.url);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  });

  await t.test("Redis and Postgres both down: sign-in and AI refuse with 503, cheap routes still answer", async () => {
    const dbProxy = await proxy(Number(new URL(databaseUrl).port || 5432));
    const dbViaProxy = new URL(databaseUrl); dbViaProxy.port = String(dbProxy.port);
    const deadRedis = new URL(appRedisUrl); deadRedis.port = String(await freePort());
    const c = await replica({ REDIS_URL: deadRedis.toString(), DATABASE_URL: dbViaProxy.toString() });
    running.push(c);
    try {
      await freshCounters();
      assert.equal((await badLogin(c.url)).status, 401);
      assert.equal(await postgresHits("auth"), 1, "with Redis unreachable from the start, Postgres counts");
      dbProxy.cut();
      const refused = await badLogin(c.url);
      assert.equal(refused.status, 503);
      assert.equal(refused.headers.get("retry-after"), "60");
      assert.match(((await refused.json()) as { error: string }).error, /briefly unavailable/);
      assert.equal((await call(c.url, "/study-media/mentor-avatar.png")).status, 200);
      assert.ok(c.alive(), "losing both stores does not crash the process");
    } finally {
      await c.stop();
      await dbProxy.close();
    }
  });

  await t.test("LIMIT_STORE=postgres switches back to the Postgres store (the phase 5 rollback)", async () => {
    const d = await replica({ REDIS_URL: appRedisUrl.toString(), LIMIT_STORE: "postgres" });
    running.push(d);
    await freshCounters();
    assert.equal((await badLogin(d.url)).status, 401);
    assert.equal(await postgresHits("auth"), 1);
    assert.equal((await redis.keys("rl:*")).length, 0);
  });
});
