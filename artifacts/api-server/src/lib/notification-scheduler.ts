import { and, count, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, sql } from "drizzle-orm";
import {
  db,
  enrollments,
  guideProjectAssignments,
  guideProjectSubmissions,
  guideProjectTargets,
  learners,
  studyTeaching,
} from "@workspace/db";
import { findCourse } from "./catalog";
import { calculatePacing, indiaCalendarDate, indiaDateWindow } from "./pacing";
import { partsForSitting } from "../data/learning-profile-v1";
import { supportReviewSignals } from "./support-review";
import { notifyUsers } from "./notifications";
import { collectJobhuntReminders, sendJobhuntDigests } from "./jobhunt-reminders";
import { sendLogNoteDigests } from "./logbook-note-digest";
import { logger } from "./logger";

const SWEEP_INTERVAL_MS = 30 * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;

function weekKey(now: Date) {
  return Math.floor(now.getTime() / WEEK_MS);
}

async function collectPacingNotifications(now: Date) {
  const activeEnrollments = await db.select().from(enrollments)
    .where(ne(enrollments.status, "completed"));
  if (!activeEnrollments.length) return [];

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

async function collectProjectDeadlineNotifications(now: Date) {
  const within48Hours = new Date(now.getTime() + 48 * 60 * 60_000);
  const dueTargets = await db.select({
    targetId: guideProjectTargets.id,
    studentId: guideProjectTargets.userId,
    title: guideProjectAssignments.title,
    dueAt: guideProjectAssignments.dueAt,
  }).from(guideProjectTargets)
    .innerJoin(guideProjectAssignments, eq(guideProjectAssignments.id, guideProjectTargets.assignmentId))
    .leftJoin(guideProjectSubmissions, eq(guideProjectSubmissions.targetId, guideProjectTargets.id))
    .where(and(
      isNotNull(guideProjectAssignments.dueAt),
      gte(guideProjectAssignments.dueAt, now),
      lte(guideProjectAssignments.dueAt, within48Hours),
      isNull(guideProjectSubmissions.id),
    ));

  return dueTargets.flatMap((target) => {
    if (!target.dueAt) return [];
    const dueDate = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(target.dueAt);
    return [{
      recipientId: target.studentId,
      type: "project_deadline",
      title: "A project deadline is close",
      body: `“${target.title}” is due ${dueDate}.`,
      href: "/projects",
      dedupeKey: `project-deadline:${target.targetId}:${target.dueAt.toISOString()}`,
    }];
  });
}

/** One reminder per India day for students who still owe the learning assessment, starting the day after sign-up. */
async function collectAssessmentReminders(now: Date) {
  const today = indiaCalendarDate(now);
  const pending = await db.select({ id: learners.id }).from(learners).where(and(
    eq(learners.role, "student"),
    eq(learners.assessmentRequired, true),
    isNull(learners.assessmentCompletedAt),
    lt(learners.createdAt, indiaDateWindow(today).start),
  ));
  const minutes = partsForSitting(1).reduce((n, part) => n + part.minutes, 0);
  return pending.map((learner) => ({
    recipientId: learner.id,
    type: "learning_assessment_pending",
    title: "Your learning assessment is still waiting",
    body: `It takes about ${minutes} minutes. Adhya, practice and study help use it to explain things the way that suits you.`,
    href: "/onboarding",
    dedupeKey: `learning-assessment:${today}`,
  }));
}

export async function runNotificationSweep(now = new Date()) {
  const [pacingNotifications, deadlineNotifications, assessmentReminders, jobhuntReminders] = await Promise.all([
    collectPacingNotifications(now),
    collectProjectDeadlineNotifications(now),
    collectAssessmentReminders(now),
    collectJobhuntReminders(now).catch((error) => {
      logger.warn({ err: error }, "JobHunt reminders could not be collected");
      return [];
    }),
  ]);
  const created = await notifyUsers([...pacingNotifications, ...deadlineNotifications, ...assessmentReminders, ...jobhuntReminders]);
  // After in-app notifications, so email trouble never holds them up.
  await sendJobhuntDigests(now).catch((error) => logger.warn({ err: error }, "JobHunt weekly digests could not be sent"));
  await sendLogNoteDigests(now).catch((error) => logger.warn({ err: error }, "Guide-notes daily digests could not be sent"));
  logger.info({
    checkedAt: now.toISOString(),
    pacingCandidates: pacingNotifications.length,
    deadlineCandidates: deadlineNotifications.length,
    assessmentCandidates: assessmentReminders.length,
    jobhuntCandidates: jobhuntReminders.length,
    notificationsCreated: created,
  }, "Notification schedule sweep finished");
  return created;
}

export function startNotificationScheduler() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runNotificationSweep();
    } catch (error) {
      logger.warn({ err: error }, "Notification schedule sweep failed");
    } finally {
      running = false;
    }
  };
  void tick();
  const interval = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  return () => clearInterval(interval);
}
