import { and, asc, eq, inArray, isNull, lt, isNotNull } from "drizzle-orm";
import { db, eventOutbox } from "@workspace/db";
import { eventTopic } from "../../services/messaging";
import type { ServiceName } from "../../services/registry";
import { encodeEnvelope } from "../events";
import { logger } from "../logger";
import { sharedProducer } from "./client";

const BATCH = 500;
const IDLE_MS = 250;
const MAX_BACKOFF_MS = 30_000;
const RETAIN_PUBLISHED_MS = 7 * 24 * 60 * 60_000;

export type RelayStatus = { producer: ServiceName; published: number; failing: boolean; lastError: string | null };
const statuses = new Map<ServiceName, RelayStatus>();
export const relayStatuses = () => [...statuses.values()];

/** Publishes one batch of the producer's unpublished events, oldest first. Returns how many it published. */
export async function publishBatch(producer: ServiceName, limit = BATCH): Promise<number> {
  const rows = await db.select().from(eventOutbox)
    .where(and(eq(eventOutbox.producer, producer), isNull(eventOutbox.publishedAt)))
    .orderBy(asc(eventOutbox.id)).limit(limit);
  if (!rows.length) return 0;
  const kafka = await sharedProducer();
  await kafka.send({
    topic: eventTopic(producer),
    messages: rows.map((row) => ({
      key: row.partitionKey || null,
      value: Buffer.from(encodeEnvelope(row)),
      headers: {
        event_id: row.eventId, type: row.type, schema_version: String(row.schemaVersion), producer: row.producer,
        ...(row.traceparent && { traceparent: row.traceparent }),
      },
    })),
  });
  // Marked after Kafka acknowledged the batch: a crash in between republishes, and consumers drop the repeat by event_id.
  await db.update(eventOutbox).set({ publishedAt: new Date() }).where(inArray(eventOutbox.id, rows.map((row) => row.id)));
  return rows.length;
}

/** Deletes published events older than Kafka's retention; unpublished ones stay however old they are. */
export async function prunePublished(producer: ServiceName, now = Date.now()): Promise<void> {
  await db.delete(eventOutbox).where(and(
    eq(eventOutbox.producer, producer), isNotNull(eventOutbox.publishedAt), lt(eventOutbox.publishedAt, new Date(now - RETAIN_PUBLISHED_MS)),
  ));
}

/**
 * The outbox relay for one producer. Run it under a scheduler lease so one process relays each producer
 * and the order is kept. While Kafka is down it backs off and the service carries on: events wait in the
 * outbox, committed with the changes that made them, and go out in order once Kafka is back.
 */
export function startOutboxRelay(producer: ServiceName): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let backoff = 1_000;
  const status: RelayStatus = { producer, published: 0, failing: false, lastError: null };
  statuses.set(producer, status);
  const pass = async () => {
    timer = null;
    if (stopped) return;
    let delay = IDLE_MS;
    try {
      const published = await publishBatch(producer);
      status.published += published;
      if (status.failing) logger.info({ producer }, "Outbox relay recovered");
      status.failing = false;
      status.lastError = null;
      backoff = 1_000;
      if (published === BATCH) delay = 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!status.failing) logger.warn({ producer, err: message }, "Outbox relay cannot publish; events wait in the outbox");
      status.failing = true;
      status.lastError = message;
      delay = backoff;
      backoff = Math.min(MAX_BACKOFF_MS, backoff * 2);
    }
    if (!stopped) timer = setTimeout(() => void pass(), delay);
  };
  const prune = setInterval(() => void prunePublished(producer).catch(() => {}), 60 * 60_000);
  prune.unref();
  void pass();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    clearInterval(prune);
    statuses.delete(producer);
  };
}
