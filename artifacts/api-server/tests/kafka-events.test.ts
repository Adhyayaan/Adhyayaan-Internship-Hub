// Outbox -> Kafka -> consumer, against the local broker (deploy/local/compose.yaml, provisioned with
// `node deploy/kafka/provision.mjs --local`) and the local adhyayaan_test database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
// Own topics and consumer groups (KAFKA_NAMESPACE), so a running local stack never sees this run's events.
process.env.KAFKA_NAMESPACE ??= "test";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;
process.env.KAFKA_BROKERS ??= "127.0.0.1:19092";
process.env.KAFKA_USERNAME = "svc-monolith";
process.env.KAFKA_PASSWORD ??= "local-svc-monolith-password";
process.env.KAFKA_RETRY_DELAYS_MS = "300,300,300";
const adminPassword = process.env.KAFKA_ADMIN_PASSWORD ?? "local-admin-password";
const kafkaContainer = process.env.KAFKA_CONTAINER ?? "adhyayaan-local-kafka-1";

const schema = await import("@workspace/db");
const { and, eq, inArray } = await import("drizzle-orm");
const { emitEvent } = await import("../src/lib/events");
const { startOutboxRelay } = await import("../src/lib/kafka/relay");
const { startEventConsumer } = await import("../src/lib/kafka/consumer");
const { closeProducer, createKafka, kafkaSettings } = await import("../src/lib/kafka/client");
const { readDeadLetters, replayDeadLetters } = await import("../src/lib/kafka/replay");
const { handleProfileEvent } = await import("../src/lib/profile");
const { SERVICES } = await import("../src/services/registry");
const { eventTopic } = await import("../src/services/messaging");
const { db, pool, learners, eventOutbox, eventProcessed, eventParkedKeys, erasedSubjects } = schema;

const admin = kafkaSettings({ ...process.env, KAFKA_USERNAME: "admin", KAFKA_PASSWORD: adminPassword });

const testLearners = new Set<string>();
const failures = new Map<string, number>();
const seen: string[] = [];
const handler: Parameters<typeof startEventConsumer>[1] = async (event, tx) => {
  if (!event.learnerId || !testLearners.has(event.learnerId)) return handleProfileEvent(event, tx);
  const left = failures.get(event.eventId) ?? 0;
  if (left > 0) { failures.set(event.eventId, left - 1); throw new Error("injected failure"); }
  seen.push(event.eventId);
  await handleProfileEvent(event, tx);
};

async function until<T>(check: () => Promise<T | undefined | false> | T | undefined | false, timeoutMs = 60_000, label = "condition"): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function learner() {
  const id = randomUUID();
  await db.insert(learners).values({ id, name: "Kafka Test", email: `kafka-${id}@example.test`, passwordHash: "x" });
  testLearners.add(id);
  return id;
}

async function worklog(learnerId: string) {
  const key = randomUUID();
  await db.transaction((tx) => emitEvent(tx, { type: "worklog.created", learnerId, key, payload: { courseId: "kafka-test", hours: 1, date: "2026-12-01" } }));
  return `worklog.created:${key}`;
}

const parked = async (learnerId: string) =>
  (await db.select().from(eventParkedKeys).where(and(eq(eventParkedKeys.consumer, "profile"), eq(eventParkedKeys.partitionKey, learnerId))))[0];
const mine = (learnerId: string, ids: string[]) => seen.filter((id) => ids.includes(id));

const stopRelays = SERVICES.map((service) => startOutboxRelay(service));
const stopConsumer = startEventConsumer("profile", handler);

test.after(async () => {
  stopRelays.forEach((stop) => stop());
  await stopConsumer();
  await closeProducer();
  if (testLearners.size) {
    await db.delete(eventOutbox).where(inArray(eventOutbox.learnerId, [...testLearners]));
    await db.delete(erasedSubjects).where(inArray(erasedSubjects.learnerId, [...testLearners]));
    await db.delete(eventParkedKeys).where(inArray(eventParkedKeys.partitionKey, [...testLearners]));
    await db.delete(learners).where(inArray(learners.id, [...testLearners]));
  }
  await pool.end();
});

test("events reach the consumer in order, a failing one retries and later events for the key wait behind it", { timeout: 120_000 }, async () => {
  const id = await learner();
  const first = await worklog(id);
  const second = await worklog(id);
  const third = await worklog(id);
  // 4 quick attempts fail, then the first retry: the event leaves the main topic and its key is parked.
  failures.set(second, 5);
  await until(() => mine(id, [first, second, third]).length === 3, 90_000, "three events");
  assert.deepEqual(mine(id, [first, second, third]), [first, second, third]);
  assert.equal(await parked(id), undefined, "the key is released once its retries are done");
  // The relay marks a row once the broker has acknowledged it, which can be just after a consumer has seen the event.
  await until(async () => (await db.select().from(eventOutbox).where(eq(eventOutbox.learnerId, id))).every((row) => row.publishedAt), 10_000, "the relay marks published rows");
});

test("a poison event is dead-lettered with the key's later events, and replay applies them in order", { timeout: 120_000 }, async () => {
  const id = await learner();
  const poison = await worklog(id);
  failures.set(poison, Number.POSITIVE_INFINITY);
  const after = await worklog(id);
  await until(async () => { const row = await parked(id); return row?.state === "dead" && row.pending === 0; }, 90_000, "dead key");
  assert.deepEqual(mine(id, [poison, after]), []);
  const letters = (await readDeadLetters("profile", admin)).filter((letter) => letter.key === id);
  assert.deepEqual(letters.map((letter) => letter.eventId), [poison, after]);
  assert.ok(letters.every((letter) => !letter.processed));
  assert.match(letters[0]!.error, /injected failure/);

  failures.delete(poison);
  assert.equal(await replayDeadLetters("profile", { key: id }, admin), 2);
  await until(() => mine(id, [poison, after]).length === 2, 60_000, "replayed events");
  assert.deepEqual(mine(id, [poison, after]), [poison, after]);
  await until(async () => (await parked(id)) === undefined, 10_000, "released key");
  assert.equal(await replayDeadLetters("profile", { key: id }, admin), 0, "applied dead letters are not replayed again");
});

test("a republished event is applied once", { timeout: 60_000 }, async () => {
  const id = await learner();
  const eventId = await worklog(id);
  await until(() => seen.includes(eventId), 30_000, "first delivery");
  await db.update(eventOutbox).set({ publishedAt: null }).where(eq(eventOutbox.eventId, eventId));
  await until(async () => (await db.select().from(eventOutbox).where(eq(eventOutbox.eventId, eventId)))[0]?.publishedAt, 30_000, "republish");
  const marker = await worklog(id);
  await until(() => seen.includes(marker), 30_000, "a later event");
  assert.equal(seen.filter((item) => item === eventId).length, 1);
});

test("events about an erased learner are dropped, so a replay cannot restore their data", { timeout: 60_000 }, async () => {
  const id = await learner();
  await db.insert(erasedSubjects).values({ service: "profile", learnerId: id, requestId: randomUUID() });
  const eventId = await worklog(id);
  await until(async () => (await db.select().from(eventProcessed).where(and(eq(eventProcessed.consumer, "profile"), eq(eventProcessed.eventId, eventId))))[0], 30_000, "recorded");
  assert.equal(seen.includes(eventId), false);
});

test("while Kafka is down writes still commit, and their events are delivered once it is back", { timeout: 120_000 }, async (t) => {
  const id = await learner();
  execFileSync("docker", ["pause", kafkaContainer]);
  let paused = true;
  t.after(() => { if (paused) execFileSync("docker", ["unpause", kafkaContainer]); });
  const started = Date.now();
  const eventId = await worklog(id);
  assert.ok(Date.now() - started < 2_000, "the write does not wait for Kafka");
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  assert.equal(seen.includes(eventId), false);
  execFileSync("docker", ["unpause", kafkaContainer]);
  paused = false;
  await until(() => seen.includes(eventId), 90_000, "delivery after the outage");
});

test("payloads must match the contract", async () => {
  await assert.rejects(emitEvent(db, { type: "worklog.created", learnerId: null, payload: { courseId: "x", unexpected: 1 } }));
});

test("an outbox row written before a field left the contract still publishes, without that field", async () => {
  const { encodeEnvelope } = await import("../src/lib/events");
  const { fromBinary } = await import("@bufbuild/protobuf");
  const { EventEnvelopeSchema } = await import("@workspace/contracts");
  const bytes = encodeEnvelope({
    id: 1, eventId: randomUUID(), producer: "learning", type: "worklog.created", schemaVersion: 1, learnerId: null, partitionKey: "",
    payload: { courseId: "x", removedLongAgo: "y" }, traceparent: "", occurredAt: new Date(), publishedAt: null,
  } as Parameters<typeof encodeEnvelope>[0]);
  const envelope = fromBinary(EventEnvelopeSchema, bytes);
  assert.equal(envelope.payload.case, "worklogCreated");
  assert.equal((envelope.payload.value as { courseId: string }).courseId, "x");
});

test("ACLs keep each service to its own topics", { timeout: 60_000 }, async () => {
  const courses = createKafka(kafkaSettings({ ...process.env, KAFKA_USERNAME: "svc-courses", KAFKA_PASSWORD: "local-svc-courses-password" }), "acl-test");
  const producer = courses.producer({ kafkaJS: { acks: -1, allowAutoTopicCreation: false } });
  await producer.connect();
  try {
    await producer.send({ topic: eventTopic("courses"), messages: [{ key: "acl-test", value: Buffer.from("") }] });
    await assert.rejects(producer.send({ topic: eventTopic("profile"), messages: [{ key: "acl-test", value: Buffer.from("") }] }), /authori[sz]/i);
  } finally {
    await producer.disconnect();
  }
});

test("a wrong Kafka password cannot publish", { timeout: 30_000 }, async () => {
  const wrong = createKafka(kafkaSettings({ ...process.env, KAFKA_USERNAME: "svc-courses", KAFKA_PASSWORD: "wrong" }), "acl-test")
    .producer({ kafkaJS: { acks: -1, allowAutoTopicCreation: false } });
  const sleep = (ms: number) => new Promise<"blocked">((resolve) => setTimeout(() => resolve("blocked"), ms));
  // librdkafka keeps retrying authentication, so the send either fails or never completes.
  const outcome = await Promise.race([
    (async () => { await wrong.connect(); await wrong.send({ topic: eventTopic("courses"), messages: [{ value: Buffer.from("") }] }); return "sent" as const; })()
      .catch(() => "rejected" as const),
    sleep(6_000),
  ]);
  assert.notEqual(outcome, "sent");
  await Promise.race([wrong.disconnect().catch(() => {}), sleep(3_000)]);
});
