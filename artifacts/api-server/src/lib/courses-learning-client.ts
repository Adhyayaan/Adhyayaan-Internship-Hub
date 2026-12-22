import { learningV1 } from "@workspace/contracts";
import { rpc } from "./rpc/client";
import type { StudyEnrollment } from "./study-access";

/** Courses' questions to Learning, asked live: they decide who may read or edit a course book. */
const enrollmentsService = () => rpc("courses", "learning", learningV1.EnrollmentService);

export async function studyEnrollmentFromLearning(learnerId: string, courseId: string): Promise<StudyEnrollment> {
  if (!courseId) return null;
  const { enrollments } = await enrollmentsService().listEnrollments({ learnerIds: [learnerId], courseId });
  const enrollment = enrollments[0];
  return enrollment ? { guideId: enrollment.guideId || null } : null;
}

/** The courses a guide covers (the pool) and the enrolments assigned to them, for the guide's book editor. */
export async function guideCoverage(guideId: string) {
  const [pools, assigned] = await Promise.all([
    rpc("courses", "learning", learningV1.GuidePoolService).listGuidePools({ guideIds: [guideId] }),
    enrollmentsService().listEnrollments({ guideId }),
  ]);
  return {
    supportedCourseIds: pools.pools.find((pool) => pool.guideId === guideId)?.supportedCourseIds ?? [],
    assignments: assigned.enrollments.map((row) => ({ courseId: row.courseId, userId: row.learnerId })),
  };
}

export async function guideHasCourse(guideId: string, courseId: string) {
  const { supportedCourseIds, assignments } = await guideCoverage(guideId);
  return supportedCourseIds.includes(courseId) || assignments.some((row) => row.courseId === courseId);
}

/** The learner's reading progress and study checks in a course, shown inside the book. */
export async function studyRecordsFromLearning(learnerId: string, courseId: string) {
  const reply = await rpc("courses", "learning", learningV1.LearnerRecordsService).getStudyRecords({ learnerId, courseId });
  return {
    progress: reply.progress.map((row) => ({ userId: learnerId, courseId, ...row })),
    teaching: reply.teaching.map((row) => ({ userId: learnerId, courseId, ...row })),
  };
}
