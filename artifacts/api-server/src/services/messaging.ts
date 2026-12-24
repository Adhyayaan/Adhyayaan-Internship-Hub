import type { EventType } from "../lib/events";
import { SERVICES, type ServiceName } from "./registry";

/**
 * Kafka layout (docs/service-design.md, section 4). Each producer has one topic; each consumer group has
 * its own retry and dead-letter topics. deploy/kafka/provision.mjs creates exactly these, with ACLs that
 * let a service write only its own topic and read only what it subscribes to.
 */
/**
 * KAFKA_NAMESPACE (unset in production) prefixes every topic and consumer group with "<namespace>.", so test runs
 * (namespace "test") never read, commit or retry the local stack's events on the shared local broker.
 */
export function kafkaNamespace(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.KAFKA_NAMESPACE?.trim() ?? "";
  if (value && !/^[a-z0-9][a-z0-9-]{0,31}$/.test(value)) throw new Error("KAFKA_NAMESPACE must be lowercase letters, digits and dashes");
  return value ? `${value}.` : "";
}
export const eventTopic = (producer: ServiceName) => `${kafkaNamespace()}${producer}.events.v1`;
export const retryTopic = (group: ConsumerGroup) => `${kafkaNamespace()}${group}.retry.v1`;
export const dlqTopic = (group: ConsumerGroup) => `${kafkaNamespace()}${group}.dlq.v1`;
/** The Kafka consumer group id of a group. */
export const groupId = (group: ConsumerGroup) => `${kafkaNamespace()}${group}`;
/** The retry topic's own consumer group, so retries never hold back fresh events. */
export const retryGroup = (group: ConsumerGroup) => `${groupId(group)}.retry`;

/**
 * Kafka user (SASL/SCRAM) of each process. The monolith (SERVICE=all) is one user that owns everything.
 * KAFKA_USER_FORMAT names them for a broker whose users were created otherwise, e.g. "{service}_service".
 */
export const kafkaUser = (owner: ServiceName | "monolith", env: NodeJS.ProcessEnv = process.env) =>
  (env.KAFKA_USER_FORMAT?.trim() || "svc-{service}").replaceAll("{service}", owner);

export const PARTITIONS = 6;

/** Learner activity Profile keeps on the timeline. State and command events (directories, notifications) are not activity. */
export const TIMELINE_TYPES = [
  "learner.registered", "learner.details_updated", "session.started", "enrollment.created", "worklog.created", "practice.submitted",
  "assessment.submitted", "study.progress_saved", "course.published", "reel.watched", "reel.finished", "reel.shared", "reel.cta_opened",
  "reel.liked", "reel.saved", "reel.commented", "project.submitted", "message.sent", "ai.question_asked", "jobhunt.application_changed",
  "jobhunt.job_saved",
] as const satisfies readonly EventType[];

const others = (self: ServiceName) => SERVICES.filter((service) => service !== self);

/**
 * Every consumer group: the service it runs in, the producers whose topics it reads and, optionally,
 * the event types it handles (others are skipped without being decoded).
 */
export const SUBSCRIPTIONS = {
  /** Profile's timeline: learner activity from every producer. */
  profile: { owner: "profile", producers: others("profile"), types: TIMELINE_TYPES },
  /** Communication delivers the notifications other services ask for. */
  notifications: { owner: "communication", producers: others("communication"), types: ["notification.requested", "notification.withdrawn"] },
  /** Directories (read-only projections; never used to authorize). */
  "identity-directory": { owner: "identity", producers: ["learning"], types: ["enrollment.changed"] },
  "profile-directory": { owner: "profile", producers: ["identity", "learning"], types: ["learner.changed", "enrollment.changed"] },
  /** Learning also releases a guide from the pool when Identity changes their role. */
  "learning-directory": { owner: "learning", producers: ["identity"], types: ["learner.changed"] },
  "communication-directory": { owner: "communication", producers: ["identity", "learning"], types: ["learner.changed", "enrollment.changed"] },
  "projects-directory": { owner: "projects", producers: ["identity", "learning"], types: ["learner.changed", "enrollment.changed"] },
  /** Account erasure: every service but Identity erases its rows and answers; Identity tracks the answers (lib/identity/erasure.ts). */
  "profile-erasure": { owner: "profile", producers: ["identity"], types: ["erasure.requested"] },
  "courses-erasure": { owner: "courses", producers: ["identity"], types: ["erasure.requested"] },
  "reels-erasure": { owner: "reels", producers: ["identity"], types: ["erasure.requested"] },
  "learning-erasure": { owner: "learning", producers: ["identity"], types: ["erasure.requested"] },
  "projects-erasure": { owner: "projects", producers: ["identity"], types: ["erasure.requested"] },
  "communication-erasure": { owner: "communication", producers: ["identity"], types: ["erasure.requested"] },
  "ai-erasure": { owner: "ai", producers: ["identity"], types: ["erasure.requested"] },
  "jobhunt-erasure": { owner: "jobhunt", producers: ["identity"], types: ["erasure.requested"] },
  "identity-erasure": { owner: "identity", producers: others("identity"), types: ["erasure.completed"] },
  /** AI keeps the token usage of every text AI call, from the services that make them (lib/ai-usage.ts). */
  "ai-usage": { owner: "ai", producers: ["ai", "learning", "projects", "jobhunt", "courses"], types: ["ai.usage_recorded"] },
  /** Identity opens the assessment gate from the results Learning and Profile record. */
  "identity-assessments": { owner: "identity", producers: ["learning", "profile"], types: ["assessment.submitted", "profile.core_completed"] },
} as const satisfies Record<string, { owner: ServiceName; producers: readonly ServiceName[]; types?: readonly EventType[] }>;
export type ConsumerGroup = keyof typeof SUBSCRIPTIONS;

export const CONSUMER_GROUPS = Object.keys(SUBSCRIPTIONS) as ConsumerGroup[];
