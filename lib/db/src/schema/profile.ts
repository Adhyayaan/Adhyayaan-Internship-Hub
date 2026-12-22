import { bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/**
 * The Profile service's copy of a learner's personal details, kept in step from Identity events.
 * Identity stays the writer of these fields until the learners columns are retired.
 */
export const profileDetails = pgTable("profile_details", {
  learnerId: text("learner_id").primaryKey(),
  name: text("name").notNull().default(""),
  college: text("college").notNull().default(""),
  discipline: text("discipline").notNull().default(""),
  lifeStage: text("life_stage").notNull().default(""),
  role: text("role").notNull().default("student"),
  /** Profile's own preferences, edited by the learner. Empty until they choose. */
  language: text("language").notNull().default(""),
  studyWindow: text("study_window").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** The learner's activity timeline: one row per event Profile received. Metadata only. */
export const profileActivity = pgTable("profile_activity", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  eventId: text("event_id").notNull().unique(),
  learnerId: text("learner_id").notNull(),
  type: text("type").notNull(),
  source: text("source").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
}, (t) => [index("profile_activity_learner_time").on(t.learnerId, t.occurredAt)]);

/** Patterns derived from the timeline. Recomputed by the signals worker when new activity arrives. */
export const profileSignals = pgTable("profile_signals", {
  learnerId: text("learner_id").primaryKey(),
  signals: jsonb("signals").$type<Record<string, unknown>>().notNull().default({}),
  computedAt: timestamp("computed_at", { withTimezone: true }),
  /** Set when new activity arrives; cleared once signals are recomputed. */
  dirtySince: timestamp("dirty_since", { withTimezone: true }),
}, (t) => [index("profile_signals_dirty").on(t.dirtySince)]);

/** Personalisation is opt-in, per purpose. No row means not granted. */
export const profileConsents = pgTable("profile_consents", {
  learnerId: text("learner_id").notNull(),
  purpose: text("purpose").notNull(),
  granted: boolean("granted").notNull(),
  version: integer("version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.learnerId, t.purpose] })]);

/** Every time a guide or admin opens a learner's profile. */
export const profileAccessAudit = pgTable("profile_access_audit", {
  id: text("id").primaryKey(),
  viewerId: text("viewer_id"),
  learnerId: text("learner_id"),
  viewerRole: text("viewer_role").notNull(),
  viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("profile_access_audit_learner").on(t.learnerId, t.viewedAt)]);

export type ProfileActivity = typeof profileActivity.$inferSelect;
