import { boolean, integer, jsonb, pgTable, text, timestamp, index, primaryKey, uniqueIndex, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { enrollments, learners } from "./learning";

export const mentorshipMessages = pgTable("learning_mentorship_messages", {
  id: text("id").primaryKey(),
  enrollmentId: text("enrollment_id").notNull().references(() => enrollments.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  senderRole: text("sender_role", { enum: ["student", "guide"] }).notNull(),
  kind: text("kind", { enum: ["text", "meeting", "question", "question_response"] }).notNull(),
  body: text("body").notNull().default(""),
  meetingUrl: text("meeting_url"),
  meetingStartsAt: timestamp("meeting_starts_at", { withTimezone: true }),
  meetingAgenda: text("meeting_agenda").notNull().default(""),
  replyToMessageId: text("reply_to_message_id").references((): AnyPgColumn => mentorshipMessages.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  /** End-to-end encrypted content. Cleartext fields are empty for encrypted messages. */
  ciphertext: text("ciphertext"),
  encryptionVersion: integer("encryption_version"),
}, (table) => [
  index("learning_mentorship_messages_enrollment_created").on(table.enrollmentId, table.createdAt),
]);

export const mentorshipMessageReactions = pgTable("learning_mentorship_message_reactions", {
  messageId: text("message_id").notNull().references(() => mentorshipMessages.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  reaction: text("reaction").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.messageId, table.userId, table.reaction] }),
  index("learning_mentorship_message_reactions_message").on(table.messageId),
]);

export const mentorshipQuestions = pgTable("learning_mentorship_questions", {
  messageId: text("message_id").primaryKey().references(() => mentorshipMessages.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["multiple_choice", "open_response"] }).notNull(),
  options: jsonb("options").$type<string[]>().notNull().default([]),
});

export const mentorshipAttachments = pgTable("learning_mentorship_attachments", {
  id: text("id").primaryKey(),
  messageId: text("message_id").notNull().references(() => mentorshipMessages.id, { onDelete: "cascade" }),
  objectPath: text("object_path").notNull(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => learners.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** The stored file is encrypted; its real name, type and key are inside the message ciphertext. */
  encrypted: boolean("encrypted").notNull().default(false),
}, (table) => [
  uniqueIndex("learning_mentorship_attachments_object_path").on(table.objectPath),
  index("learning_mentorship_attachments_message").on(table.messageId),
]);

export const mentorshipThreadReads = pgTable("learning_mentorship_thread_reads", {
  enrollmentId: text("enrollment_id").notNull().references(() => enrollments.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  lastReadMessageId: text("last_read_message_id"),
}, (table) => [
  primaryKey({ columns: [table.enrollmentId, table.userId] }),
]);

export const mentorshipNotificationPreferences = pgTable("learning_mentorship_notification_preferences", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  browserNotificationsEnabled: boolean("browser_notifications_enabled").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A user's secure chat identity: an ECDH P-256 key pair. The private key is encrypted in the
 * browser with a key derived from the user's chat PIN (PBKDF2), so the server cannot use it.
 */
export const userChatKeys = pgTable("user_chat_keys", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  keyId: text("key_id").notNull(),
  publicKey: text("public_key").notNull(),
  encryptedPrivateKey: text("encrypted_private_key").notNull(),
  iv: text("iv").notNull(),
  salt: text("salt").notNull(),
  iterations: integer("iterations").notNull(),
  recoveryCodeProtected: boolean("recovery_code_protected").notNull().default(false),
  replacedEarlierKey: boolean("replaced_earlier_key").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A conversation's message key, wrapped (encrypted) for one participant's chat key. */
export const mentorshipThreadKeys = pgTable("learning_mentorship_thread_keys", {
  enrollmentId: text("enrollment_id").notNull().references(() => enrollments.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  threadKeyId: text("thread_key_id").notNull(),
  recipientKeyId: text("recipient_key_id").notNull(),
  ephemeralPublicKey: text("ephemeral_public_key").notNull(),
  iv: text("iv").notNull(),
  wrappedKey: text("wrapped_key").notNull(),
  wrappedBy: text("wrapped_by").references(() => learners.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.enrollmentId, table.userId] }),
]);

/** A participant's own encrypted backup of a verified conversation key. */
export const mentorshipKeyBackups = pgTable("learning_mentorship_key_backups", {
  enrollmentId: text("enrollment_id").notNull().references(() => enrollments.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  threadKeyId: text("thread_key_id").notNull(),
  recipientKeyId: text("recipient_key_id").notNull(),
  iv: text("iv").notNull(),
  wrappedKey: text("wrapped_key").notNull(),
}, (table) => [
  primaryKey({ columns: [table.enrollmentId, table.userId, table.threadKeyId] }),
]);

/** Only the public part of a browser's chat key is published. */
export const mentorshipChatDevices = pgTable("learning_mentorship_chat_devices", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  publicKey: text("public_key").notNull(),
  signingPublicKey: text("signing_public_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("learning_mentorship_chat_devices_user_idx").on(table.userId),
]);

export const insertMentorshipMessageSchema = createInsertSchema(mentorshipMessages);
export const insertMentorshipQuestionSchema = createInsertSchema(mentorshipQuestions);
export const insertMentorshipAttachmentSchema = createInsertSchema(mentorshipAttachments);
export type MentorshipMessage = typeof mentorshipMessages.$inferSelect;
export type MentorshipQuestion = typeof mentorshipQuestions.$inferSelect;
export type MentorshipAttachment = typeof mentorshipAttachments.$inferSelect;
export type MentorshipThreadRead = typeof mentorshipThreadReads.$inferSelect;
export type MentorshipNotificationPreference = typeof mentorshipNotificationPreferences.$inferSelect;
