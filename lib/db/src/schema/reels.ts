import { index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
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
