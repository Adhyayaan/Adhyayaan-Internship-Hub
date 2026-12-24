import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";

// Phase 6, Postgres and Redis across hosts: both serve TLS 1.3 with certificates from deploy/pki/internal-ca.sh, and
// the application's connection settings verify them (sslmode=verify-full + sslrootcert, as create-logins.sh
// --sslrootcert writes; rediss:// + REDIS_TLS_CA). A private Postgres cluster (initdb, PG_BIN) and a throwaway
// Redis container; the developer's and CI's own servers are not touched.
const repo = join(import.meta.dirname, "../../..");
const bin = (name: string) => (process.env.PG_BIN ? join(process.env.PG_BIN, name) : name);
const root = mkdtempSync(join(tmpdir(), "adhyayaan-stores-tls-"));
const tls = join(root, "tls"), other = join(root, "other");
const pki = (...args: string[]) => execFileSync("bash", [join(repo, "deploy/pki/internal-ca.sh"), ...args], { stdio: ["ignore", "ignore", "inherit"] });
pki("init", "--pki", join(root, "ca"));
for (const name of ["postgres", "redis"]) pki("issue", "--pki", join(root, "ca"), "--out", tls, "--name", name, "--dns", "localhost", "--ip", "127.0.0.1");
pki("init", "--pki", join(root, "other-ca"));
pki("issue", "--pki", join(root, "other-ca"), "--out", other, "--name", "postgres", "--ip", "127.0.0.1");

async function freePort() {
  return new Promise<number>((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => { const { port } = server.address() as AddressInfo; server.close(() => resolve(port)); });
  });
}

// Postgres: TLS only (hostssl), TLS 1.3 minimum.
const dataDir = join(root, "data"), pgPort = await freePort();
execFileSync(bin("initdb"), ["-D", dataDir, "-U", "admin", "--auth=trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
cpSync(join(tls, "postgres.crt"), join(dataDir, "server.crt"));
cpSync(join(tls, "postgres.key"), join(dataDir, "server.key"));
chmodSync(join(dataDir, "server.key"), 0o600);
appendFileSync(join(dataDir, "postgresql.auto.conf"), `port = ${pgPort}\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = '${root}'\nssl = on\nssl_min_protocol_version = 'TLSv1.3'\n`);
writeFileSync(join(dataDir, "pg_hba.conf"), "local all all trust\nhostssl all all 127.0.0.1/32 trust\n");
execFileSync(bin("pg_ctl"), ["-D", dataDir, "-l", join(root, "pg.log"), "-w", "start"], { stdio: "ignore" });

// Redis: TLS port only, the plain port off, client certificates not asked for (the ACL password authenticates).
const redisPort = await freePort();
const container = `adhyayaan-redis-tls-${randomBytes(4).toString("hex")}`;
const image = readFileSync(join(repo, "deploy/local/compose.yaml"), "utf8").match(/image: (redis:[^\s]+)/)![1]!;
chmodSync(join(tls, "redis.key"), 0o444); // the container's user is not this one
execFileSync("docker", ["run", "-d", "--rm", "--name", container, "-p", `127.0.0.1:${redisPort}:6380`, "-v", `${tls}:/tls:ro`, image,
  "redis-server", "--port", "0", "--tls-port", "6380", "--tls-cert-file", "/tls/redis.crt", "--tls-key-file", "/tls/redis.key",
  "--tls-ca-cert-file", "/tls/ca.crt", "--tls-auth-clients", "no", "--tls-protocols", "TLSv1.3", "--requirepass", "tls-test",
  "--save", "", "--appendonly", "no"], { stdio: "ignore" });

const pgUrl = (query: string) => `postgresql://admin@127.0.0.1:${pgPort}/postgres?${query}`;
async function pgSsl(url: string) {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  await client.connect();
  try { return (await client.query(`SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid()`)).rows[0] as { ssl: boolean; version: string }; } finally { await client.end(); }
}

test("Postgres and Redis across hosts: TLS 1.3, verified against the internal CA", { timeout: 120_000 }, async (t) => {
  t.after(() => {
    try { execFileSync(bin("pg_ctl"), ["-D", dataDir, "-m", "immediate", "-w", "stop"], { stdio: "ignore" }); } catch { /* not running */ }
    try { execFileSync("docker", ["rm", "-f", container], { stdio: "ignore" }); } catch { /* gone */ }
    rmSync(root, { recursive: true, force: true });
  });

  await t.test("Postgres: verify-full against the internal CA connects over TLS 1.3", async () => {
    assert.deepEqual(await pgSsl(pgUrl(`sslmode=verify-full&sslrootcert=${join(tls, "ca.crt")}`)), { ssl: true, version: "TLSv1.3" });
  });

  await t.test("Postgres: another CA's trust, or no TLS, is refused", async () => {
    await assert.rejects(pgSsl(pgUrl(`sslmode=verify-full&sslrootcert=${join(other, "ca.crt")}`)), /certificate|self.signed|verify/i);
    await assert.rejects(pgSsl(pgUrl("sslmode=disable")), /no pg_hba.conf entry|SSL off/i);
  });

  await t.test("create-logins.sh --sslrootcert writes a URL the driver verifies", async () => {
    const out = join(root, "logins");
    // The roles service-roles.sql would create (its grants need the full schema, which is not the point here).
    const admin = new pg.Client({ connectionString: pgUrl(`sslmode=verify-full&sslrootcert=${join(tls, "ca.crt")}`) });
    await admin.connect();
    for (const service of ["identity", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt"]) {
      await admin.query(`CREATE ROLE adhyayaan_${service} NOLOGIN; CREATE ROLE adhyayaan_${service}_owner NOLOGIN`);
    }
    await admin.query(`CREATE ROLE adhyayaan_monolith NOLOGIN`);
    await admin.end();
    execFileSync("bash", [join(repo, "deploy/postgres/create-logins.sh"), "--admin-url", `postgresql://admin@127.0.0.1:${pgPort}/postgres?host=${root}`,
      "--host", "127.0.0.1", "--port", String(pgPort), "--database", "postgres", "--out", out, "--local",
      "--sslmode", "verify-full", "--sslrootcert", join(tls, "ca.crt")], { stdio: "ignore", env: { ...process.env, PATH: `${process.env.PG_BIN ?? ""}:${process.env.PATH}` } });
    const url = readFileSync(join(out, "profile.env"), "utf8").trim().replace(/^DATABASE_URL=/, "");
    assert.match(url, /\?sslmode=verify-full&sslrootcert=/);
    assert.deepEqual(await pgSsl(url), { ssl: true, version: "TLSv1.3" }, "Profile's own login, over TLS");
  });

  await t.test("Redis: rediss:// with REDIS_TLS_CA reaches a TLS-only Redis; the limiters use it", async () => {
    process.env.REDIS_URL = `rediss://:tls-test@localhost:${redisPort}`;
    process.env.REDIS_TLS_CA = join(tls, "ca.crt");
    const { limitsRedis, readyLimitsRedis, closeLimitsRedis } = await import("../src/lib/redis");
    try {
      const deadline = Date.now() + 30_000;
      for (;;) {
        const redis = await readyLimitsRedis();
        if (await redis!.ping().then(() => true, () => false)) break;
        assert.ok(Date.now() < deadline, "Redis over TLS did not answer");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      assert.equal(await limitsRedis()!.set("rl:tls-check", "1", "PX", 10_000), "OK");
    } finally {
      await closeLimitsRedis();
    }
    const { Redis } = await import("ioredis");
    const untrusting = new Redis(`rediss://:tls-test@localhost:${redisPort}`, { tls: { ca: readFileSync(join(other, "ca.crt")) }, maxRetriesPerRequest: 0, retryStrategy: () => null, lazyConnect: true });
    const errors: string[] = [];
    untrusting.on("error", (error: Error) => errors.push(error.message));
    await assert.rejects(untrusting.connect());
    assert.ok(errors.some((message) => /certificate|self.signed|verify/i.test(message)), errors.join("; "));
    untrusting.disconnect();
  });
});
