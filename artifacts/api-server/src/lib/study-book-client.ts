import { and, eq } from "drizzle-orm";
import { coursesV1 } from "@workspace/contracts";
import { db, enrollments, type StudyBookModuleContent } from "@workspace/db";
import { findCourse } from "./catalog";
import { rpc } from "./rpc/client";
import { studyAccess } from "./study-access";

/** Learning's side of the study books: its own enrolments decide access; the book itself is Courses'. */
export const requireStudyAccess = studyAccess(async (learnerId, courseId) => {
  const [enrollment] = await db.select({ guideId: enrollments.guideId }).from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, learnerId))).limit(1);
  return enrollment ?? null;
});

const languageCodePattern = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]+)*$/;
const books = () => rpc("learning", "courses", coursesV1.StudyBookService);

/** One module of the edition the learner reads (their guide's, else the shared one), or null. */
export async function studyModuleFromCourses(courseId: string, guideId: string, languageCode: string, moduleId: string) {
  if (!findCourse(courseId) || !languageCodePattern.test(languageCode)) return null;
  const reply = await books().getStudyModule({ courseId, guideId, languageCode, moduleId });
  if (!reply.found) return null;
  return { courseId, course: findCourse(courseId)!, module: reply.moduleJson ? JSON.parse(reply.moduleJson) as StudyBookModuleContent : null };
}

export async function lessonExistsInCourses(courseId: string, guideId: string, lessonId: string) {
  return (await books().lessonExists({ courseId, guideId, lessonId })).exists;
}
