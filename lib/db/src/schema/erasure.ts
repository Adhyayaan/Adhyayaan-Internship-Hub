import { bigint, index, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Account erasure requests (Identity). Durable and auditable: who asked, why, which services had to
 * answer, and when the account row itself was deleted. Kept after completion as the audit record; it
 * holds the learner's id only, never their details.
 */
export const identityErasureRequests = pgTable("identity_erasure_requests", {
  id: text("id").primaryKey(),
  learnerId: text("learner_id").notNull(),
  /** The operator or account that asked, as recorded by tools/account-erasure.mts. */
  requestedBy: text("requested_by").notNull(),
  reason: text("reason").notNull(),
  /** The services that must report completion, fixed when the request is made. */
  services: jsonb("services").$type<string[]>().notNull(),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  /** Every service reported and the account row was deleted. */
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [index("identity_erasure_requests_learner").on(t.learnerId), index("identity_erasure_requests_open").on(t.requestedAt)]);

/** One row per service that has erased the learner, from its erasure.completed event. */
export const identityErasureCompletions = pgTable("identity_erasure_completions", {
  requestId: text("request_id").notNull(),
  service: text("service").notNull(),
  rowsDeleted: bigint("rows_deleted", { mode: "number" }).notNull().default(0),
  rowsAnonymised: bigint("rows_anonymised", { mode: "number" }).notNull().default(0),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.requestId, t.service] })]);

export type IdentityErasureRequest = typeof identityErasureRequests.$inferSelect;
