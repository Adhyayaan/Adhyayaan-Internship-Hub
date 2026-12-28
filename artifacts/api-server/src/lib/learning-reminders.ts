import { and, count, gt, inArray, ne, sql } from "drizzle-orm";
import { db, enrollments, studyTeaching } from "@workspace/db";
import { findCourse } from "./catalog";
import { calculatePacing } from "./pacing";
import { logger } from "./logger";
import { requestReminders } from "./reminder-sweep";
import { supportReviewSignals } from "./support-review";

const WEEK_MS = 7 * 24 * 60 * 60_000;
const weekKey = (now: Date) => Math.floor(now.getTime() / WEEK_MS);

/** Learning's weekly nudges: a course behind its pace, and a learner who may need their guide's support. */
async function collectPacingNotifications(now: Date) {
  // A thousand enrolments at a time (by id), so memory and the query's parameter list stay small as students grow.
  const notifications = [];
  for (let after = ""; ;) {
    const batch = await db.select().from(enrollments)
      .where(and(ne(enrollments.status, "completed"), gt(enrollments.id, after)))
      .orderBy(enrollments.id).limit(1000);
    if (!batch.length) return notifications;
    notifications.push(...await pacingNotificationsFor(batch, now));
    after = batch[batch.length - 1].id;
  }
}

async function pacingNotificationsFor(activeEnrollments: (typeof enrollments.$inferSelect)[], now: Date) {
  const learnerIds = [...new Set(activeEnrollments.map((row) => row.userId))];
  const checks = await db.select({
    userId: studyTeaching.userId,
    courseId: studyTeaching.courseId,
    total: count(),
    secure: sql<number>`count(*) filter (where ${studyTeaching.verdict} = 'secure')`.mapWith(Number),
  }).from(studyTeaching)
    .where(inArray(studyTeaching.userId, learnerIds))
    .groupBy(studyTeaching.userId, studyTeaching.courseId);
  const checksByPathway = new Map(checks.map((row) => [`${row.userId}:${row.courseId}`, row]));
  const cycle = weekKey(now);
  const notifications = [];

  for (const enrollment of activeEnrollments) {
    const course = findCourse(enrollment.courseId);
    if (!course) continue;
    const pacing = calculatePacing({
      course,
      hours: enrollment.hours,
      completedModules: enrollment.completedModules,
      startedAt: enrollment.createdAt,
      cohortScores: [],
      now,
    });
    const studyChecks = checksByPathway.get(`${enrollment.userId}:${enrollment.courseId}`);
    const signals = supportReviewSignals({
      courseStatus: enrollment.status,
      paceStatus: pacing.status,
      deltaDays: pacing.deltaDays,
      studyChecks: Number(studyChecks?.total ?? 0),
      secureChecks: Number(studyChecks?.secure ?? 0),
    });

    if (pacing.status === "behind" && pacing.deltaDays <= -3) {
      notifications.push({
        recipientId: enrollment.userId,
        type: "course_pacing",
        title: "Your course is behind its target",
        body: `You are about ${Math.abs(Math.round(pacing.deltaDays))} days behind the estimated schedule for ${course.title}.`,
        href: "/my-learning",
        dedupeKey: `course-pace:${enrollment.id}:${cycle}`,
      });
    }

    if (signals.needsSupportReview && enrollment.guideId) {
      notifications.push({
        recipientId: enrollment.guideId,
        actorId: enrollment.userId,
        type: "learner_support_needed",
        title: "A learner may need extra support",
        body: `${course.title} · ${signals.reasons.join(" ")}`,
        href: `/guide/support?courseId=${encodeURIComponent(course.id)}`,
        dedupeKey: `learner-support:${enrollment.id}:${cycle}`,
      });
    }
  }
  return notifications;
}

export async function runLearningReminderSweep(now = new Date()) {
  const drafts = await collectPacingNotifications(now);
  const queued = await requestReminders("learning", drafts);
  logger.info({ candidates: drafts.length, queued }, "Learning reminder sweep finished");
  return queued;
}
