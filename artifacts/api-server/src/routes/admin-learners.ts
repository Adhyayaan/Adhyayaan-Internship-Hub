import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, avg, count, desc, eq, ilike, isNotNull, isNull, or, sql, sum, type SQLWrapper } from "drizzle-orm";
import { adminReportAccess, db, enrollments, learningLearnerDirectory as learners, practiceAttempts, studyProgress, studyTeaching, workLogs } from "@workspace/db";
import {
  GetAdminLearnerParams, GetAdminLearnerResponse, GetAdminLearningReportParams,
  ListAdminLearnersQueryParams, ListAdminLearnersResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { reportSummaries, savedReport } from "../lib/assessment";
import { findCourse } from "../lib/catalog";
import { userEnrollments } from "../lib/learning";

// Learning serves the admin's student pages: the records are its own; names come from its learner directory.
const router: IRouter = Router();
router.use("/admin/learners", requireAdmin);

const pageSize = 20;
const students = and(eq(learners.role, "student"), eq(learners.erased, false))!;
const fields = {
  id: learners.id, name: learners.name, email: learners.email,
  college: learners.college, discipline: learners.discipline,
  createdAt: learners.createdAt, assessmentCompletedAt: learners.assessmentCompletedAt,
};
const view = (row: { createdAt: Date; assessmentCompletedAt: Date | null } & Record<string, unknown>) => ({
  ...row, createdAt: row.createdAt.toISOString(), assessmentCompletedAt: row.assessmentCompletedAt?.toISOString() ?? null,
});

/** One sort key in either direction, with empty values always last. */
const ordered = (expr: SQLWrapper, dir: "asc" | "desc") =>
  dir === "asc" ? sql`${expr} asc nulls last` : sql`${expr} desc nulls last`;

router.get("/admin/learners", async (req, res): Promise<void> => {
  const parsed = ListAdminLearnersQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check your search or page number." }); return; }
  const { search, assessment, sort = "joined", page = 1 } = parsed.data;
  const dir = parsed.data.dir ?? (sort === "name" || sort === "college" ? "asc" : "desc");
  const term = `%${(search ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  const matches = and(students,
    term !== "%%" ? or(ilike(learners.name, term), ilike(learners.email, term), ilike(learners.college, term), ilike(learners.discipline, term)) : undefined,
    assessment === "completed" ? isNotNull(learners.assessmentCompletedAt) : assessment === "pending" ? isNull(learners.assessmentCompletedAt) : undefined);
  const [rows, matchCount, [totals], [enrollmentTotal]] = await Promise.all([
    db.select({ ...fields, enrollmentCount: db.$count(enrollments, eq(enrollments.userId, learners.id)) })
      .from(learners).where(matches)
      .orderBy(ordered(({
        joined: learners.createdAt,
        name: sql`lower(${learners.name})`,
        college: sql`lower(nullif(${learners.college}, ''))`,
        courses: db.$count(enrollments, eq(enrollments.userId, learners.id)),
        report: learners.assessmentCompletedAt,
      })[sort], dir), desc(learners.createdAt), learners.id)
      .limit(pageSize).offset((page - 1) * pageSize),
    db.$count(learners, matches),
    db.select({ learnerCount: count(), completedCount: count(learners.assessmentCompletedAt) }).from(learners).where(students),
    db.select({ enrollmentCount: count() }).from(enrollments).innerJoin(learners, eq(learners.id, enrollments.userId)).where(students),
  ]);
  res.json(ListAdminLearnersResponse.parse({ students: rows.map(view), page, pageSize, matchCount, ...totals!, ...enrollmentTotal! }));
});

router.get("/admin/learners/:id", async (req, res): Promise<void> => {
  const params = GetAdminLearnerParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Student not found." }); return; }
  const { id } = params.data;
  const [student] = await db.select(fields).from(learners).where(and(students, eq(learners.id, id))).limit(1);
  if (!student) { res.status(404).json({ error: "Student not found." }); return; }
  const [registered, hours, practice, reading, checks, reports, views, daily] = await Promise.all([
    db.select({ id: enrollments.id, courseId: enrollments.courseId, hours: enrollments.hours, completedModules: enrollments.completedModules, status: enrollments.status, createdAt: enrollments.createdAt })
      .from(enrollments).where(eq(enrollments.userId, id)).orderBy(desc(enrollments.createdAt)),
    db.select({ enrollmentId: workLogs.enrollmentId, total: sum(workLogs.hours), last: sql<string | null>`max(${workLogs.date})::text` }).from(workLogs)
      .where(eq(workLogs.userId, id)).groupBy(workLogs.enrollmentId),
    db.select({
      courseId: practiceAttempts.courseId,
      total: count(),
      average: avg(sql`100.0 * ${practiceAttempts.score} / nullif(jsonb_array_length(${practiceAttempts.questions}), 0)`),
    }).from(practiceAttempts)
      .where(and(eq(practiceAttempts.userId, id), isNotNull(practiceAttempts.score))).groupBy(practiceAttempts.courseId),
    db.select({ courseId: studyProgress.courseId, total: count() }).from(studyProgress)
      .where(and(eq(studyProgress.userId, id), eq(studyProgress.read, true))).groupBy(studyProgress.courseId),
    db.select({ courseId: studyTeaching.courseId, total: count(), secure: sql<number>`count(*) filter (where ${studyTeaching.verdict} = 'secure')`.mapWith(Number) })
      .from(studyTeaching).where(eq(studyTeaching.userId, id)).groupBy(studyTeaching.courseId),
    reportSummaries(id),
    // Pacing and guide come from the learner's own view; an archived course has no plan, so fall back to none.
    userEnrollments(id).catch(() => [] as Awaited<ReturnType<typeof userEnrollments>>),
    db.select({ date: sql<string>`${workLogs.date}::text`, hours: sum(workLogs.hours) }).from(workLogs)
      .where(and(eq(workLogs.userId, id), sql`${workLogs.date} > current_date - 84`)).groupBy(workLogs.date).orderBy(workLogs.date),
  ]);
  const viewById = new Map(views.map((view) => [view.id, view]));
  const courses = registered.map(enrollment => {
    const course = findCourse(enrollment.courseId);
    const modules = course?.modules.filter(m => enrollment.hours === 60 ? m.hours60 > 0 : m.hours120 > 0 || m.hours60 > 0) ?? [];
    const performance = practice.find(x => x.courseId === enrollment.courseId);
    const feedback = checks.find(x => x.courseId === enrollment.courseId);
    const view = viewById.get(enrollment.id);
    const schedule = new Map((view?.pacing.moduleSchedule ?? []).map((m) => [m.moduleId, m.endDate]));
    const logs = hours.find(x => x.enrollmentId === enrollment.id);
    return {
      enrollmentId: enrollment.id,
      enrolledAt: enrollment.createdAt.toISOString(),
      guideName: view?.assignedGuide?.name ?? null,
      lastLogDate: logs?.last ?? null,
      pacing: view?.pacing ?? null,
      modules: modules.map((m) => ({ id: m.id, title: m.title, done: enrollment.completedModules.includes(m.id), endDate: schedule.get(m.id) ?? null })),
      courseId: enrollment.courseId, title: course?.title ?? `Archived course ${enrollment.courseId}`,
      completedModules: course ? modules.filter(m => enrollment.completedModules.includes(m.id)).length : enrollment.completedModules.length,
      totalModules: course ? modules.length : enrollment.completedModules.length,
      loggedHours: Number(hours.find(x => x.enrollmentId === enrollment.id)?.total ?? 0),
      targetHours: enrollment.hours, projectStatus: enrollment.status,
      practiceCount: performance?.total ?? 0, practiceAverage: performance?.average == null ? null : Number(performance.average),
      lessonsRead: reading.find(x => x.courseId === enrollment.courseId)?.total ?? 0,
      studyChecks: feedback?.total ?? 0, secureChecks: feedback?.secure ?? 0,
    };
  });
  res.json(GetAdminLearnerResponse.parse({
    student: view({ ...student, enrollmentCount: registered.length }), courses, reports,
    dailyHours: daily.map((row) => ({ date: row.date, hours: Number(row.hours ?? 0) })),
  }));
});

router.get("/admin/learners/:id/reports/:reportId", async (req, res): Promise<void> => {
  const params = GetAdminLearningReportParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Report not found." }); return; }
  const { id, reportId } = params.data;
  const [student] = await db.select({ id: learners.id }).from(learners).where(and(students, eq(learners.id, id))).limit(1);
  const report = student ? await savedReport(id, reportId) : null;
  if (!report) { res.status(404).json({ error: "Report not found." }); return; }
  await db.insert(adminReportAccess).values({ id: randomUUID(), adminId: req.learner!.id, learnerId: id, reportId: report.id });
  res.json(report);
});

export default router;
