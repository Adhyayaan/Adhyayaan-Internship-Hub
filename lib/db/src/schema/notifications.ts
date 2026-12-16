import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { learners } from "./learning";

export const userNotifications = pgTable("user_notifications", {
  id: text("id").primaryKey(),
  recipientId: text("recipient_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  actorId: text("actor_id").references(() => learners.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  href: text("href").notNull().default("/notifications"),
  dedupeKey: text("dedupe_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (table) => [
  index("user_notifications_recipient_created").on(table.recipientId, table.createdAt),
  index("user_notifications_recipient_unread").on(table.recipientId, table.readAt),
  uniqueIndex("user_notifications_recipient_dedupe").on(table.recipientId, table.dedupeKey),
]);

export const userNotificationPreferences = pgTable("user_notification_preferences", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  browserNotificationsEnabled: boolean("browser_notifications_enabled").notNull().default(false),
  /** Opt-in for the daily email listing guide notes on the student's logbook that are still unread. */
  logNoteEmailEnabled: boolean("log_note_email_enabled").notNull().default(false),
  /** India date of the last guide-notes digest Resend accepted. */
  logNoteDigestDay: text("log_note_digest_day"),
  /** Set while a guide-notes digest send is in flight; a stale value means the sender died and may be retried. */
  logNoteDigestClaimedAt: timestamp("log_note_digest_claimed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertUserNotificationSchema = createInsertSchema(userNotifications);
export type UserNotification = typeof userNotifications.$inferSelect;
export type UserNotificationPreference = typeof userNotificationPreferences.$inferSelect;
