import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { adminReportAccess, assessmentAttempts, enrollmentPortfolioFiles, enrollments, gameResults, guideReportAccess, internshipGuides, learningLearnerDirectory, practiceAttempts, studyProgress, studyTeaching, workLogNotes, workLogs } from "@workspace/db";
import { del, nul, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Learning (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  // A guide's learners are released first, through the usual path (new key epoch, enrollment.changed, notices).
  custom: async (tx, learnerId, requestId) => {
    const { releaseGuide } = await import("../../guide-pool");
    const { publishEnrollmentChange } = await import("../../learning-events");
    await releaseGuide(tx, learnerId, `erasure:${requestId}`);
    const completed = await tx.update(enrollments).set({ guideId: null, mentorshipGuideAssignedAt: null, mentorshipKeyEpoch: randomUUID() })
      .where(eq(enrollments.guideId, learnerId)).returning({ id: enrollments.id });
    for (const row of completed) await publishEnrollmentChange(tx, row.id);
    return { anonymised: completed.length };
  },
  rules: [
    nul(enrollments, enrollments.guideId), del(enrollments, enrollments.userId), del(enrollmentPortfolioFiles, enrollmentPortfolioFiles.userId),
    del(workLogs, workLogs.userId), nul(workLogNotes, workLogNotes.authorId), del(practiceAttempts, practiceAttempts.userId), del(gameResults, gameResults.userId),
    del(assessmentAttempts, assessmentAttempts.userId), del(studyProgress, studyProgress.userId), del(studyTeaching, studyTeaching.userId),
    del(internshipGuides, internshipGuides.userId), nul(adminReportAccess, adminReportAccess.adminId), nul(adminReportAccess, adminReportAccess.learnerId),
    nul(guideReportAccess, guideReportAccess.guideId), nul(guideReportAccess, guideReportAccess.learnerId),
  ],
  files: async (tx, learnerId) => (await tx.select({ objectPath: enrollmentPortfolioFiles.objectPath }).from(enrollmentPortfolioFiles)
    .leftJoin(enrollments, eq(enrollments.id, enrollmentPortfolioFiles.enrollmentId))
    .where(or(eq(enrollmentPortfolioFiles.userId, learnerId), eq(enrollments.userId, learnerId))))
    .map((row) => ({ store: "portfolio" as const, objectPath: row.objectPath })),
  learnerDirectory: learningLearnerDirectory,
};

export const handler = erasureHandler("learning", plan);
