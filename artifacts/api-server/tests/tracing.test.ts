import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

// One request through the gateway and two services produces one trace in Grafana Tempo.
// Needs Tempo (deploy/local/compose.yaml): TEMPO_URL (query API) and OTEL_EXPORTER_OTLP_ENDPOINT (OTLP/HTTP).
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test") throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
const tempo = process.env.TEMPO_URL ?? "http://127.0.0.1:3200";
const otlp = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? "http://127.0.0.1:4318";
process.env.DATABASE_URL = databaseUrl;

execFileSync(process.execPath, ["build.mjs"], { cwd: join(import.meta.dirname, ".."), stdio: "ignore" });
const [{ startServices }, schema, { hashPassword }, { inArray }] = await Promise.all([
  import("../run-services.mjs"), import("@workspace/db"), import("../src/lib/auth"), import("drizzle-orm"),
]);
const { db, pool, learners } = schema;
await db.delete(schema.serviceRateLimits);

type TempoTrace = { batches?: { resource: { attributes: { key: string; value: { stringValue?: string } }[] }; scopeSpans: { spans: { name: string; spanId: string; parentSpanId?: string }[] }[] }[] };

test("a request is one trace across the gateway, a service and a gRPC call", { timeout: 180_000 }, async (t) => {
  const running = await startServices({
    basePort: 5500, quiet: true,
    env: { DATABASE_URL: databaseUrl, NODE_ENV: "production", STORAGE_PROVIDER: "local", JOBHUNT_SCHEDULER: "off", OTEL_EXPORTER_OTLP_ENDPOINT: otlp },
  });
  const accounts: string[] = [];
  t.after(async () => {
    await running.stop();
    if (accounts.length) await db.delete(learners).where(inArray(learners.id, accounts));
    await pool.end();
  });

  const password = "tracing test password";
  const passwordHash = await hashPassword(password);
  const make = async (role: "student" | "guide") => {
    const id = randomUUID();
    await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash, name: `${role} ${id.slice(0, 4)}` });
    accounts.push(id);
    return id;
  };
  const studentId = await make("student");
  const guideId = await make("guide");
  const login = await fetch(`${running.gateway}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
    body: JSON.stringify({ email: `${guideId}@example.test`, password }),
  });
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;

  const traceId = randomBytes(16).toString("hex");
  const response = await fetch(`${running.gateway}/api/profile/learners/${studentId}`, {
    headers: { Cookie: cookie, "Sec-Fetch-Site": "same-origin", traceparent: `00-${traceId}-${randomBytes(8).toString("hex")}-01` },
  });
  assert.equal(response.status, 403, "an unassigned guide is refused (after Profile asked Learning)");

  let trace: TempoTrace = {};
  const services = () => new Set((trace.batches ?? []).map((b) => b.resource.attributes.find((a) => a.key === "service.name")?.value.stringValue));
  for (let attempt = 0; attempt < 60; attempt++) {
    const answer = await fetch(`${tempo}/api/traces/${traceId}`);
    if (answer.ok) {
      trace = await answer.json() as TempoTrace;
      if (["adhyayaan-gateway", "adhyayaan-profile", "adhyayaan-learning"].every((name) => services().has(name))) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.deepEqual(
    ["adhyayaan-gateway", "adhyayaan-profile", "adhyayaan-learning"].filter((name) => !services().has(name)), [],
    `services in the trace: ${[...services()].join(", ")}`,
  );
  const spansOf = (service: string) => (trace.batches ?? [])
    .filter((b) => b.resource.attributes.find((a) => a.key === "service.name")?.value.stringValue === service)
    .flatMap((batch) => batch.scopeSpans.flatMap((scope) => scope.spans));
  const name = "adhyayaan.learning.v1.AssignmentService/IsAssigned";
  const client = spansOf("adhyayaan-profile").find((span) => span.name === name);
  const server = spansOf("adhyayaan-learning").find((span) => span.name === name);
  assert.ok(client && server, "both ends of the gRPC call are in the trace");
  assert.equal(server!.parentSpanId, client!.spanId, "Learning's handler span is a child of Profile's call");
});
