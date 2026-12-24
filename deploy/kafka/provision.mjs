#!/usr/bin/env node
// Creates the Kafka topics, SCRAM users and ACLs the services expect (artifacts/api-server/tools/kafka-manifest.mts).
// Safe to repeat: existing topics get their settings re-applied, users their passwords, ACLs are added once.
//
// Local broker (deploy/local/compose.yaml); passwords are local-<user>-password:
//   node deploy/kafka/provision.mjs --local
//   KAFKA_NAMESPACE=test node deploy/kafka/provision.mjs --local   (the integration tests' own topics and groups)
// Production, on the Kafka host, as root:
//   node deploy/kafka/provision.mjs --bin /opt/kafka/bin --bootstrap kafka.adhyayaan.internal:9094 \
//     --command-config /etc/kafka/admin.properties --secrets-dir /etc/adhyayaan/kafka-users \
//     --replication-factor 1 --min-insync 1
//   Each user's password is read from <secrets-dir>/<user>.password, created (random, mode 0600) when missing.
//   Copy the svc-<service>.password files to each host's /etc/adhyayaan/kafka-users (KAFKA_PASSWORDS_DIR in app.env).
// After adding brokers (docs/kafka-operations.md): rerun with --replication-factor 3 --min-insync 2 to raise the
// topic settings; the partition reassignment itself is the kafka-reassign-partitions.sh step in that document, with
// the plan from --reassignment-plan 1,2,3.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const apiServer = resolve(here, "../../artifacts/api-server");

const args = process.argv.slice(2);
const flag = (name, fallback) => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : fallback; };
const local = args.includes("--local");
const dryRun = args.includes("--dry-run");
// --skip-users: the broker's users already exist (created and given passwords elsewhere); only topics and ACLs.
const skipUsers = args.includes("--skip-users");
const container = flag("container", "adhyayaan-local-kafka-1");
const bin = flag("bin", "/opt/kafka/bin");
const bootstrap = flag("bootstrap", local ? "localhost:9094" : undefined);
const commandConfig = flag("command-config", local ? "/deploy/local/kafka-admin.properties" : undefined);
const secretsDir = flag("secrets-dir", undefined);
const replication = flag("replication-factor", "1");
const minInsync = flag("min-insync", "1");
const reassignmentPlan = flag("reassignment-plan", undefined);
if (!bootstrap || !commandConfig || (!local && !secretsDir && !reassignmentPlan && !skipUsers)) {
  console.error("Usage: provision.mjs --local | --bin DIR --bootstrap HOST:PORT --command-config FILE --secrets-dir DIR [--replication-factor N --min-insync N]");
  process.exit(2);
}

async function kafkaCli(tool, toolArgs) {
  const argv = [...toolArgs, "--bootstrap-server", bootstrap, "--command-config", commandConfig];
  if (dryRun) { console.log(`${tool} ${argv.join(" ")}`); return ""; }
  const [file, fullArgs] = local ? ["docker", ["exec", container, `${bin}/${tool}`, ...argv]] : [`${bin}/${tool}`, argv];
  const { stdout } = await run(file, fullArgs, { maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

/** Runs tasks a few at a time: each CLI call starts a JVM. */
async function parallel(tasks, limit = 6) {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: limit }, async () => { for (let task = queue.shift(); task; task = queue.shift()) await task(); }));
}

function passwordFor(user) {
  if (local) return `local-${user}-password`;
  mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
  const file = join(secretsDir, `${user}.password`);
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("base64url") + "\n", { mode: 0o600, flag: "wx" });
  return readFileSync(file, "utf8").trim();
}

// --reassignment-plan 1,2,3: prints the kafka-reassign-partitions.sh plan that spreads every partition of every topic
// (the consumer offsets and transaction state included) over those brokers, one replica on each, leaders rotated.
if (reassignmentPlan) {
  const brokers = reassignmentPlan.split(",").map(Number);
  if (!brokers.length || brokers.some((id) => !Number.isInteger(id))) { console.error("--reassignment-plan takes broker ids, e.g. 1,2,3"); process.exit(2); }
  const described = await kafkaCli("kafka-topics.sh", ["--describe"]);
  const partitions = [];
  for (const [, topic, count] of described.matchAll(/^Topic:\s*(\S+)\s+TopicId:\s*\S+\s+PartitionCount:\s*(\d+)/gm)) {
    for (let partition = 0; partition < Number(count); partition++) {
      partitions.push({ topic, partition, replicas: brokers.map((_, i) => brokers[(partition + i) % brokers.length]) });
    }
  }
  console.log(JSON.stringify({ version: 1, partitions }));
  process.exit(0);
}

const { stdout: manifestJson } = await run(process.execPath, [
  "--experimental-strip-types", "--no-warnings", "--import", "./test/ts-resolve.mjs", "tools/kafka-manifest.mts",
], { cwd: apiServer });
const manifest = JSON.parse(manifestJson);

const existing = new Set((await kafkaCli("kafka-topics.sh", ["--list"])).split("\n").map((line) => line.trim()).filter(Boolean));
await parallel(manifest.topics.map((topic) => async () => {
  const config = { ...topic.config, "min.insync.replicas": minInsync, "cleanup.policy": "delete" };
  if (!existing.has(topic.name)) {
    await kafkaCli("kafka-topics.sh", [
      "--create", "--if-not-exists", "--topic", topic.name, "--partitions", String(topic.partitions), "--replication-factor", replication,
      ...Object.entries(config).flatMap(([key, value]) => ["--config", `${key}=${value}`]),
    ]);
    console.log(`topic ${topic.name}: created`);
  } else {
    await kafkaCli("kafka-configs.sh", [
      "--alter", "--entity-type", "topics", "--entity-name", topic.name,
      "--add-config", Object.entries(config).map(([key, value]) => `${key}=${value}`).join(","),
    ]);
    console.log(`topic ${topic.name}: settings applied`);
  }
}));

if (!skipUsers) await parallel(manifest.users.map((user) => async () => {
  await kafkaCli("kafka-configs.sh", [
    "--alter", "--entity-type", "users", "--entity-name", user, "--add-config", `SCRAM-SHA-512=[iterations=8192,password=${passwordFor(user)}]`,
  ]);
  console.log(`user ${user}: credentials set`);
}));

const resourceFlag = { topic: "--topic", group: "--group", cluster: "--cluster" };
await parallel(manifest.acls.map((acl) => async () => {
  await kafkaCli("kafka-acls.sh", [
    "--add", "--force", "--allow-principal", `User:${acl.user}`,
    ...acl.operations.flatMap((operation) => ["--operation", operation]),
    ...(acl.resource === "cluster" ? ["--cluster"] : [resourceFlag[acl.resource], acl.name, "--resource-pattern-type", "literal"]),
  ]);
}));
console.log(`${manifest.acls.length} ACL entries applied for ${manifest.users.length} users`);
