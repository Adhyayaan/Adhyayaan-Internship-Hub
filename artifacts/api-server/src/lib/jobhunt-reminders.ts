import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import { careerApplications, careerPreferences, db, jobhuntNotices, jobhuntPosts, savedCareerJobs } from "@workspace/db";
import type { NotificationDraft } from "./notifications";

/** Tracker stages after which a closing reminder is no longer useful. */
const DONE = ["applied", "admit_card_available", "exam_completed", "result_awaited", "shortlisted", "selected", "not_selected", "withdrawn"];
const indiaDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
const readable = (day: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/**
 * JobHunt reminders for learners who turned on "Remind me about deadlines" in their career
 * profile: a notice they saved or track closes within 3 days, or a saved notice opens today.
 * Each reminder is sent once (dedupe key per post and date).
 */
export async function collectJobhuntReminders(now: Date): Promise<NotificationDraft[]> {
  const today = indiaDay(now);
  const inThreeDays = indiaDay(new Date(now.getTime() + 3 * 24 * 60 * 60_000));
  const columns = {
    userId: careerPreferences.userId,
    postId: jobhuntPosts.id,
    title: jobhuntPosts.title,
    closeDate: jobhuntNotices.closeDate,
    openDate: jobhuntNotices.openDate,
  };
  const timely = and(
    inArray(jobhuntNotices.verificationState, ["verified", "indexed"]),
    or(
      and(gte(jobhuntNotices.closeDate, today), lte(jobhuntNotices.closeDate, inThreeDays)),
      eq(jobhuntNotices.openDate, today),
    ),
  );
  const [saved, tracked] = await Promise.all([
    db.select(columns).from(savedCareerJobs)
      .innerJoin(careerPreferences, and(eq(careerPreferences.userId, savedCareerJobs.userId), eq(careerPreferences.notificationsEnabled, true)))
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(timely),
    db.select({ ...columns, status: careerApplications.status }).from(careerApplications)
      .innerJoin(careerPreferences, and(eq(careerPreferences.userId, careerApplications.userId), eq(careerPreferences.notificationsEnabled, true)))
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, careerApplications.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(timely),
  ]);
  const doneFor = new Set(tracked.filter((row) => DONE.includes(row.status)).map((row) => `${row.userId}:${row.postId}`));
  const drafts = new Map<string, NotificationDraft>();
  for (const row of [...saved, ...tracked]) {
    const key = `${row.userId}:${row.postId}`;
    if (row.closeDate && row.closeDate >= today && row.closeDate <= inThreeDays && !doneFor.has(key)) {
      const when = row.closeDate === today ? "today" : `on ${readable(row.closeDate)}`;
      drafts.set(`close:${key}`, {
        recipientId: row.userId,
        type: "jobhunt_deadline",
        title: row.closeDate === today ? "Applications close today" : "An application deadline is close",
        body: `“${row.title}” closes ${when}. Check the official notice before you apply.`,
        href: `/jobhunt/jobs/${row.postId}`,
        dedupeKey: `jobhunt-close:${key}:${row.closeDate}`,
      });
    } else if (row.openDate === today && !doneFor.has(key)) {
      drafts.set(`open:${key}`, {
        recipientId: row.userId,
        type: "jobhunt_opening",
        title: "Applications are open",
        body: `“${row.title}” opens for applications today.`,
        href: `/jobhunt/jobs/${row.postId}`,
        dedupeKey: `jobhunt-open:${key}:${row.openDate}`,
      });
    }
  }
  return [...drafts.values()];
}
