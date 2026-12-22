import { context, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import type { KafkaJS } from "@confluentinc/kafka-javascript";
import { and, eq, lt, sql } from "drizzle-orm";
import { db, erasedSubjects, eventParkedKeys, eventProcessed } from "@workspace/db";
import { lockSubject } from "../erasure/subject-lock";
import { dlqTopic, eventTopic, groupId, retryGroup, retryTopic, SUBSCRIPTIONS, type ConsumerGroup } from "../../services/messaging";
import { decodeEnvelope, type DeliveredEvent } from "../events";
import { logger } from "../logger";
import { extractTrace, tracer } from "../tracing";
import { header, kafka, sharedProducer, type Headers } from "./client";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/**
 * Applies one event inside the transaction that records it as processed, so it takes effect exactly once.
 * It may return a function to run once that transaction has committed (a realtime push, say).
 */
export type EventHandler = (event: DeliveredEvent, tx: Transaction) => Promise<void | (() => void)>;

/** Quick in-process attempts before an event leaves the main topic. */
export const QUICK_DELAYS_MS = [100, 400, 1_600];
/**
 * Waits before each attempt from the retry topic; after the last, the event is dead-lettered.
 * KAFKA_RETRY_DELAYS_MS (comma-separated) overrides them, for failure tests.
 */
export const RETRY_DELAYS_MS = process.env.KAFKA_RETRY_DELAYS_MS
  ? process.env.KAFKA_RETRY_DELAYS_MS.split(",").map(Number)
  : [30_000, 120_000, 600_000];
/** A retry consumer may wait out every delay inside one poll. */
const RETRY_POLL_INTERVAL_MS = 15 * 60_000;
const PROCESSED_RETENTION_MS = 30 * 24 * 60 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 500);

export type ProcessResult = "processed" | "duplicate" | "erased";

/**
 * Applies an event once: the event_processed row and the handler's writes commit together. An event
 * about a learner this service erased is recorded and dropped, so a replay cannot restore their data.
 */
export async function processEvent(group: ConsumerGroup, event: DeliveredEvent, handle: EventHandler): Promise<ProcessResult> {
  const span = tracer().startSpan(`${group} process ${event.type}`, {
    kind: SpanKind.CONSUMER,
    attributes: { "messaging.system": "kafka", "messaging.consumer.group.name": group, "messaging.message.id": event.eventId },
  }, extractTrace(event.traceparent ? { traceparent: event.traceparent } : {}));
  try {
    let afterCommit: (() => void) | undefined;
    const result = await context.with(trace.setSpan(context.active(), span), () => db.transaction(async (tx) => {
      const [fresh] = await tx.insert(eventProcessed).values({ consumer: group, eventId: event.eventId }).onConflictDoNothing().returning();
      if (!fresh) return "duplicate" as const;
      if (event.learnerId) {
        await lockSubject(tx, SUBSCRIPTIONS[group].owner, event.learnerId, "shared");
        const [erased] = await tx.select({ learnerId: erasedSubjects.learnerId }).from(erasedSubjects)
          .where(and(eq(erasedSubjects.service, SUBSCRIPTIONS[group].owner), eq(erasedSubjects.learnerId, event.learnerId))).limit(1);
        if (erased) return "erased" as const;
      }
      afterCommit = (await handle(event, tx)) ?? undefined;
      return "processed" as const;
    }));
    if (afterCommit) {
      try { afterCommit(); } catch (error) { logger.warn({ group, eventId: event.eventId, err: errorText(error) }, "After-commit step failed"); }
    }
    return result;
  } catch (error) {
    span.setStatus({ code: SpanStatusCode.ERROR, message: errorText(error) });
    throw error;
  } finally {
    span.end();
  }
}

async function attempt(group: ConsumerGroup, event: DeliveredEvent, handle: EventHandler, delays: number[]):
  Promise<{ ok: true; result: ProcessResult } | { ok: false; error: string }> {
  let error = "";
  for (let index = 0; index <= delays.length; index++) {
    try {
      return { ok: true, result: await processEvent(group, event, handle) };
    } catch (failure) {
      error = errorText(failure);
      if (index < delays.length) await sleep(delays[index]!);
    }
  }
  return { ok: false, error };
}

type Source = { topic: string; partition: number; offset: string; value: Buffer; key: string; headers: Headers };

function forwardHeaders(source: Source, extra: Headers): Headers {
  const keep = ["event_id", "type", "schema_version", "producer", "traceparent"];
  const base = Object.fromEntries(keep.map((name) => [name, source.headers[name] ?? ""]).filter(([, value]) => value));
  return {
    ...base,
    original_topic: source.headers.original_topic || source.topic,
    original_partition: source.headers.original_partition || String(source.partition),
    original_offset: source.headers.original_offset || source.offset,
    ...extra,
  };
}

async function produce(topic: string, source: Source, headers: Headers) {
  const producer = await sharedProducer();
  await producer.send({ topic, messages: [{ key: source.key || null, value: source.value, headers }] });
}

async function toRetry(group: ConsumerGroup, source: Source, error: string, follows: boolean) {
  await produce(retryTopic(group), source, forwardHeaders(source, {
    attempt: "1", not_before: String(Date.now() + (follows ? 0 : RETRY_DELAYS_MS[0]!)), error, follows: follows ? "1" : "0",
  }));
}

async function toDlq(group: ConsumerGroup, source: Source, error: string, attempts: number) {
  await produce(dlqTopic(group), source, forwardHeaders(source, {
    attempts: String(attempts), error, dead_lettered_at: new Date().toISOString(),
  }));
}

/**
 * A key's state. Rows lock, so a fresh event and the retry consumer finishing the key's last pending
 * event cannot both decide: either the event follows into the retry topic, or the key is clear.
 */
async function parkedState(tx: Transaction, group: ConsumerGroup, key: string) {
  const [row] = await tx.select().from(eventParkedKeys)
    .where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, key))).for("update");
  return row ?? null;
}

/** Main topic: apply in order; a failing event parks its key and moves to the retry topic. */
async function handleMain(group: ConsumerGroup, source: Source, handle: EventHandler) {
  const types: readonly string[] | undefined = (SUBSCRIPTIONS[group] as { types?: readonly string[] }).types;
  // Types the group does not handle are skipped unread, so they never park a key.
  if (types && !types.includes(source.headers.type ?? "")) return;
  const event = decodeEnvelope(source.value);
  if (source.key) {
    const routed = await db.transaction(async (tx) => {
      const parked = await parkedState(tx, group, source.key);
      if (!parked) return false;
      // Sent inside the transaction: if the send fails, nothing is counted and Kafka redelivers the event.
      if (parked.state === "dead") {
        await toDlq(group, source, "An earlier event for this key is dead-lettered", 0);
      } else {
        await toRetry(group, source, "Following an earlier event for this key", true);
        await tx.update(eventParkedKeys).set({ pending: sql`${eventParkedKeys.pending} + 1`, updatedAt: new Date() })
          .where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, source.key)));
      }
      return true;
    });
    if (routed) return;
  }
  const outcome = await attempt(group, event, handle, QUICK_DELAYS_MS);
  if (outcome.ok) return;
  logger.warn({ group, eventId: event.eventId, type: event.type, err: outcome.error }, "Event failed; moved to the retry topic");
  await db.transaction(async (tx) => {
    await toRetry(group, source, outcome.error, false);
    if (source.key) {
      await tx.insert(eventParkedKeys).values({ consumer: group, partitionKey: source.key, state: "retrying", pending: 1 })
        .onConflictDoUpdate({
          target: [eventParkedKeys.consumer, eventParkedKeys.partitionKey],
          set: { pending: sql`${eventParkedKeys.pending} + 1`, updatedAt: new Date() },
        });
    }
  });
}

/** One event of a parked key left the retry topic. The key clears when none remain and it is not dead. */
async function released(tx: Transaction, group: ConsumerGroup, key: string, dead: boolean) {
  if (!key) return;
  const [row] = await tx.update(eventParkedKeys)
    .set({ pending: sql`greatest(${eventParkedKeys.pending} - 1, 0)`, updatedAt: new Date(), ...(dead && { state: "dead" as const }) })
    .where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, key)))
    .returning();
  if (row && row.pending === 0 && row.state === "retrying") {
    await tx.delete(eventParkedKeys).where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, key)));
  }
}

/** Thrown when the consumer stops during a retry wait: the offset is not committed, so the event is redelivered. */
class Stopping extends Error {}

/** Retry topic: wait, retry in place (holding later events of the partition back), then dead-letter. */
async function handleRetry(group: ConsumerGroup, source: Source, handle: EventHandler, heartbeat: () => Promise<void>, stopping: () => boolean) {
  const event = decodeEnvelope(source.value);
  let attemptNumber = Math.max(1, Number(source.headers.attempt) || 1);
  let notBefore = Number(source.headers.not_before) || Date.now();
  let lastError = source.headers.error ?? "";
  for (;;) {
    if (source.key) {
      const [parked] = await db.select({ state: eventParkedKeys.state }).from(eventParkedKeys)
        .where(and(eq(eventParkedKeys.consumer, group), eq(eventParkedKeys.partitionKey, source.key)));
      if (parked?.state === "dead") {
        await db.transaction(async (tx) => {
          await toDlq(group, source, "An earlier event for this key is dead-lettered", attemptNumber - 1);
          await released(tx, group, source.key, true);
        });
        return;
      }
    }
    while (Date.now() < notBefore) {
      if (stopping()) throw new Stopping();
      await heartbeat();
      await sleep(Math.min(500, notBefore - Date.now()));
    }
    try {
      const result = await processEvent(group, event, handle);
      // A copy of an event already applied was never counted as pending, so it releases nothing.
      if (result !== "duplicate") await db.transaction((tx) => released(tx, group, source.key, false));
      return;
    } catch (failure) {
      lastError = errorText(failure);
    }
    if (attemptNumber >= RETRY_DELAYS_MS.length) break;
    notBefore = Date.now() + RETRY_DELAYS_MS[attemptNumber]!;
    attemptNumber++;
  }
  logger.error({ group, eventId: event.eventId, type: event.type, key: source.key, err: lastError }, "Event dead-lettered; replay with tools/kafka-events.mts");
  await db.transaction(async (tx) => {
    await toDlq(group, source, lastError, attemptNumber);
    await released(tx, group, source.key, true);
  });
}

function sourceOf(topic: string, partition: number, message: KafkaJS.KafkaMessage): Source | null {
  if (!message.value) return null;
  const headers: Headers = {};
  for (const name of Object.keys(message.headers ?? {})) headers[name] = header(message.headers, name);
  return { topic, partition, offset: message.offset, value: message.value, key: message.key?.toString() ?? "", headers };
}

/**
 * Runs a consumer group: one Kafka consumer on the producers' topics and one on the group's retry
 * topic. Offsets are committed only after the event's transaction commits, so a crash redelivers and
 * event_processed drops the repeat. A new group starts from the beginning of every topic.
 */
export function startEventConsumer(group: ConsumerGroup, handle: EventHandler): () => Promise<void> {
  const topics = SUBSCRIPTIONS[group].producers.map(eventTopic);
  let stopped = false;
  const consumers: KafkaJS.Consumer[] = [];

  const run = async (groupId: string, subscribe: string[], each: (source: Source, heartbeat: () => Promise<void>) => Promise<void>, extra: Record<string, unknown>) => {
    let delay = 1_000;
    while (!stopped) {
      const consumer = kafka().consumer({
        ...extra,
        kafkaJS: { groupId, fromBeginning: true, autoCommit: false, allowAutoTopicCreation: false },
      } as KafkaJS.ConsumerConstructorConfig);
      consumers.push(consumer);
      try {
        await consumer.connect();
        await consumer.subscribe({ topics: subscribe });
        await consumer.run({
          eachMessage: async ({ topic, partition, message, heartbeat }) => {
            const source = sourceOf(topic, partition, message);
            try {
              if (source) await each(source, heartbeat);
            } catch (error) {
              if (error instanceof Stopping) return;
              throw error;
            }
            await consumer.commitOffsets([{ topic, partition, offset: (BigInt(message.offset) + 1n).toString() }]);
          },
        });
        return;
      } catch (error) {
        logger.warn({ group: groupId, err: errorText(error) }, "Event consumer could not start; retrying");
        consumers.splice(consumers.indexOf(consumer), 1);
        await consumer.disconnect().catch(() => {});
        await sleep(delay);
        delay = Math.min(30_000, delay * 2);
      }
    }
  };

  void run(groupId(group), topics, (source) => handleMain(group, source, handle), {});
  void run(retryGroup(group), [retryTopic(group)], (source, heartbeat) => handleRetry(group, source, handle, heartbeat, () => stopped),
    { "max.poll.interval.ms": RETRY_POLL_INTERVAL_MS });
  const prune = setInterval(() => {
    void db.delete(eventProcessed)
      .where(and(eq(eventProcessed.consumer, group), lt(eventProcessed.processedAt, new Date(Date.now() - PROCESSED_RETENTION_MS))))
      .catch(() => {});
  }, 6 * 60 * 60_000);
  prune.unref();
  logger.info({ group, topics }, "Event consumer starting");

  return async () => {
    stopped = true;
    clearInterval(prune);
    await Promise.allSettled(consumers.map((consumer) => consumer.disconnect()));
  };
}
