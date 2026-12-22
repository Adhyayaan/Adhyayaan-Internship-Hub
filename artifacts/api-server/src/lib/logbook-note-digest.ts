import { and, eq, gt, inArray, isNull, lt, lte, ne, or } from "drizzle-orm";
import { db, userNotificationPreferences, userNotifications } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import { LOG_NOTE_DIGEST_LEASE_MS, LOG_NOTE_DIGEST_LOOKBACK_DAYS, logNoteDigestDay, logNoteDigestKey, logNoteDigestWindow } from "./logbook-note-rules";
import { appOrigin, logbookNotesDigestEmail } from "./password-reset";
import { sendMail } from "./mailer";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

/**
 * Daily email for students who turned on "Email me unread guide notes": the guide notes on their logbook
 * whose bell notification is still unread. From 18:00 IST, at most once a day, only when there is a note to list.
 * A note read in the bell or on the logbook page, or deleted by the guide, is left out.
 *
 * Delivery follows the JobHunt digest: a conditional UPDATE claims the learner's preferences row (one sender,
 * however many sweeps or processes run), log_note_digest_day records a day Resend accepted, a failed send
 * releases the claim, and a claim left by a crashed sender is retried after the lease with the same Resend
 * idempotency key.
 *
 * Limitation: Resend remembers a key for 24 hours after accepting it. If Resend accepted a digest but the day
 * was never recorded (crash or database error straight after the send) and no retry completes within those
 * 24 hours, a later retry sends a second email. A day that cannot be sent is not lost: the next digest's
 * window starts at the last delivered one (at most 7 days back).
 */
export async function sendLogNoteDigests(now: Date): Promise<number> {
  const day = logNoteDigestDay(now);
  const origin = appOrigin();
  // Production only: a local server pointed at a shared database must not email real learners.
  if (!day || !origin || process.env.NODE_ENV !== "production") return 0;
  if (!process.env.RESEND_API_KEY?.trim() || !process.env.MAIL_FROM?.trim()) return 0;

  const due = and(
    eq(userNotificationPreferences.logNoteEmailEnabled, true),
    or(isNull(userNotificationPreferences.logNoteDigestDay), ne(userNotificationPreferences.logNoteDigestDay, day)),
  )!;
  const opted = await db.select({ id: userNotificationPreferences.userId, lastDay: userNotificationPreferences.logNoteDigestDay })
    .from(userNotificationPreferences).where(due);
  if (!opted.length) return 0;
  // Name, address and role as Identity has them now: an email never goes to an address the learner replaced.
  const people = new Map<string, identityV1.Learner>();
  for (let i = 0; i < opted.length; i += 1000) {
    const { learners } = await rpc("communication", "identity", identityV1.IdentityService).batchGetLearners({ learnerIds: opted.slice(i, i + 1000).map((row) => row.id) });
    for (const person of learners) people.set(person.id, person);
  }
  const candidates = opted.flatMap((row) => {
    const person = people.get(row.id);
    return person?.role === "student" ? [{ id: row.id, name: person.name, email: person.email, lastDay: row.lastDay }] : [];
  });
  if (!candidates.length) return 0;

  const { to } = logNoteDigestWindow(day, null);
  const unread = await db.select({
    recipientId: userNotifications.recipientId, title: userNotifications.title, body: userNotifications.body,
    href: userNotifications.href, createdAt: userNotifications.createdAt,
  }).from(userNotifications).where(and(
    eq(userNotifications.type, "logbook_note"),
    isNull(userNotifications.readAt),
    inArray(userNotifications.recipientId, candidates.map((c) => c.id)),
    gt(userNotifications.createdAt, new Date(to.getTime() - LOG_NOTE_DIGEST_LOOKBACK_DAYS * 24 * 60 * 60_000)),
    lte(userNotifications.createdAt, to),
  )).orderBy(userNotifications.createdAt);

  let sent = 0;
  for (const person of candidates) {
    const { from } = logNoteDigestWindow(day, person.lastDay);
    const notes = unread.filter((n) => n.recipientId === person.id && n.createdAt > from);
    if (!notes.length) continue;
    // The clock at claim time, not the sweep's start, so a long send loop never hands out a lease that is already stale.
    const claimedAt = new Date();
    const [claim] = await db.update(userNotificationPreferences).set({ logNoteDigestClaimedAt: claimedAt })
      .where(and(
        eq(userNotificationPreferences.userId, person.id),
        due,
        or(isNull(userNotificationPreferences.logNoteDigestClaimedAt), lt(userNotificationPreferences.logNoteDigestClaimedAt, new Date(claimedAt.getTime() - LOG_NOTE_DIGEST_LEASE_MS))),
      ))
      .returning({ userId: userNotificationPreferences.userId });
    if (!claim) continue;
    const ok = await sendMail({ to: person.email, ...logbookNotesDigestEmail(person.name, notes, origin) }, "digest", logNoteDigestKey(person.id, day));
    await db.update(userNotificationPreferences)
      .set(ok ? { logNoteDigestDay: day, logNoteDigestClaimedAt: null } : { logNoteDigestClaimedAt: null })
      .where(and(eq(userNotificationPreferences.userId, person.id), eq(userNotificationPreferences.logNoteDigestClaimedAt, claimedAt)));
    if (!ok) break; // Quota or Resend trouble: stop here and let the next sweep retry the rest.
    sent++;
  }
  logger.info({ day, candidates: candidates.length, sent }, "Guide-notes daily digests sent");
  return sent;
}
