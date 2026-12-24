import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Phase 6, Kafka across hosts: a broker started from the production template with its client listener on
// SASL_SSL and a certificate from deploy/pki/internal-ca.sh, and the services' own Kafka client (KAFKA_TLS=on,
// KAFKA_TLS_CA). The broker runs in its own throwaway container; the local development broker is not touched.
const repo = join(import.meta.dirname, "../../..");
const root = mkdtempSync(join(tmpdir(), "adhyayaan-kafka-tls-"));
const tls = join(root, "tls"), other = join(root, "other");
const pki = (...args: string[]) => execFileSync("bash", [join(repo, "deploy/pki/internal-ca.sh"), ...args], { stdio: ["ignore", "ignore", "inherit"] });
pki("init", "--pki", join(root, "ca"));
pki("issue", "--pki", join(root, "ca"), "--out", tls, "--name", "kafka", "--dns", "localhost", "--ip", "127.0.0.1", "--bundle");
pki("init", "--pki", join(root, "other-ca"));
pki("issue", "--pki", join(root, "other-ca"), "--out", other, "--name", "kafka", "--ip", "127.0.0.1");
// The container's user is not this one; production installs the bundle owned by the kafka user instead.
chmodSync(join(tls, "kafka.pem"), 0o444);

const port = await new Promise<number>((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => { const { port } = server.address() as AddressInfo; server.close(() => resolve(port)); });
});
const local = readFileSync(join(repo, "deploy/local/kafka.env"), "utf8");
writeFileSync(join(tls, "kafka.env"), local
  .replace(/^KAFKA_CLIENT_PROTOCOL=.*$/m, "KAFKA_CLIENT_PROTOCOL=SASL_SSL")
  .replace(/^KAFKA_CLIENT_ADVERTISED=.*$/m, `KAFKA_CLIENT_ADVERTISED=localhost:${port}`)
  .replace(/^KAFKA_TLS_KEYSTORE=.*$/m, "KAFKA_TLS_KEYSTORE=/tls/kafka.pem")
  .replace(/^KAFKA_TLS_TRUSTSTORE=.*$/m, "KAFKA_TLS_TRUSTSTORE=/tls/ca.crt")
  .replace(/^KAFKA_LOG_DIRS=.*$/m, "KAFKA_LOG_DIRS=/tmp/kafka-data"));
const container = `adhyayaan-kafka-tls-${randomBytes(4).toString("hex")}`;
const image = readFileSync(join(repo, "deploy/local/compose.yaml"), "utf8").match(/image: (apache\/kafka:[^\s]+)/)![1]!;
execFileSync("docker", ["run", "-d", "--rm", "--name", container, "-p", `127.0.0.1:${port}:9092`,
  "-v", `${join(repo, "deploy")}:/deploy:ro`, "-v", `${tls}:/tls:ro`, "--entrypoint", "bash", image, "-c",
  "/deploy/kafka/render.sh /tls/kafka.env > /tmp/server.properties && set -a && source /tls/kafka.env && set +a"
  + " && /deploy/kafka/format.sh /opt/kafka/bin /tmp/server.properties adhyayaan-tls-test-cluster0 standalone"
  + " && exec /opt/kafka/bin/kafka-server-start.sh /tmp/server.properties"], { stdio: "ignore" });

const { createKafka } = await import("../src/lib/kafka/client");
const settings = (overrides: Record<string, unknown>) => ({
  brokers: [`localhost:${port}`], username: "admin", password: "local-admin-password", tls: true, ca: join(tls, "ca.crt"), ...overrides,
}) as Parameters<typeof createKafka>[0];
const within = <T>(promise: Promise<T>, ms: number) => Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), ms))]);

test("Kafka over TLS with the internal CA: the services' client connects, others are refused", { timeout: 180_000 }, async (t) => {
  t.after(() => {
    try { execFileSync("docker", ["rm", "-f", container], { stdio: "ignore" }); } finally { rmSync(root, { recursive: true, force: true }); }
  });

  await t.test("a client trusting the internal CA produces and consumes over SASL_SSL", async () => {
    const deadline = Date.now() + 120_000;
    let admin;
    for (;;) {
      // A fresh client each try: one whose connect timed out refuses every later connect ("already been called").
      admin = createKafka(settings({}), "tls-test").admin();
      try { await within(admin.connect(), 10_000); await within(admin.listTopics(), 10_000); break; } catch (error) {
        if (Date.now() > deadline) throw error;
        await admin.disconnect().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
    await admin.createTopics({ topics: [{ topic: "tls-check", numPartitions: 1, replicationFactor: 1 }] });
    await admin.disconnect();
    const kafka = createKafka(settings({}), "tls-test");
    const producer = kafka.producer();
    await producer.connect();
    await producer.send({ topic: "tls-check", messages: [{ key: "k", value: "over tls" }] });
    await producer.disconnect();
    const consumer = kafka.consumer({ kafkaJS: { groupId: "tls-check", fromBeginning: true } });
    await consumer.connect();
    await consumer.subscribe({ topic: "tls-check" });
    const value = await within(new Promise<string>((resolve) => {
      void consumer.run({ eachMessage: async ({ message }) => resolve(String(message.value)) });
    }), 60_000);
    await consumer.disconnect();
    assert.equal(value, "over tls");
  });

  await t.test("a client trusting another CA, or not using TLS, does not get through", async () => {
    for (const [label, overrides] of [["another CA", { ca: join(other, "ca.crt") }], ["no TLS", { tls: false, ca: undefined }]] as const) {
      const admin = createKafka(settings(overrides), "tls-test").admin();
      await assert.rejects(within((async () => { await admin.connect(); await admin.listTopics(); })(), 15_000), label);
      await admin.disconnect().catch(() => {});
    }
  });
});
