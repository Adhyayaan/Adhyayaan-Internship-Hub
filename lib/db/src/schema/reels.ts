import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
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
