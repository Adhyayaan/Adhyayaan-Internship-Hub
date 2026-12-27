import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const userNotifications = pgTable("user_notifications", {
  id: text("id").primaryKey(),
  recipientId: text("recipient_id").notNull(),
  actorId: text("actor_id"),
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
  userId: text("user_id").primaryKey(),
  browserNotificationsEnabled: boolean("browser_notifications_enabled").notNull().default(false),
  /** Opt-in for the daily email listing guide notes on the student's logbook that are still unread. */
  logNoteEmailEnabled: boolean("log_note_email_enabled").notNull().default(false),
  /** India date of the last guide-notes digest Resend accepted. */
  logNoteDigestDay: text("log_note_digest_day"),
  /** Set while a guide-notes digest send is in flight; a stale value means the sender died and may be retried. */
  logNoteDigestClaimedAt: timestamp("log_note_digest_claimed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Phones that get push notifications: one FCM registration token each, owned by the last account signed in there. */
export const pushDevices = pgTable("communication_push_devices", {
  token: text("token").primaryKey(),
  userId: text("user_id").notNull(),
  platform: text("platform").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("communication_push_devices_user").on(table.userId)]);

export const insertUserNotificationSchema = createInsertSchema(userNotifications);
export type UserNotification = typeof userNotifications.$inferSelect;
export type UserNotificationPreference = typeof userNotificationPreferences.$inferSelect;
export type PushDevice = typeof pushDevices.$inferSelect;
