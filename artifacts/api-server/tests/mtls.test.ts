import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect as tlsConnect, type ConnectionOptions } from "node:tls";
import test from "node:test";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

// Phase 6: every internal hop over mutual TLS with certificates from deploy/pki/internal-ca.sh: gateway to
// services (REST and WebSocket upgrades), service to service (gRPC), and what a listener refuses.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;

const apiDir = join(import.meta.dirname, "..");
const ca = join(apiDir, "../../deploy/pki/internal-ca.sh");
execFileSync(process.execPath, ["build.mjs"], { cwd: apiDir, stdio: "ignore" });

const root = mkdtempSync(join(tmpdir(), "adhyayaan-mtls-"));
const pki = join(root, "ca"), tlsDir = join(root, "tls"), otherPki = join(root, "other-ca"), otherTls = join(root, "other-tls");
const PROCESSES = ["gateway", "profile", "courses", "reels", "learning", "projects", "communication", "ai", "jobhunt", "jobhunt-worker"];
const pkiTool = (...args: string[]) => execFileSync("bash", [ca, ...args], { stdio: ["ignore", "ignore", "inherit"] });
pkiTool("init", "--pki", pki);
for (const name of PROCESSES) pkiTool("issue", "--pki", pki, "--out", tlsDir, "--name", name, "--dns", "localhost", "--ip", "127.0.0.1", "--days", "2");
pkiTool("init", "--pki", otherPki);
pkiTool("issue", "--pki", otherPki, "--out", otherTls, "--name", "gateway", "--ip", "127.0.0.1");

const [{ startServices }, schema, { hashPassword }, { inArray }, connect, connectNode, contracts] = await Promise.all([
  import("../run-services.mjs"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"),
  import("@connectrpc/connect"), import("@connectrpc/connect-node"), import("@workspace/contracts"),
]);
const { db, pool, learners } = schema;
await db.delete(schema.serviceRateLimits);

const files = (dir: string, name: string) => ({ ca: readFileSync(join(dir, "ca.crt")), cert: readFileSync(join(dir, `${name}.crt`)), key: readFileSync(join(dir, `${name}.key`)) });

/** The certificate a listener presents, or the handshake error. */
function handshake(port: number, options: ConnectionOptions): Promise<{ serial: string } | { error: string }> {
  return new Promise((resolve) => {
    const socket = tlsConnect({ host: "127.0.0.1", port, ...options }, () => {
      const serial = socket.getPeerCertificate().serialNumber;
      // TLS 1.3 reports a refused client certificate after the handshake: wait to see whether the server hangs up.
      setTimeout(() => { resolve({ serial }); socket.destroy(); }, 300);
    });
    socket.on("error", (error) => resolve({ error: error.message }));
    socket.on("close", () => resolve({ error: "closed by the server" }));
  });
}
function httpsStatus(url: string, options: Record<string, unknown>): Promise<number | string> {
  return new Promise((resolve) => {
    const req = httpsRequest(url, { ...options, timeout: 3_000 }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (error) => resolve(error.message));
    req.end();
  });
}

test("internal traffic runs over mutual TLS, and listeners refuse everything else", { timeout: 240_000 }, async (t) => {
  const running = await startServices({
    basePort: 5600, quiet: true,
    env: {
      DATABASE_URL: databaseUrl, NODE_ENV: "production", PUBLIC_APP_ORIGIN: "https://example.test",
      AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1", AI_INTEGRATIONS_OPENAI_API_KEY: "test-config",
      STORAGE_PROVIDER: "local", JOBHUNT_SCHEDULER: "off", KAFKA_BROKERS: process.env.KAFKA_BROKERS ?? "127.0.0.1:19092",
      INTERNAL_TLS: "on", INTERNAL_TLS_DIR: tlsDir, INTERNAL_TLS_CHECK_SECONDS: "1",
    },
  });
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await running.stop();
      if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
    } finally {
      await pool.end();
      rmSync(root, { recursive: true, force: true });
    }
  });
  const call = (path: string, cookie?: string, json?: unknown) => fetch(`${running.gateway}/api${path}`, {
    method: json === undefined ? "GET" : "POST",
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(json === undefined ? {} : { "Content-Type": "application/json" }) },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const password = "mtls test password", passwordHash = await hashPassword(password);
  async function signIn(role: "student" | "guide") {
    const id = randomUUID(), email = `${id}@example.test`;
    await db.insert(learners).values({ id, email, role, passwordHash, name: `mtls ${role}`, college: "Test College", discipline: "General" });
    accounts.push(id);
    const login = await call("/auth/login", undefined, { email, password });
    assert.equal(login.status, 200);
    return login.headers.get("set-cookie")!.split(";")[0]!;
  }
  const cookie = await signIn("student");
  const guideCookie = await signIn("guide");

  await t.test("the gateway reaches every service over mutual TLS", async () => {
    for (const path of ["/courses", "/profile", "/reels", "/enrollments", "/notifications", "/ai/conversations", "/jobhunt/exams"]) {
      assert.equal((await call(path, cookie)).status, 200, path);
    }
  });

  await t.test("service-to-service gRPC works over mutual TLS", async () => {
    // Learning's enrolments page calls Identity and Courses over gRPC.
    assert.equal((await call("/enrollments", cookie)).status, 200);
    const { createClient } = connect;
    const health = createClient(contracts.healthV1.Health, connectNode.createGrpcTransport({
      baseUrl: `https://127.0.0.1:${running.grpcPorts.courses}`, nodeOptions: { ...files(tlsDir, "gateway"), minVersion: "TLSv1.3" },
    }));
    assert.equal((await health.check({})).status, contracts.healthV1.HealthCheckResponse_ServingStatus.SERVING);
  });

  await t.test("chat WebSockets are carried to Communication over TLS", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${running.gateway}/ws`, {
        headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", Cookie: guideCookie },
      });
      req.on("upgrade", (res, socket) => { socket.destroy(); resolve(res.statusCode ?? 0); });
      req.on("response", (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.on("error", reject);
      req.end();
    });
    assert.equal(status, 101);
  });

  await t.test("a listener refuses plain HTTP, no certificate, another CA's certificate and TLS 1.2", async () => {
    const port = running.ports.profile;
    const health = `https://127.0.0.1:${port}/api/healthz`;
    const plain = await fetch(`http://127.0.0.1:${port}/api/healthz`).then((r) => r.status, (error: Error) => error.message);
    assert.notEqual(plain, 200, "plain HTTP");
    const { ca: trust } = files(tlsDir, "gateway");
    assert.equal(typeof await httpsStatus(health, { ca: trust }), "string", "no client certificate");
    assert.equal(typeof await httpsStatus(health, { ca: trust, cert: files(otherTls, "gateway").cert, key: files(otherTls, "gateway").key }), "string", "another CA");
    assert.match(String(await httpsStatus(health, { ...files(tlsDir, "gateway"), maxVersion: "TLSv1.2" })), /version|protocol|alert/i, "TLS 1.2");
    assert.equal(await httpsStatus(health, files(tlsDir, "gateway")), 200, "the internal CA's certificate");
    const grpc = await handshake(running.grpcPorts.profile, { ca: trust });
    assert.ok("error" in grpc, "gRPC without a client certificate");
  });

  await t.test("a replaced certificate is used without a restart", async () => {
    const before = await handshake(running.ports.profile, files(tlsDir, "gateway"));
    assert.ok("serial" in before);
    pkiTool("issue", "--pki", pki, "--out", tlsDir, "--name", "profile", "--dns", "localhost", "--ip", "127.0.0.1", "--days", "2");
    pkiTool("issue", "--pki", pki, "--out", tlsDir, "--name", "gateway", "--dns", "localhost", "--ip", "127.0.0.1", "--days", "2");
    const deadline = Date.now() + 15_000;
    for (;;) {
      const now = await handshake(running.ports.profile, files(tlsDir, "gateway"));
      if ("serial" in now && now.serial !== before.serial) break;
      assert.ok(Date.now() < deadline, "the service still presents the old certificate");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    // The gateway's own new client certificate is in use too, and traffic still flows.
    assert.equal((await call("/profile", cookie)).status, 200);
  });
});
