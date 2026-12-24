import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import test from "node:test";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

// The whole API split into its processes, from the real build: gateway, eight services and the JobHunt worker.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;

const apiDir = join(import.meta.dirname, "..");
execFileSync(process.execPath, ["build.mjs"], { cwd: apiDir, stdio: "ignore" });

const [{ startServices }, schema, { hashPassword }, { eq, inArray }, identity, { backfillProfile }, connect, connectNode, contracts] = await Promise.all([
  import("../run-services.mjs"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"), import("../src/lib/service-identity"),
  import("../src/lib/profile-backfill"), import("@connectrpc/connect"), import("@connectrpc/connect-node"), import("@workspace/contracts"),
]);
const { signUserAssertion, signServiceAssertion, loadServiceIdentity } = identity;
const { db, pool, learners, enrollments, eventOutbox, profileActivity } = schema;
// Rate limits are shared in the database now; start each test file with fresh counters.
await db.delete(schema.serviceRateLimits);
// Every process runs on its own database role (deploy/postgres/service-roles.sql): it can reach only its own tables.
const { serviceDatabaseUrls } = await import("./support/database-roles");
const ownDatabases = serviceDatabaseUrls(databaseUrl);

test("the API runs as separate services behind one gateway", { timeout: 180_000 }, async (t) => {
  const deniedLines: string[] = [];
  const running = await startServices({
    basePort: 5400, quiet: true,
    onLog: (name: string, line: string) => { if (/permission denied|row-level security/i.test(line)) deniedLines.push(`[${name}] ${line}`); },
    env: {
      DATABASE_URL: databaseUrl, ...ownDatabases, NODE_ENV: "production", PUBLIC_APP_ORIGIN: "https://example.test",
      AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1", AI_INTEGRATIONS_OPENAI_API_KEY: "test-config",
      STORAGE_PROVIDER: "local", JOBHUNT_SCHEDULER: "off",
      // The local broker (deploy/local/compose.yaml); events travel outbox -> Kafka -> Profile.
      KAFKA_BROKERS: process.env.KAFKA_BROKERS ?? "127.0.0.1:19092",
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

  const call = (path: string, cookie?: string, init: RequestInit & { json?: unknown } = {}) => fetch(`${running.gateway}/api${path}`, {
    ...init,
    headers: { "Sec-Fetch-Site": "same-origin", ...(cookie ? { Cookie: cookie } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }), ...init.headers as Record<string, string> },
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
  });
  async function expected(response: Response, status: number) {
    assert.equal(response.status, status, response.status === status ? undefined : `${response.url}: ${await response.text()}`);
    return response;
  }
  const password = "services test password";
  const passwordHash = await hashPassword(password);
  async function account(role: "student" | "guide" | "superadmin") {
    const id = randomUUID();
    const email = `${id}@example.test`;
    await db.insert(learners).values({ id, email, role, passwordHash, name: `${role} ${id.slice(0, 4)}`, college: "Test College", discipline: "General" });
    accounts.push(id);
    const login = await expected(await call("/auth/login", undefined, { method: "POST", json: { email, password } }), 200);
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "sign-in through the gateway sets the session cookie");
    return { id, cookie };
  }

  const student = await account("student");
  const guide = await account("guide");
  const superadmin = await account("superadmin");

  await t.test("each path reaches its own service", async () => {
    await expected(await call("/auth/me", student.cookie), 200); // identity, inside the gateway
    assert.ok(((await (await expected(await call("/courses"), 200)).json()) as unknown[]).length > 0); // courses
    await expected(await call("/profile", student.cookie), 200); // profile
    await expected(await call("/reels", student.cookie), 200); // reels
    await expected(await call("/enrollments", student.cookie), 200); // learning
    await expected(await call("/projects/assignments", student.cookie), 200); // projects
    await expected(await call("/notifications", student.cookie), 200); // communication
    await expected(await call("/ai/conversations", student.cookie), 200); // ai
    await expected(await call("/jobhunt/exams", student.cookie), 200); // jobhunt
    await expected(await call("/no-such-thing", student.cookie), 404);
  });

  await t.test("the gateway's rules still apply to every service", async () => {
    await expected(await call("/profile"), 401);
    await expected(await call("/reels", guide.cookie), 403);
    await expected(await fetch(`${running.gateway}/api/enrollments`, { headers: { Cookie: student.cookie } }), 403); // not from the website
  });

  // This test process signs with the same key directory the services use.
  loadServiceIdentity({ dir: running.keysDir, current: { mode: "all" } });
  const keyFile = (signer: string) => JSON.parse(readFileSync(join(running.keysDir, `${signer}.key.json`), "utf8")) as { kid: string; privateKeyPem: string };
  /** A token signed with a real key but claiming another issuer. */
  function impostor(signer: string, claims: Record<string, unknown>, typ = "adhyayaan-user+jws") {
    const { kid, privateKeyPem } = keyFile(signer);
    const header = Buffer.from(JSON.stringify({ alg: "EdDSA", typ, kid })).toString("base64url");
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return `${header}.${payload}.${sign(null, Buffer.from(`${header}.${payload}`), privateKeyPem).toString("base64url")}`;
  }
  const now = () => Math.floor(Date.now() / 1000);

  await t.test("a service accepts only the gateway's signed assertion", async () => {
    const direct = `http://127.0.0.1:${running.ports.profile}/api/profile`;
    const as = (token: string) => fetch(direct, { headers: { "x-adhyayaan-assertion": token } });
    await expected(await fetch(direct), 401);
    // A key nobody published.
    const stranger = generateKeyPairSync("ed25519").privateKey;
    const strangerHeader = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "adhyayaan-user+jws", kid: "gateway-unknown" })).toString("base64url");
    const strangerPayload = Buffer.from(JSON.stringify({ typ: "user", iss: "gateway", aud: "profile", iat: now(), exp: now() + 60, jti: randomUUID() })).toString("base64url");
    await expected(await as(`${strangerHeader}.${strangerPayload}.${sign(null, Buffer.from(`${strangerHeader}.${strangerPayload}`), stranger).toString("base64url")}`), 401);
    // A real service key cannot speak for the gateway.
    await expected(await as(impostor("courses", { typ: "user", iss: "gateway", aud: "profile", iat: now(), exp: now() + 60, jti: randomUUID() })), 401);
    await expected(await as(signUserAssertion({ aud: "reels" })), 401); // wrong audience
    await expected(await as(signUserAssertion({ aud: "profile" }, { now: Date.now() - 120_000 })), 401); // expired
    const once = signUserAssertion({ aud: "profile", learner: { id: student.id, role: "student" } as never });
    assert.notEqual((await as(once)).status, 401, "a fresh gateway assertion is accepted");
    await expected(await as(once), 401); // replayed
    // A browser cannot smuggle an assertion through the gateway: it is replaced with the gateway's own.
    const superadminClaim = signUserAssertion({ aud: "reels", learner: { id: superadmin.id, role: "superadmin" } as never });
    await expected(await call("/superadmin/reels", undefined, { headers: { "x-adhyayaan-assertion": superadminClaim } }), 401);
    // A service never answers another service's paths, even when called directly.
    await expected(await fetch(`http://127.0.0.1:${running.ports.profile}/api/courses`, { headers: { "x-adhyayaan-assertion": signUserAssertion({ aud: "profile" }) } }), 404);
  });

  await t.test("gRPC calls need a scoped service assertion from an allowed caller", async () => {
    const { Code, ConnectError, createClient } = connect;
    const identityClient = createClient(contracts.identityV1.IdentityService, connectNode.createGrpcTransport({ baseUrl: `http://127.0.0.1:${running.grpcPorts.identity}` }));
    const scope = "adhyayaan.identity.v1.IdentityService/GetSession";
    const sessionDigest = "0".repeat(64);
    const codeOf = async (promise: Promise<unknown>) => { try { await promise; return Code[0]; } catch (error) { return Code[ConnectError.from(error).code]; } };
    const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(await codeOf(identityClient.getSession({ sessionDigest })), "Unauthenticated");
    assert.equal(await codeOf(identityClient.getSession({ sessionDigest }, bearer(signServiceAssertion({ iss: "courses", aud: "identity", scope })))), "PermissionDenied");
    const otherMethod = signServiceAssertion({ iss: "communication", aud: "identity", scope: "adhyayaan.identity.v1.IdentityService/GetRole" });
    assert.equal(await codeOf(identityClient.getSession({ sessionDigest }, bearer(otherMethod))), "Unauthenticated", "a token is good for one method only");
    const valid = signServiceAssertion({ iss: "communication", aud: "identity", scope });
    assert.deepEqual((await identityClient.getSession({ sessionDigest }, bearer(valid))).learner, undefined);
    assert.equal(await codeOf(identityClient.getSession({ sessionDigest }, bearer(valid))), "Unauthenticated", "replayed");
    const health = createClient(contracts.healthV1.Health, connectNode.createGrpcTransport({ baseUrl: `http://127.0.0.1:${running.grpcPorts.courses}` }));
    assert.equal((await health.check({})).status, contracts.healthV1.HealthCheckResponse_ServingStatus.SERVING);
  });

  await t.test("an activity reaches the learner's profile through the event outbox", async () => {
    const [course] = (await (await call("/courses")).json()) as { id: string }[];
    const enrolled = await expected(await call("/enrollments", student.cookie, { method: "POST", json: { courseId: course!.id, hours: 60 } }), 201);
    const { id: enrollmentId } = (await enrolled.json()) as { id: string };
    const today = new Date().toISOString().slice(0, 10);
    await expected(await call("/logs", student.cookie, { method: "POST", json: { enrollmentId, date: today, hours: 2, activity: "Built the first prototype", learning: "Learned how to plan small steps" } }), 201);
    const [event] = await db.select().from(eventOutbox).where(eq(eventOutbox.learnerId, student.id));
    assert.ok(event, "the change and its event committed together");

    let types: string[] = [];
    for (let attempt = 0; attempt < 160 && !types.includes("worklog.created"); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      types = (await db.select({ type: profileActivity.type }).from(profileActivity).where(eq(profileActivity.learnerId, student.id))).map((row) => row.type);
    }
    assert.ok(types.includes("enrollment.created") && types.includes("worklog.created"), `profile timeline: ${types.join(", ")}`);
    const page = (await (await expected(await call("/profile/activity", student.cookie), 200)).json()) as { items: { type: string; payload: Record<string, unknown> }[] };
    const log = page.items.find((item) => item.type === "worklog.created");
    assert.equal(log?.payload.hours, 2);
    assert.equal("activity" in (log?.payload ?? {}), false, "free text never enters the timeline");

    await db.delete(enrollments).where(eq(enrollments.id, enrollmentId));
  });

  await t.test("personalisation needs consent, and guides see only their own learners", async () => {
    const signals = connect.createClient(contracts.profileV1.SignalsService, connectNode.createGrpcTransport({ baseUrl: `http://127.0.0.1:${running.grpcPorts.profile}` }));
    const ask = (learnerId: string) => signals.getSignals({ learnerId, purpose: "courses_order" }, {
      headers: { authorization: `Bearer ${signServiceAssertion({ iss: "courses", aud: "profile", scope: "adhyayaan.profile.v1.SignalsService/GetSignals" })}` },
    });
    assert.equal((await ask(student.id)).consented, false);
    await expected(await call("/profile/consents/courses_order", student.cookie, { method: "PUT", json: { granted: true } }), 200);
    assert.equal((await ask(student.id)).consented, true);

    // Accounts made before events existed get their profile from the backfill an operator runs at cutover.
    await expected(await call(`/profile/learners/${student.id}`, superadmin.cookie), 404);
    await backfillProfile();
    await expected(await call(`/profile/learners/${student.id}`, superadmin.cookie), 200);
    await expected(await call(`/profile/learners/${student.id}`, student.cookie), 403);
    await expected(await call(`/profile/learners/${student.id}`, guide.cookie), 403);
    // Assigned guides may look: Profile asks Learning, which owns the assignment.
    const [course] = (await (await call("/courses")).json()) as { id: string }[];
    const enrollmentId = randomUUID();
    await db.insert(enrollments).values({ id: enrollmentId, userId: student.id, courseId: course!.id, hours: 60, guideId: guide.id });
    const opened = (await (await expected(await call(`/profile/learners/${student.id}`, guide.cookie), 200)).json()) as { details: { name: string } };
    assert.match(opened.details.name, /^student /);
    await db.delete(enrollments).where(eq(enrollments.id, enrollmentId));
  });

  await t.test("chat WebSockets go through the gateway to Communication", async () => {
    const upgrade = (cookie?: string) => new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${running.gateway}/ws`, {
        headers: {
          Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
          ...(cookie ? { Cookie: cookie } : {}),
        },
      });
      req.on("upgrade", (res, socket) => { socket.destroy(); resolve(res.statusCode ?? 0); });
      req.on("response", (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.on("error", reject);
      req.end();
    });
    assert.equal(await upgrade(), 401);
    assert.equal(await upgrade(guide.cookie), 101);
  });

  await t.test("one service going down leaves the rest of the platform working", async () => {
    await running.stopOne("jobhunt");
    await expected(await call("/jobhunt/exams", student.cookie), 502);
    await expected(await call("/auth/me", student.cookie), 200);
    await expected(await call("/profile", student.cookie), 200);
    await expected(await call("/courses"), 200);
    await running.restart("jobhunt");
    await expected(await call("/jobhunt/exams", student.cookie), 200);
  });

  await t.test("no process was refused by the database: each needs only its own tables", async () => {
    await new Promise((resolve) => setTimeout(resolve, 2_000)); // let background sweeps log
    assert.deepEqual(deniedLines, []);
  });
});
