import type { NextFunction, Request, RequestHandler, Response } from "express";

/** The learner's enrolment in the course, as its owner (Learning) reports it now; null when not enrolled. */
export type StudyEnrollment = { guideId: string | null } | null;
export type StudyEnrollmentLookup = (learnerId: string, courseId: string) => Promise<StudyEnrollment>;

/**
 * Lessons open to Superadmins and to students enrolled in the course once a guide is assigned; everyone else
 * gets the preview. Sets res.locals.studyGuideId (whose edition the learner reads). Shared by Learning (reads its
 * own enrolments) and Courses (asks Learning live). If the lookup fails, access is refused (503), never guessed.
 */
export function studyAccess(lookup: StudyEnrollmentLookup): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const learner = req.learner;
    if (!learner) { res.status(401).json({ error: "Sign in to read the study book." }); return; }
    if (learner.role === "superadmin") { next(); return; }
    if (learner.role !== "student") { res.status(403).json({ error: "Student or Superadmin access is required." }); return; }
    let enrollment: StudyEnrollment;
    try {
      enrollment = await lookup(learner.id, String(req.params.courseId ?? ""));
    } catch (error) {
      req.log.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not check study-book access");
      res.status(503).json({ error: "Study books are unavailable right now. Try again shortly." });
      return;
    }
    if (!enrollment) { res.status(403).json({ error: "Enroll in this internship to read its study book." }); return; }
    if (!enrollment.guideId) { res.status(403).json({ error: "The study book opens once a guide is assigned to your internship." }); return; }
    res.locals.studyGuideId = enrollment.guideId;
    next();
  };
}
