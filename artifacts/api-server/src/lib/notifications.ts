import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  db,
  userNotifications,
  userNotificationPreferences,
  mentorshipNotificationPreferences,
  type UserNotification,
} from "@workspace/db";
import { logger } from "./logger";
import { publishNotificationRealtimeCreated, publishNotificationRealtimeRefresh } from "./chat-realtime";

export type NotificationDraft = {
  recipientId: string;
  actorId?: string | null;
  type: string;
  title: string;
  body?: string;
  href?: string;
  dedupeKey?: string | null;
};

function safeHref(href?: string) {
  return href && href.startsWith("/") && !href.startsWith("//") ? href.slice(0, 200) : "/notifications";
}

function rowFromDraft(draft: NotificationDraft): UserNotification {
  return {
    id: randomUUID(),
    recipientId: draft.recipientId,
    actorId: draft.actorId ?? null,
    type: draft.type.slice(0, 80),
    title: draft.title.trim().slice(0, 120),
    body: (draft.body ?? "").trim().slice(0, 1000),
    href: safeHref(draft.href),
    dedupeKey: draft.dedupeKey?.slice(0, 240) ?? null,
    createdAt: new Date(),
    readAt: null,
  };
}

export async function notifyUser(draft: NotificationDraft): Promise<UserNotification | null> {
  if (!draft.recipientId || !draft.title.trim()) return null;
  try {
    const [created] = await db.insert(userNotifications)
      .values(rowFromDraft(draft))
      .onConflictDoNothing()
      .returning();
    if (created) publishNotificationRealtimeCreated(created.recipientId, created);
    return created ?? null;
  } catch (error) {
    logger.warn({ err: error, type: draft.type }, "Could not save user notification");
    return null;
  }
}

export async function notifyUsers(drafts: NotificationDraft[]): Promise<number> {
  const valid = drafts.filter((draft) => draft.recipientId && draft.title.trim());
  let createdCount = 0;
  const createdRows: UserNotification[] = [];
  try {
    for (let start = 0; start < valid.length; start += 500) {
      const batch = valid.slice(start, start + 500).map(rowFromDraft);
      const created = await db.insert(userNotifications).values(batch).onConflictDoNothing().returning();
      createdCount += created.length;
      createdRows.push(...created);
    }
  } catch (error) {
    logger.warn({ err: error, requestedCount: valid.length, createdCount }, "Could not save a batch of user notifications");
  }
  if (createdRows.length <= 20) {
    for (const row of createdRows) publishNotificationRealtimeCreated(row.recipientId, row);
  } else if (createdRows.length) {
    publishNotificationRealtimeRefresh();
  }
  return createdCount;
}

export async function getBrowserNotificationPreference(userId: string): Promise<boolean> {
  const [current] = await db.select({ enabled: userNotificationPreferences.browserNotificationsEnabled })
    .from(userNotificationPreferences)
    .where(eq(userNotificationPreferences.userId, userId))
    .limit(1);
  if (current) return current.enabled;
  const [legacy] = await db.select({ enabled: mentorshipNotificationPreferences.browserNotificationsEnabled })
    .from(mentorshipNotificationPreferences)
    .where(eq(mentorshipNotificationPreferences.userId, userId))
    .limit(1);
  return legacy?.enabled ?? false;
}

/** Whether the learner turned on the daily email of unread guide notes. Off unless they chose it. */
export async function getLogNoteEmailPreference(userId: string): Promise<boolean> {
  const [row] = await db.select({ enabled: userNotificationPreferences.logNoteEmailEnabled })
    .from(userNotificationPreferences)
    .where(eq(userNotificationPreferences.userId, userId))
    .limit(1);
  return row?.enabled ?? false;
}
