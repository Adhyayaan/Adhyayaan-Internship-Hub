import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { learners } from "./learning";

export type ProfileResponseRow = { itemId: string; value: number | null; ms: number };

/** One sitting of the learning profile test. Answers are saved as the student goes, so they can resume. */
export const learningProfileAttempts = pgTable("learning_profile_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  bankVersion: integer("bank_version").notNull(),
  sitting: smallint("sitting").notNull(),
  language: text("language").notNull().default("en"),
  itemOrder: jsonb("item_order").$type<string[]>().notNull(),
  responses: jsonb("responses").$type<ProfileResponseRow[]>().notNull().default([]),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  result: jsonb("result"),
  quality: jsonb("quality"),
}, (t) => [
  uniqueIndex("learning_profile_open_attempt").on(t.userId, t.sitting).where(sql`${t.completedAt} IS NULL`),
  index("learning_profile_attempt_history").on(t.userId, t.completedAt),
]);

/** The student's current profile: the latest scored results plus what AI features and guides read. */
export const learningProfiles = pgTable("learning_profiles", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  bankVersion: integer("bank_version").notNull(),
  language: text("language").notNull().default("en"),
  consentVersion: text("consent_version"),
  consentedAt: timestamp("consented_at", { withTimezone: true }),
  context: jsonb("context").notNull().default({}),
  scales: jsonb("scales").notNull().default({}),
  interests: jsonb("interests"),
  reasoning: jsonb("reasoning"),
  scenarios: jsonb("scenarios"),
  feedback: jsonb("feedback").notNull().default({}),
  aiProfile: jsonb("ai_profile"),
  guideSummary: jsonb("guide_summary"),
  quality: text("quality"),
  coreCompletedAt: timestamp("core_completed_at", { withTimezone: true }),
  fullCompletedAt: timestamp("full_completed_at", { withTimezone: true }),
  dueAt: timestamp("due_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertLearningProfileAttemptSchema = createInsertSchema(learningProfileAttempts);
export type LearningProfileAttempt = typeof learningProfileAttempts.$inferSelect;
export type LearningProfile = typeof learningProfiles.$inferSelect;
