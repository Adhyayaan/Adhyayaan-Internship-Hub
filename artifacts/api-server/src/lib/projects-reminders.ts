import { and, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import { db, guideProjectAssignments, guideProjectSubmissions, guideProjectTargets } from "@workspace/db";
import { logger } from "./logger";
import { requestReminders } from "./reminder-sweep";

/** Projects' reminder: a project due within 48 hours that the student has not submitted. */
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

export async function runProjectReminderSweep(now = new Date()) {
  const drafts = await collectProjectDeadlineNotifications(now);
  const queued = await requestReminders("projects", drafts);
  logger.info({ candidates: drafts.length, queued }, "Project reminder sweep finished");
  return queued;
}
