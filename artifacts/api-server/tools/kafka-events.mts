/**
 * Operator tool for event delivery (src/lib/kafka/replay.ts). Uses DATABASE_URL (the consumer's own
 * database) and the Kafka admin user: KAFKA_BROKERS, KAFKA_USERNAME=admin, KAFKA_PASSWORD_FILE.
 *
 *   tsx tools/kafka-events.mts status                                  # outbox backlog, parked keys
 *   tsx tools/kafka-events.mts dlq list    --group profile             # dead letters and whether applied since
 *   tsx tools/kafka-events.mts dlq replay  --group profile [--key K] [--event ID]
 *   tsx tools/kafka-events.mts release     --group profile --key K     # unblock a dead key without replaying
 *
 * Replay after fixing the cause. Replayed events go through the retry topic in their original order and
 * are applied once (event_processed); events about erased learners are dropped (erased_subjects).
 */
import { pool } from "@workspace/db";
import { CONSUMER_GROUPS, type ConsumerGroup } from "../src/services/messaging";
import { messagingStatus, readDeadLetters, releaseKey, replayDeadLetters } from "../src/lib/kafka/replay";

const args = process.argv.slice(2);
const flag = (name: string) => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : undefined; };
const group = flag("group");
const needGroup = (): ConsumerGroup => {
  if (!group || !(CONSUMER_GROUPS as string[]).includes(group)) throw new Error(`--group must be one of: ${CONSUMER_GROUPS.join(", ")}`);
  return group as ConsumerGroup;
};

try {
  const [command, sub] = args;
  if (command === "status") {
    console.log(JSON.stringify(await messagingStatus(), null, 2));
  } else if (command === "dlq" && sub === "list") {
    for (const letter of await readDeadLetters(needGroup())) {
      console.log(JSON.stringify({ ...letter, value: undefined, headers: undefined }));
    }
  } else if (command === "dlq" && sub === "replay") {
    console.log(`${await replayDeadLetters(needGroup(), { key: flag("key"), eventId: flag("event") })} event(s) sent to the retry topic`);
  } else if (command === "release") {
    const key = flag("key");
    if (!key) throw new Error("--key is required");
    console.log(await releaseKey(needGroup(), key) ? `Released ${key}` : `${key} is not dead-lettered`);
  } else {
    console.error("Usage: kafka-events.mts status | dlq list|replay --group G [--key K] [--event ID] | release --group G --key K");
    process.exitCode = 2;
  }
} finally {
  await pool.end();
}
