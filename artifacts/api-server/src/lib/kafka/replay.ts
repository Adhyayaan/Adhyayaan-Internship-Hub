import { randomUUID } from "node:crypto";
import type { KafkaJS } from "@confluentinc/kafka-javascript";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, eventOutbox, eventParkedKeys, eventProcessed } from "@workspace/db";
import { dlqTopic, retryTopic, type ConsumerGroup } from "../../services/messaging";
import { createKafka, header, kafkaSettings, type KafkaSettings } from "./client";

/**
 * Operator tooling for dead letters (tools/kafka-events.mts). Runs with the Kafka admin user: it reads
 * a group's dead-letter topic with a throwaway consumer group and writes to its retry topic.
 */
export type DeadLetter = {
  partition: number; offset: string; key: string; eventId: string; type: string; error: string; attempts: number;
  deadLetteredAt: string; processed: boolean; value: Buffer; headers: Record<string, string>;
};

const adminSettings = (env: NodeJS.ProcessEnv = process.env): KafkaSettings => kafkaSettings(env);

/** Every message in the group's dead-letter topic, oldest first per partition, with whether it has since been applied. */
export async function readDeadLetters(group: ConsumerGroup, settings: KafkaSettings = adminSettings()): Promise<DeadLetter[]> {
  const kafka = createKafka(settings, "adhyayaan-ops");
  const admin = kafka.admin();
  await admin.connect();
  const readerGroup = `ops.${group}.dlq-reader.${randomUUID()}`;
  try {
    const offsets = await admin.fetchTopicOffsets(dlqTopic(group));
    const remaining = new Map(offsets.filter((item) => BigInt(item.high) > BigInt(item.low)).map((item) => [item.partition, BigInt(item.high)]));
    const letters: DeadLetter[] = [];
    if (remaining.size) {
      const consumer = kafka.consumer({ kafkaJS: { groupId: readerGroup, fromBeginning: true, autoCommit: false } });
      await consumer.connect();
      await consumer.subscribe({ topics: [dlqTopic(group)] });
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Timed out reading the dead-letter topic")), 60_000);
        void consumer.run({
          eachMessage: async ({ partition, message }) => {
            const headers: Record<string, string> = {};
            for (const name of Object.keys(message.headers ?? {})) headers[name] = header(message.headers, name);
            if (message.value) {
              letters.push({
                partition, offset: message.offset, key: message.key?.toString() ?? "", eventId: headers.event_id ?? "", type: headers.type ?? "",
                error: headers.error ?? "", attempts: Number(headers.attempts) || 0, deadLetteredAt: headers.dead_lettered_at ?? "",
                processed: false, value: message.value, headers,
              });
            }
            const high = remaining.get(partition);
            if (high !== undefined && BigInt(message.offset) + 1n >= high) remaining.delete(partition);
            if (!remaining.size) { clearTimeout(timeout); resolve(); }
          },
        }).catch(reject);
      });
      await consumer.disconnect();
      await admin.deleteGroups([readerGroup]).catch(() => {});
    }
    const ids = [...new Set(letters.map((letter) => letter.eventId).filter(Boolean))];
    const done = ids.length
      ? new Set((await db.select({ eventId: eventProcessed.eventId }).from(eventProcessed)
        .where(and(eq(eventProcessed.consumer, group), inArray(eventProcessed.eventId, ids)))).map((row) => row.eventId))
      : new Set<string>();
    for (const letter of letters) letter.processed = done.has(letter.eventId);
    return letters;
  } finally {
    await admin.disconnect();
  }
}

/**
 * Sends dead letters back through the retry topic, in their original order, once each. Fix the cause
 * first. Their keys are parked as retrying, so newer events for those keys wait behind them.
 */
export async function replayDeadLetters(group: ConsumerGroup, filter: { key?: string; eventId?: string } = {},
  settings: KafkaSettings = adminSettings()): Promise<number> {
  const seen = new Set<string>();
  const letters = (await readDeadLetters(group, settings))
    .filter((letter) => !letter.processed && (!filter.key || letter.key === filter.key) && (!filter.eventId || letter.eventId === filter.eventId))
    .filter((letter) => !seen.has(letter.eventId) && seen.add(letter.eventId));
  if (!letters.length) return 0;
  const counts = new Map<string, number>();
  for (const letter of letters) if (letter.key) counts.set(letter.key, (counts.get(letter.key) ?? 0) + 1);
  // Counted first: the retry consumer may finish a replayed event before the next one is sent.
  await db.transaction(async (tx) => {
    for (const [key, count] of counts) {
      await tx.insert(eventParkedKeys).values({ consumer: group, partitionKey: key, state: "retrying", pending: count })
        .onConflictDoUpdate({
          target: [eventParkedKeys.consumer, eventParkedKeys.partitionKey],
          set: { state: "retrying", pending: sql`${eventParkedKeys.pending} + ${count}`, updatedAt: new Date() },
        });
    }
  });
  const kafka = createKafka(settings, "adhyayaan-ops");
  const producer: KafkaJS.Producer = kafka.producer({ kafkaJS: { idempotent: true, acks: -1, allowAutoTopicCreation: false } });
  await producer.connect();
  try {
    const keep = ["event_id", "type", "schema_version", "producer", "traceparent", "original_topic", "original_partition", "original_offset"];
    await producer.send({
      topic: retryTopic(group),
      messages: letters.map((letter) => ({
        key: letter.key || null,
        value: letter.value,
        headers: {
          ...Object.fromEntries(keep.map((name) => [name, letter.headers[name] ?? ""]).filter(([, value]) => value)),
          attempt: "1", not_before: String(Date.now()), follows: "1", replayed_at: new Date().toISOString(),
        },
      })),
    });
  } finally {
    await producer.disconnect();
  }
  return letters.length;
}

/** Lets a dead key's newer events through again without replaying its dead letters (they stay in the topic). */
export async function releaseKey(group: ConsumerGroup, key: string): Promise<boolean> {
  const rows = await db.delete(eventParkedKeys)
    .where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, key), eq(eventParkedKeys.state, "dead"))).returning();
  return rows.length > 0;
}

/** Backlog per producer and parked keys per group, for monitoring and before a cutover. */
export async function messagingStatus() {
  const backlog = await db.select({ producer: eventOutbox.producer, unpublished: sql<number>`count(*)::int`, oldest: sql<string | null>`min(${eventOutbox.occurredAt})` })
    .from(eventOutbox).where(sql`${eventOutbox.publishedAt} is null`).groupBy(eventOutbox.producer);
  const parked = await db.select({ consumer: eventParkedKeys.consumer, state: eventParkedKeys.state, keys: sql<number>`count(*)::int`, pending: sql<number>`coalesce(sum(${eventParkedKeys.pending}), 0)::int` })
    .from(eventParkedKeys).groupBy(eventParkedKeys.consumer, eventParkedKeys.state);
  return { backlog, parked };
}
