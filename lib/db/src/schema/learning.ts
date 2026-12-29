import { pgTable, text, timestamp, integer, doublePrecision, jsonb, uniqueIndex, index, date, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const learners = pgTable("learners", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  college: text("college").notNull().default(""),
  discipline: text("discipline").notNull().default(""),
  /** Where the learner is in life (studying, job hunting, working…); values are the API's LifeStage enum. Empty until they say. */
  lifeStage: text("life_stage").notNull().default(""),
  assessmentRequired: boolean("assessment_required").notNull().default(false),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  assessmentCompletedAt: timestamp("assessment_completed_at", { withTimezone: true }),
  role: text("role", { enum: ["student", "admin", "guide", "superadmin"] }).notNull().default("student"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Bumped on every change, under the row lock; learner.changed carries it so projections apply only newer state. */
  version: integer("version").notNull().default(0),
  /** Set when the account's erasure is requested: details are blanked, sign-in is impossible, and the row is deleted once every service has erased. */
  erasedAt: timestamp("erased_at", { withTimezone: true }),
});
export const learnerSessions = pgTable("learner_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** The student chose "take the assessment later" in this sign-in; a new sign-in asks again. */
  assessmentSkippedAt: timestamp("assessment_skipped_at", { withTimezone: true }),
}, (t) => [index("learner_sessions_user").on(t.userId)]);
/**
 * A social sign-in account (currently Google) linked to an Adhyayaan account. Tokens are stored
 * encrypted by the API (see api-server lib/google-oauth.ts); never store them in plain text.
 */
export const oauthAccounts = pgTable("oauth_accounts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  provider: text("provider", { enum: ["google"] }).notNull(),
  providerUserId: text("provider_user_id").notNull(),
  email: text("email").notNull(),
  scopes: text("scopes").notNull().default(""),
  accessTokenEncrypted: text("access_token_encrypted"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenEncrypted: text("refresh_token_encrypted"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("oauth_account_provider_user").on(t.provider, t.providerUserId),
  uniqueIndex("oauth_account_user_provider").on(t.userId, t.provider),
]);
export const enrollments = pgTable("learning_enrollments", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  courseId: text("course_id").notNull(),
  hours: integer("hours").notNull(),
  completedModules: jsonb("completed_modules").$type<string[]>().notNull().default([]),
  projectUrl: text("project_url").notNull().default(""),
  reflection: text("reflection").notNull().default(""),
  status: text("status").notNull().default("in_progress"),
  guideId: text("guide_id"),
  mentorshipGuideAssignedAt: timestamp("mentorship_guide_assigned_at", { withTimezone: true }),
  mentorshipKeyEpoch: text("mentorship_key_epoch").notNull().default("initial"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Bumped on every change, under the row lock; enrollment.changed carries it (see learners.version). */
  version: integer("version").notNull().default(0),
}, (t) => [
  uniqueIndex("learning_enrollment_user_course").on(t.userId, t.courseId),
  index("learning_enrollment_guide").on(t.guideId),
  // Pacing compares a learner with peers on the same course and plan who started the same day.
  index("learning_enrollment_cohort").on(t.courseId, t.hours, t.createdAt),
]);
export const workLogs = pgTable("learning_work_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  enrollmentId: text("enrollment_id").notNull().references(() => enrollments.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  hours: doublePrecision("hours").notNull(),
  activity: text("activity").notNull(),
  learning: text("learning").notNull(),
}, (t) => [
  // A student's logbook, newest first (date, then id); a guide's view and enrolment deletes go by enrolment.
  index("learning_work_logs_user_date").on(t.userId, t.date, t.id),
  index("learning_work_logs_enrollment_date").on(t.enrollmentId, t.date),
]);
/**
 * A guide's short note on a learner's logbook entry. Deleted with the entry. If the guide's account is
 * removed the note stays, without an author.
 */
export const workLogNotes = pgTable("learning_work_log_notes", {
  id: text("id").primaryKey(),
  logId: text("log_id").notNull().references(() => workLogs.id, { onDelete: "cascade" }),
  authorId: text("author_id"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("learning_work_log_notes_log_created").on(t.logId, t.createdAt)]);
/** A chat with the AI mentor: up to five questions and their answers. */
export const aiConversations = pgTable("learning_ai_conversations", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  title: text("title").notNull(),
  /** Where it started: studio, coach, adhya or live. */
  source: text("source").notNull().default("studio"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("learning_ai_conversation_user_updated").on(t.userId, t.updatedAt)]);

export const aiMessages = pgTable("learning_ai_messages", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  tool: text("tool").notNull(),
  courseId: text("course_id").notNull().default(""),
  /** Null for messages saved before conversations existed. */
  conversationId: text("conversation_id").references(() => aiConversations.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("learning_ai_message_conversation").on(t.conversationId, t.createdAt)]);

/**
 * Tokens each text AI call used, for the Superadmin usage report. AI keeps it from the ai.usage_recorded
 * events every calling service emits (one row per event). No prompt or answer text is stored.
 */
export const aiUsage = pgTable("ai_usage", {
  eventId: text("event_id").primaryKey(),
  /** Null for calls no person asked for (scheduled notice reading) and for erased accounts. */
  userId: text("user_id"),
  area: text("area").notNull(),
  /** The service that made the call. */
  service: text("service").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
}, (t) => [index("ai_usage_occurred").on(t.occurredAt), index("ai_usage_user_occurred").on(t.userId, t.occurredAt)]);
export const insertLearnerSchema = createInsertSchema(learners);
export const insertEnrollmentSchema = createInsertSchema(enrollments);
export const insertWorkLogSchema = createInsertSchema(workLogs);
export type Learner = typeof learners.$inferSelect;
export type LearningEnrollment = typeof enrollments.$inferSelect;
/**
 * One-time password reset links. Only the SHA-256 of the token is stored; the token itself is
 * sent by email and is valid for 30 minutes.
 */
/** The one email code pending for a signup address. Only the code's hash is kept. */
export const signupCodes = pgTable("signup_codes", {
  email: text("email").primaryKey(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** Wrong guesses against the current code. */
  attempts: integer("attempts").notNull().default(0),
  /** Codes sent to this address since windowStartedAt. */
  sendCount: integer("send_count").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull(),
  requestedIp: text("requested_ip"),
});
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  requestedIp: text("requested_ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("password_reset_tokens_user").on(t.userId, t.createdAt)]);
