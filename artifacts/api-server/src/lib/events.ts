import { randomUUID } from "node:crypto";
import { create, fromBinary, fromJson, toBinary, toJson, type DescMessage, type JsonObject } from "@bufbuild/protobuf";
import { db, eventOutbox, type OutboxEvent } from "@workspace/db";
import * as events from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { currentTraceparent } from "./tracing";

type PayloadCase = NonNullable<events.EventEnvelope["payload"]["case"]>;
/**
 * producer "any": every service may emit the type, from its own outbox (it names itself when emitting).
 * freeText: the payload is a message for a person (a notification), so text is kept, not dropped.
 */
type Entry = { producer: ServiceName | "any"; payload: PayloadCase; schema: DescMessage; version: number; freeText?: boolean };
const entry = (producer: ServiceName | "any", payload: PayloadCase, schema: DescMessage, version = 1, freeText = false): Entry =>
  ({ producer, payload, schema, version, freeText });

/**
 * Every event type: the one service allowed to emit it, its envelope payload and schema version
 * (docs/service-design.md, section 4; lib/contracts/proto/adhyayaan/events/v1). A changed payload is a
 * new message and a higher version, never an edit (buf breaking guards the .proto files).
 */
export const EVENT_CATALOG = {
  "learner.registered": entry("identity", "learnerRegistered", events.LearnerRegisteredSchema),
  "learner.details_updated": entry("identity", "learnerDetailsUpdated", events.LearnerDetailsUpdatedSchema),
  "learner.changed": entry("identity", "learnerChanged", events.LearnerChangedSchema),
  "session.started": entry("identity", "sessionStarted", events.SessionStartedSchema),
  "sessions.revoked": entry("identity", "sessionsRevoked", events.SessionsRevokedSchema),
  "guide.profile_changed": entry("identity", "guideProfileChanged", events.GuideProfileChangedSchema),
  "erasure.requested": entry("identity", "erasureRequested", events.ErasureRequestedSchema),
  "erasure.completed": entry("any", "erasureCompleted", events.ErasureCompletedSchema),
  "enrollment.created": entry("learning", "enrollmentCreated", events.EnrollmentCreatedSchema),
  "enrollment.changed": entry("learning", "enrollmentChanged", events.EnrollmentChangedSchema),
  "worklog.created": entry("learning", "worklogCreated", events.WorklogCreatedSchema),
  "practice.submitted": entry("learning", "practiceSubmitted", events.PracticeSubmittedSchema),
  "assessment.submitted": entry("learning", "assessmentSubmitted", events.AssessmentSubmittedSchema),
  "study.progress_saved": entry("learning", "studyProgressSaved", events.StudyProgressSavedSchema),
  "profile.core_completed": entry("profile", "learningProfileCompleted", events.LearningProfileCompletedSchema),
  "course.published": entry("courses", "coursePublished", events.CoursePublishedSchema),
  "content.changed": entry("courses", "contentChanged", events.ContentChangedSchema),
  "reel.watched": entry("reels", "reelEngagement", events.ReelEngagementSchema),
  "reel.finished": entry("reels", "reelEngagement", events.ReelEngagementSchema),
  "reel.shared": entry("reels", "reelEngagement", events.ReelEngagementSchema),
  "reel.cta_opened": entry("reels", "reelEngagement", events.ReelEngagementSchema),
  "reel.liked": entry("reels", "reelReaction", events.ReelReactionSchema),
  "reel.saved": entry("reels", "reelReaction", events.ReelReactionSchema),
  "reel.commented": entry("reels", "reelCommented", events.ReelCommentedSchema),
  "project.submitted": entry("projects", "projectSubmitted", events.ProjectSubmittedSchema),
  "message.sent": entry("communication", "messageSent", events.MessageSentSchema),
  "ai.question_asked": entry("ai", "aiQuestionAsked", events.AiQuestionAskedSchema),
  "ai.usage_recorded": entry("any", "aiUsageRecorded", events.AiUsageRecordedSchema),
  "jobhunt.application_changed": entry("jobhunt", "jobhuntApplicationChanged", events.JobhuntApplicationChangedSchema),
  "jobhunt.job_saved": entry("jobhunt", "jobhuntJobSaved", events.JobhuntJobSavedSchema),
  "notification.requested": entry("any", "notificationRequested", events.NotificationRequestedSchema, 1, true),
  "notification.withdrawn": entry("any", "notificationWithdrawn", events.NotificationWithdrawnSchema, 1, true),
} as const satisfies Record<string, Entry>;
export type EventType = keyof typeof EVENT_CATALOG;

/** Each event type's producer ("any" for types every service may emit). */
export const EVENT_PRODUCERS = Object.fromEntries(Object.entries(EVENT_CATALOG).map(([type, item]) => [type, item.producer])) as
  { readonly [T in EventType]: (typeof EVENT_CATALOG)[T]["producer"] };

export const isEventType = (value: string): value is EventType => Object.hasOwn(EVENT_CATALOG, value);

/** The account details Profile copies. Identity sends them whenever they change. */
export function learnerDetails(user: { name: string; college: string; discipline: string; lifeStage: string; role: string }) {
  return { details: { name: user.name, college: user.college, discipline: user.discipline, lifeStage: user.lifeStage, role: user.role } };
}

/** db, or the transaction the domain change runs in. */
type Executor = Pick<typeof db, "insert">;

const MAX_TEXT = 120;
/** Events carry identifiers, counts and scores. Long text (messages, prompts, comments) is dropped here. */
export function safePayload(value: unknown): unknown {
  if (typeof value === "string") return value.length <= MAX_TEXT ? value : undefined;
  if (Array.isArray(value)) return value.map(safePayload).filter((item) => item !== undefined).slice(0, 50);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, safePayload(item)]).filter(([, item]) => item !== undefined));
  }
  return value instanceof Date ? value.toISOString() : value;
}

/**
 * Checks a payload against its Protobuf schema and returns it in canonical JSON. Unknown fields throw,
 * so a payload that drifts from the contract fails where it is written, not in a consumer.
 */
export function canonicalPayload(type: EventType, payload: Record<string, unknown>): JsonObject {
  const item: Entry = EVENT_CATALOG[type];
  const input = (item.freeText ? JSON.parse(JSON.stringify(payload)) : safePayload(payload)) as JsonObject;
  // alwaysEmitImplicit: a 0 or false is part of the event, not a missing field.
  return toJson(item.schema, fromJson(item.schema, input), { alwaysEmitImplicit: true }) as JsonObject;
}

/**
 * Records a domain event. Pass the transaction that makes the change so the event commits with it,
 * or not at all; the relay publishes it to Kafka afterwards (lib/kafka/relay.ts). A key makes the
 * event idempotent: emitting the same key twice keeps the first. Events with the same partition key
 * (by default the learner) reach every consumer in the order they were written.
 */
export async function emitEvent(executor: Executor, event: {
  type: EventType; learnerId: string | null; payload?: Record<string, unknown>; key?: string; occurredAt?: Date; partitionKey?: string;
  /** Required for types any service may emit: the emitting service. */
  producer?: ServiceName;
}): Promise<void> {
  const item: Entry = EVENT_CATALOG[event.type];
  const producer = item.producer === "any" ? event.producer : item.producer;
  if (!producer) throw new Error(`${event.type} needs the emitting service`);
  await executor.insert(eventOutbox).values({
    eventId: event.key ? `${event.type}:${event.key}` : randomUUID(),
    producer,
    type: event.type,
    schemaVersion: item.version,
    learnerId: event.learnerId,
    partitionKey: event.partitionKey ?? event.learnerId ?? event.key ?? "",
    payload: canonicalPayload(event.type, event.payload ?? {}),
    traceparent: currentTraceparent() ?? "",
    occurredAt: event.occurredAt ?? new Date(),
  }).onConflictDoNothing({ target: eventOutbox.eventId });
}

/** The Kafka message value for an outbox row. */
export function encodeEnvelope(row: OutboxEvent): Uint8Array {
  if (!isEventType(row.type)) throw new Error(`Unknown event type in the outbox: ${row.type}`);
  const item = EVENT_CATALOG[row.type];
  return toBinary(events.EventEnvelopeSchema, create(events.EventEnvelopeSchema, {
    eventId: row.eventId,
    type: row.type,
    schemaVersion: row.schemaVersion,
    producer: row.producer,
    occurredAt: row.occurredAt.toISOString(),
    learnerId: row.learnerId ?? "",
    partitionKey: row.partitionKey,
    sequence: BigInt(row.id),
    traceparent: row.traceparent,
    // The row matched the contract when it was written; a field removed since (and reserved) is dropped, as on the wire.
    // Without this, one row from before a contract change would block its producer's relay for good.
    payload: { case: item.payload, value: fromJson(item.schema, row.payload as JsonObject, { ignoreUnknownFields: true }) } as events.EventEnvelope["payload"],
  }));
}

/** A consumed event, in the shape handlers use. The payload is the canonical JSON of the payload message. */
export type DeliveredEvent = {
  eventId: string; type: string; schemaVersion: number; producer: string; learnerId: string | null; partitionKey: string;
  occurredAt: Date; payload: Record<string, unknown>; traceparent: string; sequence: bigint;
};

export function decodeEnvelope(bytes: Uint8Array): DeliveredEvent {
  const envelope = fromBinary(events.EventEnvelopeSchema, bytes);
  const item = isEventType(envelope.type) ? EVENT_CATALOG[envelope.type] : null;
  const value = envelope.payload.value;
  const payload = item && value && envelope.payload.case === item.payload
    ? toJson(item.schema, value, { alwaysEmitImplicit: true }) as Record<string, unknown>
    : {};
  return {
    eventId: envelope.eventId,
    type: envelope.type,
    schemaVersion: envelope.schemaVersion,
    producer: envelope.producer,
    learnerId: envelope.learnerId || null,
    partitionKey: envelope.partitionKey,
    occurredAt: new Date(envelope.occurredAt),
    payload,
    traceparent: envelope.traceparent,
    sequence: envelope.sequence,
  };
}
