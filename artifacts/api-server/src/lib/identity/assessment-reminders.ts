import { and, eq, isNull, lt } from "drizzle-orm";
import { db, learners } from "@workspace/db";
import { partsForSitting } from "../../data/learning-profile-v1";
import { logger } from "../logger";
import { indiaCalendarDate, indiaDateWindow } from "../pacing";
import { requestReminders } from "../reminder-sweep";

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

export async function runAssessmentReminderSweep(now = new Date()) {
  const drafts = await collectAssessmentReminders(now);
  const queued = await requestReminders("identity", drafts);
  logger.info({ candidates: drafts.length, queued }, "Assessment reminder sweep finished");
  return queued;
}
