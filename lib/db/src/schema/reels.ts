import { index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { learners } from "./learning";

/** Short learning videos for students. A reel is ready once storageKey is set; until then it is pending (video not uploaded yet). Reels are never deleted: the superadmin hides them (hiddenAt set). */
export const reels = pgTable("reels", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title: text("title").notNull(),
  caption: text("caption").notNull().default(""),
  transcript: text("transcript").notNull(),
  language: text("language").notNull(),
  category: text("category").notNull(),
  hashtags: text("hashtags").array().notNull().default([]),
  source: text("source").notNull(),
  createdBy: text("created_by").references(() => learners.id, { onDelete: "set null" }),
  storageKey: text("storage_key"),
  contentType: text("content_type"),
  sha256: text("sha256"),
  size: integer("size"),
  durationSeconds: integer("duration_seconds"),
  posterKey: text("poster_key"),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  /** What the reel leads to next: "lesson" (a study book lesson) or "practice" (a course's practice questions). Null: no link. */
  linkedType: text("linked_type"),
  /** The course the linked lesson or practice set belongs to. */
  linkedCourseId: text("linked_course_id"),
  linkedLessonId: text("linked_lesson_id"),
  /** A practice set is a course's practice questions, so this is the course id. */
  linkedPracticeSetId: text("linked_practice_set_id"),
  /** The lesson or course title when the link was made, so the feed needs no study book lookup. */
  linkedTitle: text("linked_title"),
  linkedCtaLabel: text("linked_cta_label"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("reels_created_at").on(t.createdAt.desc())]);

export type Reel = typeof reels.$inferSelect;

/** One student's like on a reel. Unliking deletes the row; a student can like a reel once. */
export const reelLikes = pgTable("reel_likes", {
  reelId: text("reel_id").notNull().references(() => reels.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.reelId, t.userId] }), index("reel_likes_user").on(t.userId)]);

/** A reel a student saved to watch again. Unsaving deletes the row. */
export const reelSaves = pgTable("reel_saves", {
  reelId: text("reel_id").notNull().references(() => reels.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.reelId, t.userId] }), index("reel_saves_user_created").on(t.userId, t.createdAt.desc())]);

/** A comment on a reel. A removed comment (by its writer or the superadmin) is kept with removedAt set and is no longer shown. */
export const reelComments = pgTable("reel_comments", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  reelId: text("reel_id").notNull().references(() => reels.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  removedBy: text("removed_by").references(() => learners.id, { onDelete: "set null" }),
}, (t) => [index("reel_comments_reel_created").on(t.reelId, t.createdAt.desc())]);

export type ReelComment = typeof reelComments.$inferSelect;

/** One student's watching of one reel: when they first watched it (2 seconds of play), when they finished it (90% or the end), the longest they watched, and how often they shared it. One row per student per reel. */
export const reelInteractions = pgTable("reel_interactions", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  reelId: text("reel_id").notNull().references(() => reels.id, { onDelete: "cascade" }),
  /** The reel's language when it was watched. */
  language: text("language").notNull(),
  viewedAt: timestamp("viewed_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  watchDurationSec: integer("watch_duration_sec").notNull().default(0),
  sharedCount: integer("shared_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("reel_interactions_user_reel").on(t.userId, t.reelId),
  index("reel_interactions_user_completed").on(t.userId, t.completedAt),
  index("reel_interactions_reel_viewed").on(t.reelId, t.viewedAt),
]);

/** Shares and taps on a reel's "next step" link, one row each, so the analytics can count them by date. */
export const reelEvents = pgTable("reel_events", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  reelId: text("reel_id").notNull().references(() => reels.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  /** "share" or "cta" (the student opened the linked lesson or practice). */
  type: text("type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("reel_events_reel_type_created").on(t.reelId, t.type, t.createdAt)]);
