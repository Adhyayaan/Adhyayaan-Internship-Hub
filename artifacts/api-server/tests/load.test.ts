import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

// Load through the gateway on the split API (every process on its own database role), with failure injection:
// a service killed and restarted under load must fail only its own routes, briefly, and nothing else.
// LOAD_REQUESTS and LOAD_CONCURRENCY scale it (defaults suit CI); the thresholds are deliberately loose bounds for
// a shared runner, there to catch errors and pathological slowness, not to benchmark.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;
const REQUESTS = Number(process.env.LOAD_REQUESTS ?? 3000);
const CONCURRENCY = Number(process.env.LOAD_CONCURRENCY ?? 40);

const apiDir = join(import.meta.dirname, "..");
execFileSync(process.execPath, ["build.mjs"], { cwd: apiDir, stdio: "ignore" });
const [{ startServices }, schema, { inArray }, { serviceDatabaseUrls }] = await Promise.all([
  import("../run-services.mjs"), import("@workspace/db"), import("drizzle-orm"), import("./support/database-roles"),
]);
const { db, pool, learners, learnerSessions } = schema;

// Routes and the service behind each (registry.ts); all are reads a signed-in student makes on every visit.
const ROUTES = [
  { path: "/auth/me", service: "identity" }, { path: "/courses", service: "courses" }, { path: "/profile", service: "profile" },
  { path: "/reels", service: "reels" }, { path: "/enrollments", service: "learning" }, { path: "/notifications", service: "communication" },
  { path: "/projects/assignments", service: "projects" }, { path: "/ai/conversations", service: "ai" }, { path: "/jobhunt/exams", service: "jobhunt" },
];

type Result = { service: string; status: number; ms: number; at: number };
async function drive(gateway: string, cookies: string[], requests: number, concurrency: number): Promise<Result[]> {
  const results: Result[] = [];
  let next = 0;
  const worker = async () => {
    while (next < requests) {
      const i = next++;
      const route = ROUTES[i % ROUTES.length]!;
      const started = performance.now();
      const status = await fetch(`${gateway}/api${route.path}`, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: cookies[i % cookies.length]! } })
        .then(async (r) => { await r.arrayBuffer(); return r.status; }, () => 0);
      results.push({ service: route.service, status, ms: performance.now() - started, at: Date.now() });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}
const percentile = (values: number[], p: number) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!; };

test("the split API under load, and under a service failure", { timeout: 600_000 }, async (t) => {
  await db.delete(schema.serviceRateLimits);
  const running = await startServices({
    basePort: 5800, quiet: true,
    env: {
      DATABASE_URL: databaseUrl, ...serviceDatabaseUrls(databaseUrl), NODE_ENV: "production", PUBLIC_APP_ORIGIN: "https://example.test",
      AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1", AI_INTEGRATIONS_OPENAI_API_KEY: "test-config",
      STORAGE_PROVIDER: "local", JOBHUNT_SCHEDULER: "off", LOG_LEVEL: "warn", KAFKA_BROKERS: process.env.KAFKA_BROKERS ?? "127.0.0.1:19092",
    },
  });
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await running.stop();
      if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
    } finally {
      await pool.end();
    }
  });
  // Twenty students with sessions opened directly (the sign-in limit is not what is measured).
  const cookies: string[] = [];
  for (let i = 0; i < 20; i++) {
    const id = randomUUID(), token = randomBytes(32).toString("base64url");
    await db.insert(learners).values({ id, email: `${id}@example.test`, role: "student", passwordHash: "x", name: `load ${i}`, college: "Test College", discipline: "General" });
    await db.insert(learnerSessions).values({ tokenHash: createHash("sha256").update(token).digest("hex"), userId: id, expiresAt: new Date(Date.now() + 60 * 60_000) });
    accounts.push(id);
    cookies.push(`adhyayaan_session=${token}`);
  }
  // Warm every route once (first-request compilation, connection pools).
  await drive(running.gateway, cookies, ROUTES.length * 2, 1);

  await t.test(`${REQUESTS} requests at concurrency ${CONCURRENCY}: no errors, bounded latency`, async (t) => {
    const started = performance.now();
    const results = await drive(running.gateway, cookies, REQUESTS, CONCURRENCY);
    const seconds = (performance.now() - started) / 1000;
    const failed = results.filter((r) => r.status !== 200);
    const ms = results.map((r) => r.ms);
    const summary = { requests: results.length, perSecond: Math.round(results.length / seconds), p50: Math.round(percentile(ms, 50)), p95: Math.round(percentile(ms, 95)), p99: Math.round(percentile(ms, 99)), failed: failed.length };
    t.diagnostic(JSON.stringify(summary));
    for (const service of new Set(ROUTES.map((r) => r.service))) {
      t.diagnostic(`${service}: p95 ${Math.round(percentile(results.filter((r) => r.service === service).map((r) => r.ms), 95))} ms`);
    }
    assert.equal(failed.length, 0, JSON.stringify(failed.slice(0, 5)));
    assert.ok(summary.p99 < 3_000, `p99 ${summary.p99} ms`);
  });

  await t.test("a service killed under load fails only its own routes, and only while it is down", async (t) => {
    let downAt = 0, upAt = 0;
    const load = drive(running.gateway, cookies, REQUESTS, CONCURRENCY);
    await new Promise((resolve) => setTimeout(resolve, 500));
    downAt = Date.now();
    await running.stopOne("reels");
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await running.restart("reels");
    upAt = Date.now();
    const results = await load;
    const others = results.filter((r) => r.service !== "reels" && r.status !== 200);
    assert.equal(others.length, 0, `other services failed: ${JSON.stringify(others.slice(0, 5))}`);
    const reelsFailures = results.filter((r) => r.service === "reels" && r.status !== 200);
    t.diagnostic(`reels failures while down: ${reelsFailures.length}`);
    assert.ok(reelsFailures.every((r) => r.status === 502 || r.status === 503), `reels failed with: ${[...new Set(reelsFailures.map((r) => r.status))].join(", ")}`);
    // Failures only between the stop and a short moment after the restart (requests in flight at that moment).
    assert.ok(reelsFailures.every((r) => r.at >= downAt && r.at <= upAt + 2_000), "reels failed outside the outage");
    assert.equal((await fetch(`${running.gateway}/api/reels`, { headers: { "Sec-Fetch-Site": "same-origin", Cookie: cookies[0]! } })).status, 200);
  });
});
