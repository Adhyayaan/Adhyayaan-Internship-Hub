import { sql } from "drizzle-orm";
import { bigserial, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Domain events, written in the same transaction as the change they describe (the transactional
 * outbox). Each service's relay publishes its own rows to Kafka in id order and then stamps
 * published_at; nothing else reads them. Payloads are the event's Protobuf message in JSON form,
 * and hold identifiers, counts and scores: never message, prompt or comment text.
 */
export const eventOutbox = pgTable("event_outbox", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  /** Unique per event; a business key when one exists, so a repeated write emits once. */
  eventId: text("event_id").notNull().unique(),
  producer: text("producer").notNull(),
  type: text("type").notNull(),
  schemaVersion: integer("schema_version").notNull().default(1),
  learnerId: text("learner_id"),
  /** Kafka message key: events with the same key are delivered in order. */
  partitionKey: text("partition_key").notNull().default(""),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  /** W3C traceparent of the request that made the change. */
  traceparent: text("traceparent").notNull().default(""),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  /** Set once Kafka acknowledged the event. Unpublished rows wait here through a Kafka outage. */
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, (t) => [
  index("event_outbox_occurred").on(t.occurredAt),
  index("event_outbox_unpublished").on(t.producer, t.id).where(sql`${t.publishedAt} is null`),
]);

/**
 * Events a consumer has applied, recorded in the same transaction as their effect: a redelivered
 * event (relay retry, rebalance, replay) is recognised and skipped.
 */
export const eventProcessed = pgTable("event_processed", {
  consumer: text("consumer").notNull(),
  eventId: text("event_id").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.consumer, t.eventId] }), index("event_processed_at").on(t.processedAt)]);

/**
 * Keys with an event waiting in a consumer's retry or dead-letter topic. Later events for the same
 * key follow it there instead of overtaking it, so per-key order holds.
 */
export const eventParkedKeys = pgTable("event_parked_keys", {
  consumer: text("consumer").notNull(),
  partitionKey: text("partition_key").notNull(),
  /** retrying: events for the key go to the retry topic; dead: they go to the dead-letter topic. */
  state: text("state", { enum: ["retrying", "dead"] }).notNull(),
  /** Events for this key currently in the retry topic. */
  pending: integer("pending").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.consumer, t.partitionKey] })]);

/**
 * Learners this service has erased. Kept after erasure so a replayed or late event about them is
 * dropped instead of recreating their data.
 */
export const erasedSubjects = pgTable("erased_subjects", {
  /** The service that erased them; every consumer group of that service drops their events. */
  service: text("service").notNull(),
  learnerId: text("learner_id").notNull(),
  requestId: text("request_id").notNull(),
  erasedAt: timestamp("erased_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.service, t.learnerId] })]);

/**
 * Stored files (App Storage objects or local files) whose metadata rows were deleted, waiting to be
 * removed from storage. Written in the transaction that deletes the rows, so a crash cannot leave a
 * file behind; a sweep deletes the objects and stamps deleted_at.
 */
export const storageDeletions = pgTable("storage_deletions", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  /** The service whose rows referenced the file; its sweep deletes it. */
  service: text("service").notNull(),
  /** Which store the path belongs to (lib/storage-deletions.ts). */
  store: text("store", { enum: ["mentorship", "portfolio", "projects"] }).notNull(),
  objectPath: text("object_path").notNull(),
  reason: text("reason").notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [index("storage_deletions_pending").on(t.service, t.id).where(sql`${t.deletedAt} is null`)]);

/** Request counts shared by every process, so a limit holds however many processes serve the route. */
export const serviceRateLimits = pgTable("service_rate_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
}, (t) => [index("service_rate_limits_reset").on(t.resetAt)]);

/** Emails accepted per UTC day, shared by every process that sends mail. */
export const mailQuotaDays = pgTable("mail_quota_days", {
  day: text("day").primaryKey(),
  sent: integer("sent").notNull().default(0),
});

/** One AI request at a time per learner, across every service that calls the AI provider. */
export const aiActiveRequests = pgTable("ai_active_requests", {
  userId: text("user_id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type OutboxEvent = typeof eventOutbox.$inferSelect;
