import { Router, type IRouter } from "express";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { db, enrollments, internshipGuides, learningLearnerDirectory, studyTeaching } from "@workspace/db";
import { GetGuideSupportReviewQueryParams, GetGuideSupportReviewResponse } from "@workspace/api-zod";
import { requireGuide } from "../lib/auth";
import { courses, findCourse } from "../lib/catalog";
import { enrollmentViews } from "../lib/learning";
import { supportReviewSignals } from "../lib/support-review";

// Learning serves the guide's support review: pacing and study checks are its records.
const router: IRouter = Router();
const REVIEW_PAGE = 20;

router.get("/guide/support-review", requireGuide, async (req, res): Promise<void> => {
  const parsed = GetGuideSupportReviewQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a supported course." });
    return;
  }
  const user = req.learner!;
  const [guide] = await db.select({ supportedCourseIds: internshipGuides.supportedCourseIds })
    .from(internshipGuides).where(eq(internshipGuides.userId, user.id)).limit(1);
  if (!guide) {
    res.status(403).json({ error: "Your guide account is not set up yet." });
    return;
  }
  const allAssignments = await db.select().from(enrollments)
    .where(eq(enrollments.guideId, user.id))
    .orderBy(asc(enrollments.createdAt));
  const supportedIds = new Set([
    ...(Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : []),
    ...allAssignments.map((row) => row.courseId),
  ]);
  const supportedCourses = courses.filter((course) => supportedIds.has(course.id))
    .map(({ id, title }) => ({ id, title }));
  if (parsed.data.courseId && !supportedIds.has(parsed.data.courseId)) {
    res.status(400).json({ error: "That course is not in your guide coverage." });
    return;
  }
  const selectedCourseId = parsed.data.courseId ?? allAssignments[0]?.courseId ?? supportedCourses[0]?.id ?? null;
  if (!selectedCourseId) {
    res.set("Cache-Control", "private, no-store");
    res.json(GetGuideSupportReviewResponse.parse({
      supportedCourses,
      selectedCourseId: null,
      learners: [],
      ...(parsed.data.page && { page: parsed.data.page, pageSize: REVIEW_PAGE, total: 0, reviewCount: 0 }),
    }));
    return;
  }
  if (!supportedIds.has(selectedCourseId)) {
    res.status(400).json({ error: "That course is not in your guide coverage." });
    return;
  }
  const assignments = allAssignments.filter((row) => row.courseId === selectedCourseId);
  const course = findCourse(selectedCourseId);
  if (!course) {
    res.status(400).json({ error: "That course is not available." });
    return;
  }
  if (!assignments.length) {
    res.set("Cache-Control", "private, no-store");
    res.json(GetGuideSupportReviewResponse.parse({
      supportedCourses,
      selectedCourseId,
      learners: [],
      ...(parsed.data.page && { page: parsed.data.page, pageSize: REVIEW_PAGE, total: 0, reviewCount: 0 }),
    }));
    return;
  }

  const learnerIds = [...new Set(assignments.map((row) => row.userId))];
  const [learnerRows, checkRows, pacingViews] = await Promise.all([
    db.select({
      id: learningLearnerDirectory.id,
      name: learningLearnerDirectory.name,
      email: learningLearnerDirectory.email,
    }).from(learningLearnerDirectory).where(and(inArray(learningLearnerDirectory.id, learnerIds), eq(learningLearnerDirectory.erased, false))),
    db.select({
      userId: studyTeaching.userId,
      total: count(),
      secure: sql<number>`count(*) filter (where ${studyTeaching.verdict} = 'secure')`.mapWith(Number),
    }).from(studyTeaching)
      .where(and(inArray(studyTeaching.userId, learnerIds), eq(studyTeaching.courseId, course.id)))
      .groupBy(studyTeaching.userId),
    enrollmentViews(assignments, []),
  ]);
  const learnersById = new Map(learnerRows.map((row) => [row.id, row]));
  const checksById = new Map(checkRows.map((row) => [row.userId, row]));
  const learnersForReview = assignments.flatMap((assignment, index) => {
    const learner = learnersById.get(assignment.userId);
    const pacing = pacingViews[index]?.pacing;
    if (!learner || !pacing) return [];
    const check = checksById.get(assignment.userId);
    const signals = supportReviewSignals({
      courseStatus: assignment.status,
      paceStatus: pacing.status,
      deltaDays: pacing.deltaDays,
      studyChecks: Number(check?.total ?? 0),
      secureChecks: Number(check?.secure ?? 0),
    });
    return [{
      id: learner.id,
      name: learner.name,
      email: learner.email,
      enrollmentId: assignment.id,
      courseId: course.id,
      courseTitle: course.title,
      hours: assignment.hours,
      courseStatus: assignment.status,
      completedPercent: pacing.completedPercent,
      expectedPercent: pacing.expectedPercent,
      ...signals,
    }];
  }).sort((a, b) => {
    if (a.needsSupportReview !== b.needsSupportReview) return a.needsSupportReview ? -1 : 1;
    const aSignals = Number(a.pace.triggered) + Number(a.learningChecks.triggered);
    const bSignals = Number(b.pace.triggered) + Number(b.learningChecks.triggered);
    return bSignals - aSignals || a.name.localeCompare(b.name);
  });

  res.set("Cache-Control", "private, no-store");
  // The order comes from computed pacing, so a page is cut after sorting (one guide's learners in one course).
  const term = (parsed.data.search ?? "").trim().toLowerCase();
  const matching = term ? learnersForReview.filter((row) => `${row.name} ${row.email}`.toLowerCase().includes(term)) : learnersForReview;
  const page = parsed.data.page;
  res.json(GetGuideSupportReviewResponse.parse({
    supportedCourses,
    selectedCourseId: course.id,
    learners: page ? matching.slice((page - 1) * REVIEW_PAGE, page * REVIEW_PAGE) : matching,
    ...(page && { page, pageSize: REVIEW_PAGE, total: matching.length, reviewCount: matching.filter((row) => row.needsSupportReview).length }),
  }));
});

export default router;
