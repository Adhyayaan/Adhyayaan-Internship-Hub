import { and, eq, gte, inArray, isNull, lt, lte, ne, or, type SQL } from "drizzle-orm";
import { careerApplications, careerPreferences, db, jobhuntNotices, jobhuntPosts, savedCareerJobs } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import type { NotificationDraft } from "./notify";
import { requestReminders } from "./reminder-sweep";
import { rpc } from "./rpc/client";
import { addDays, DIGEST_DAYS, DIGEST_LEASE_MS, digestIdempotencyKey, digestItems, digestWeek, indiaDay, REMINDER_DAYS, reminderDrafts, type WatchedNotice } from "./jobhunt-reminder-rules";
import { jobhuntDigestEmail, appOrigin } from "./password-reset";
import { sendMail } from "./mailer";
import { logger } from "./logger";

/** Saved or tracked notices that open or close between two India dates, for learners who opted in as `optedIn` says. */
async function watchedNotices(from: string, until: string, optedIn: SQL): Promise<WatchedNotice[]> {
  const columns = {
    userId: careerPreferences.userId,
    postId: jobhuntPosts.id,
    title: jobhuntPosts.title,
    lifecycle: jobhuntNotices.lifecycle,
    closeDate: jobhuntNotices.closeDate,
    openDate: jobhuntNotices.openDate,
  };
  const timely = and(
    inArray(jobhuntNotices.verificationState, ["verified", "indexed"]),
    or(
      and(gte(jobhuntNotices.closeDate, from), lte(jobhuntNotices.closeDate, until)),
      and(gte(jobhuntNotices.openDate, from), lte(jobhuntNotices.openDate, until)),
    ),
  );
  const [saved, tracked] = await Promise.all([
    db.select(columns).from(savedCareerJobs)
      .innerJoin(careerPreferences, and(eq(careerPreferences.userId, savedCareerJobs.userId), optedIn))
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(timely),
    db.select({ ...columns, status: careerApplications.status }).from(careerApplications)
      .innerJoin(careerPreferences, and(eq(careerPreferences.userId, careerApplications.userId), optedIn))
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, careerApplications.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(timely),
  ]);
  return [...saved, ...tracked];
}

/**
 * JobHunt reminders for learners who turned on "Remind me about deadlines" in their career
 * profile: a notice they saved or track closes within 3 days, or opens today.
 */
export async function collectJobhuntReminders(now: Date): Promise<NotificationDraft[]> {
  const today = indiaDay(now);
  return reminderDrafts(await watchedNotices(today, addDays(today, REMINDER_DAYS), eq(careerPreferences.notificationsEnabled, true)), today);
}

/**
 * Weekly email for learners who turned on the JobHunt weekly email: what their saved or tracked notices do in
 * the next 7 days. From Monday 08:00 IST, once per learner per week, only when there is something to report.
 *
 * Delivery is at most once and recoverable:
 * - Claim: one conditional UPDATE on the learner's preferences row sets digest_claimed_at, so concurrent
 *   sweeps (in this process or another) cannot both send.
 * - Sent: digest_sent_week records the week and clears the claim.
 * - Not sent (quota, Resend error): the claim is cleared and a later sweep retries.
 * - Interrupted (crash, restart): the claim goes stale after DIGEST_LEASE_MS and a later sweep retries. The
 *   Resend idempotency key per learner and week stops that retry from sending a second email.
 *
 * Limitation: Resend remembers a key for 24 hours after accepting it. If Resend accepted a digest but the week
 * was never recorded (crash or database error straight after the send) and no retry completes within those
 * 24 hours (server or database down, or Resend refusing every retry), a later retry sends a second email.
 * A digest that cannot be sent at all before the week ends is dropped, not sent late.
 */
export async function sendJobhuntDigests(now: Date): Promise<number> {
  const week = digestWeek(now);
  const origin = appOrigin();
  // Production only: a local server pointed at a shared database must not email real learners.
  if (!week || !origin || process.env.NODE_ENV !== "production") return 0;
  if (!process.env.RESEND_API_KEY?.trim() || !process.env.MAIL_FROM?.trim()) return 0;

  const due = and(
    eq(careerPreferences.weeklyDigestEmail, true),
    or(isNull(careerPreferences.digestSentWeek), ne(careerPreferences.digestSentWeek, week)),
  )!;
  const today = indiaDay(now);
  const byUser = digestItems(await watchedNotices(today, addDays(today, DIGEST_DAYS - 1), due), today);
  if (!byUser.size) return 0;
  // Name and address as Identity has them now (at most 1000 per call).
  const ids = [...byUser.keys()];
  const people: { id: string; name: string; email: string }[] = [];
  for (let i = 0; i < ids.length; i += 1000) {
    const { learners } = await rpc("jobhunt", "identity", identityV1.IdentityService).batchGetLearners({ learnerIds: ids.slice(i, i + 1000) });
    people.push(...learners.map(({ id, name, email }) => ({ id, name, email })));
  }

  let sent = 0;
  for (const person of people) {
    // The clock at claim time, not the sweep's start: a long send loop must not hand out leases that are already stale.
    const claimedAt = new Date();
    const [claim] = await db.update(careerPreferences).set({ digestClaimedAt: claimedAt })
      .where(and(
        eq(careerPreferences.userId, person.id),
        due,
        or(isNull(careerPreferences.digestClaimedAt), lt(careerPreferences.digestClaimedAt, new Date(claimedAt.getTime() - DIGEST_LEASE_MS))),
      ))
      .returning({ userId: careerPreferences.userId });
    if (!claim) continue;
    const ok = await sendMail({ to: person.email, ...jobhuntDigestEmail(person.name, byUser.get(person.id)!, origin) }, "digest", digestIdempotencyKey(person.id, week));
    await db.update(careerPreferences)
      .set(ok ? { digestSentWeek: week, digestClaimedAt: null } : { digestClaimedAt: null })
      .where(and(eq(careerPreferences.userId, person.id), eq(careerPreferences.digestClaimedAt, claimedAt)));
    if (!ok) break; // Quota or Resend trouble: stop here and let the next sweep retry the rest.
    sent++;
  }
  logger.info({ week, candidates: byUser.size, sent }, "JobHunt weekly digests sent");
  return sent;
}

/** JobHunt's scheduled work: deadline reminders (as notification.requested events), then the weekly email. */
export async function runJobhuntReminderSweep(now = new Date()) {
  const queued = await requestReminders("jobhunt", await collectJobhuntReminders(now));
  // After the reminders, so email trouble never holds them up.
  const emailed = await sendJobhuntDigests(now).catch((error) => { logger.warn({ err: error }, "JobHunt weekly digests could not be sent"); return 0; });
  logger.info({ queued, emailed }, "JobHunt reminder sweep finished");
}
