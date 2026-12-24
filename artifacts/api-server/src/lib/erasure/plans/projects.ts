import { eq, inArray, or, sql } from "drizzle-orm";
import { guideProjectAssignments, guideProjectSubmissionFiles, guideProjectSubmissions, guideProjectTargets, projectsEnrollmentDirectory, projectsLearnerDirectory } from "@workspace/db";
import { del, directoryEnrollments, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Projects (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  enrollmentsOf: directoryEnrollments(projectsEnrollmentDirectory),
  byEnrollment: [{ table: guideProjectTargets, column: guideProjectTargets.enrollmentId }],
  rules: [
    del(guideProjectAssignments, guideProjectAssignments.guideId), del(guideProjectTargets, guideProjectTargets.userId),
    del(guideProjectSubmissionFiles, guideProjectSubmissionFiles.uploadedBy),
  ],
  files: async (tx, learnerId, enrollmentIds) => {
    const targets = tx.select({ id: guideProjectTargets.id }).from(guideProjectTargets)
      .leftJoin(guideProjectAssignments, eq(guideProjectAssignments.id, guideProjectTargets.assignmentId))
      .where(or(
        eq(guideProjectTargets.userId, learnerId), eq(guideProjectAssignments.guideId, learnerId),
        enrollmentIds.length ? inArray(guideProjectTargets.enrollmentId, enrollmentIds) : sql`false`,
      ));
    const rows = await tx.select({ objectPath: guideProjectSubmissionFiles.objectPath }).from(guideProjectSubmissionFiles)
      .leftJoin(guideProjectSubmissions, eq(guideProjectSubmissions.id, guideProjectSubmissionFiles.submissionId))
      .where(or(eq(guideProjectSubmissionFiles.uploadedBy, learnerId), inArray(guideProjectSubmissions.targetId, targets)));
    return rows.map((row) => ({ store: "projects" as const, objectPath: row.objectPath }));
  },
  learnerDirectory: projectsLearnerDirectory,
  enrollmentDirectory: projectsEnrollmentDirectory,
};

export const handler = erasureHandler("projects", plan);
