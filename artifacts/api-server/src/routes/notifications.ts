import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  communicationLearnerDirectory,
  db,
  mentorshipNotificationPreferences,
  pushDevices,
  userNotifications,
  userNotificationPreferences,
} from "@workspace/db";
import {
  CreateNotificationAnnouncementBody,
  CreateNotificationAnnouncementResponse,
  GetNotificationPreferencesResponse,
  ListNotificationsResponse,
  MarkAllNotificationsReadResponse,
  MarkLogbookNotesReadBody,
  MarkLogbookNotesReadResponse,
  MarkNotificationReadParams,
  MarkNotificationReadResponse,
  RegisterPushDeviceBody,
  UnregisterPushDeviceParams,
  UpdateNotificationPreferencesBody,
  UpdateNotificationPreferencesResponse,
} from "@workspace/api-zod";
import { requireLearner, requireSuperadmin } from "../lib/auth";
import { getBrowserNotificationPreference, getLogNoteEmailPreference, notifyUsers } from "../lib/communication/notifications";
import { logNoteDedupeKey } from "../lib/logbook-note-rules";

const router: IRouter = Router();
router.use("/notifications", requireLearner);

function serializeNotification<T extends { createdAt: Date; readAt: Date | null }>(notification: T) {
  return {
    ...notification,
    createdAt: notification.createdAt.toISOString(),
    readAt: notification.readAt?.toISOString() ?? null,
  };
}

router.get("/notifications", async (req, res): Promise<void> => {
  const recipientId = req.learner!.id;
  const [items, unreadRows] = await Promise.all([
    db.select({
      id: userNotifications.id,
      type: userNotifications.type,
      title: userNotifications.title,
      body: userNotifications.body,
      href: userNotifications.href,
      createdAt: userNotifications.createdAt,
      readAt: userNotifications.readAt,
    }).from(userNotifications)
      .where(eq(userNotifications.recipientId, recipientId))
      .orderBy(desc(userNotifications.createdAt))
      .limit(50),
    db.select({ count: sql<number>`count(*)::int` }).from(userNotifications)
      .where(and(eq(userNotifications.recipientId, recipientId), isNull(userNotifications.readAt))),
  ]);
  res.set("Cache-Control", "private, no-store");
  res.json(ListNotificationsResponse.parse({
    items: items.map(serializeNotification),
    unreadCount: unreadRows[0]?.count ?? 0,
  }));
});

router.patch("/notifications/:id/read", async (req, res): Promise<void> => {
  const params = MarkNotificationReadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Check the notification identifier." });
    return;
  }
  const [notification] = await db.update(userNotifications)
    .set({ readAt: new Date() })
    .where(and(
      eq(userNotifications.id, params.data.id),
      eq(userNotifications.recipientId, req.learner!.id),
      isNull(userNotifications.readAt),
    ))
    .returning({
      id: userNotifications.id,
      type: userNotifications.type,
      title: userNotifications.title,
      body: userNotifications.body,
      href: userNotifications.href,
      createdAt: userNotifications.createdAt,
      readAt: userNotifications.readAt,
    });
  if (!notification) {
    const [existing] = await db.select({
      id: userNotifications.id,
      type: userNotifications.type,
      title: userNotifications.title,
      body: userNotifications.body,
      href: userNotifications.href,
      createdAt: userNotifications.createdAt,
      readAt: userNotifications.readAt,
    }).from(userNotifications).where(and(
      eq(userNotifications.id, params.data.id),
      eq(userNotifications.recipientId, req.learner!.id),
    )).limit(1);
    if (existing) {
      res.json(MarkNotificationReadResponse.parse(serializeNotification(existing)));
      return;
    }
    res.status(404).json({ error: "Notification not found." });
    return;
  }
  res.json(MarkNotificationReadResponse.parse(serializeNotification(notification)));
});

router.post("/notifications/read-all", async (req, res): Promise<void> => {
  const updated = await db.update(userNotifications)
    .set({ readAt: new Date() })
    .where(and(eq(userNotifications.recipientId, req.learner!.id), isNull(userNotifications.readAt)))
    .returning({ id: userNotifications.id });
  res.json(MarkAllNotificationsReadResponse.parse({ updatedCount: updated.length }));
});

// The logbook sends the notes it has shown; only those notes' bell notifications are marked read.
router.post("/notifications/logbook-notes/read", async (req, res): Promise<void> => {
  const parsed = MarkLogbookNotesReadBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Send the notes shown on your logbook." }); return; }
  const updated = await db.update(userNotifications)
    .set({ readAt: new Date() })
    .where(and(
      eq(userNotifications.recipientId, req.learner!.id),
      eq(userNotifications.type, "logbook_note"),
      isNull(userNotifications.readAt),
      inArray(userNotifications.dedupeKey, parsed.data.noteIds.map(logNoteDedupeKey)),
    ))
    .returning({ id: userNotifications.id });
  res.json(MarkLogbookNotesReadResponse.parse({ updatedCount: updated.length }));
});

// The phone app's push token. Signing in on a phone moves its token to that account, so pushes follow the person signed in.
router.put("/notifications/devices", async (req, res): Promise<void> => {
  const parsed = RegisterPushDeviceBody.safeParse(req.body);
  if (!parsed.success || !/^[\w:.-]+$/.test(parsed.data.token)) { res.status(400).json({ error: "This device could not be registered for notifications." }); return; }
  const { token, platform } = parsed.data;
  await db.insert(pushDevices).values({ token, userId: req.learner!.id, platform })
    .onConflictDoUpdate({ target: pushDevices.token, set: { userId: req.learner!.id, platform, updatedAt: new Date() } });
  res.status(204).end();
});

router.delete("/notifications/devices/:token", async (req, res): Promise<void> => {
  const parsed = UnregisterPushDeviceParams.safeParse(req.params);
  if (parsed.success) await db.delete(pushDevices).where(and(eq(pushDevices.token, parsed.data.token), eq(pushDevices.userId, req.learner!.id)));
  res.status(204).end();
});

router.get("/notifications/preferences", async (req, res): Promise<void> => {
  const [browserNotificationsEnabled, logNoteEmailEnabled] = await Promise.all([
    getBrowserNotificationPreference(req.learner!.id),
    getLogNoteEmailPreference(req.learner!.id),
  ]);
  res.set("Cache-Control", "private, no-store");
  res.json(GetNotificationPreferencesResponse.parse({ browserNotificationsEnabled, logNoteEmailEnabled }));
});

router.put("/notifications/preferences", async (req, res): Promise<void> => {
  const parsed = UpdateNotificationPreferencesBody.safeParse(req.body);
  const { browserNotificationsEnabled: browser, logNoteEmailEnabled: logNoteEmail } = parsed.success ? parsed.data : {};
  if (!parsed.success || (browser === undefined && logNoteEmail === undefined)) {
    res.status(400).json({ error: "Choose which notification setting to change." });
    return;
  }
  const userId = req.learner!.id;
  await db.transaction(async (tx) => {
    // A new row keeps the browser setting a learner may already have in the older mentorship table.
    const browserNow = browser ?? await getBrowserNotificationPreference(userId);
    await tx.insert(userNotificationPreferences).values({
      userId,
      browserNotificationsEnabled: browserNow,
      ...(logNoteEmail === undefined ? {} : { logNoteEmailEnabled: logNoteEmail }),
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: userNotificationPreferences.userId,
      set: {
        ...(browser === undefined ? {} : { browserNotificationsEnabled: browser }),
        ...(logNoteEmail === undefined ? {} : { logNoteEmailEnabled: logNoteEmail }),
        updatedAt: new Date(),
      },
    });
    if (browser === undefined) return;
    await tx.insert(mentorshipNotificationPreferences).values({
      userId,
      browserNotificationsEnabled: browser,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: mentorshipNotificationPreferences.userId,
      set: { browserNotificationsEnabled: browser, updatedAt: new Date() },
    });
  });
  const [browserNotificationsEnabled, logNoteEmailEnabled] = await Promise.all([
    getBrowserNotificationPreference(userId),
    getLogNoteEmailPreference(userId),
  ]);
  res.set("Cache-Control", "private, no-store");
  res.json(UpdateNotificationPreferencesResponse.parse({ browserNotificationsEnabled, logNoteEmailEnabled }));
});

router.post("/notifications/announcements", requireSuperadmin, async (req, res): Promise<void> => {
  const parsed = CreateNotificationAnnouncementBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a clear announcement title and message." });
    return;
  }
  // Everyone with an account, from Communication's learner directory (erased accounts left out).
  const recipients = await db.select({ id: communicationLearnerDirectory.id }).from(communicationLearnerDirectory)
    .where(eq(communicationLearnerDirectory.erased, false));
  const announcementId = randomUUID();
  const href = parsed.data.href && parsed.data.href.startsWith("/") && !parsed.data.href.startsWith("//")
    ? parsed.data.href
    : "/notifications";
  const createdCount = await notifyUsers(recipients.map(({ id }) => ({
    recipientId: id,
    actorId: req.learner!.id,
    type: "announcement",
    title: parsed.data.title,
    body: parsed.data.body,
    href,
    dedupeKey: `announcement:${announcementId}`,
  })));
  res.status(201).json(CreateNotificationAnnouncementResponse.parse({ createdCount }));
});

export default router;
