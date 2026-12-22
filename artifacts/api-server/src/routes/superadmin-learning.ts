import { Router, type IRouter } from "express";
import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { adminReportAccess, assessmentAttempts, db, enrollments, guideReportAccess, learningLearnerDirectory, workLogs } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import { GetSuperadminAnalyticsResponse, ListSuperadminEnrollmentsQueryParams, ListSuperadminEnrollmentsResponse } from "@workspace/api-zod";
import { courses, findCourse } from "../lib/catalog";
import { requireSuperadmin } from "../lib/auth";
import { rpc } from "../lib/rpc/client";

// Learning's Superadmin pages: its own records, with names and roles from its learner directory (erased accounts left out).
const learners = alias(learningLearnerDirectory, "learner");
const live = eq(learners.erased, false);

const router: IRouter = Router();
router.use(["/superadmin/enrollments", "/superadmin/analytics"], requireSuperadmin);

const pageSize = 25;

const QUIET_DAYS = 14;
const DAY_MS = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;
const activeEnrollment = ne(enrollments.status, "completed");

/** Modules done and in the plan for one enrolment, following the 60- or 120-hour plan of its course. */
function moduleProgress(courseId: string, hours: number, completedModules: unknown) {
  const course = findCourse(courseId);
  const completed = Array.isArray(completedModules) ? completedModules as string[] : [];
  if (!course) return { title: `Archived course ${courseId}`, done: completed.length, total: completed.length };
  const modules = course.modules.filter((module) => hours === 60 ? module.hours60 > 0 : module.hours120 > 0 || module.hours60 > 0);
  return { title: course.title, done: modules.filter((module) => completed.includes(module.id)).length, total: modules.length };
}

/** Active, older than the quiet window, and no logbook entry inside it. */
function isQuiet(status: string, createdAt: Date, lastLogDate: string | null, today = new Date()) {
  if (status === "completed") return false;
  const cutoff = isoDay(new Date(today.getTime() - (QUIET_DAYS - 1) * DAY_MS));
  if (createdAt.getTime() > today.getTime() - QUIET_DAYS * DAY_MS) return false;
  return !lastLogDate || lastLogDate < cutoff;
}

router.get("/superadmin/enrollments", async (req, res): Promise<void> => {
  const parsed = ListSuperadminEnrollmentsQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the search or page number." }); return; }
  const page = parsed.data.page ?? 1;
  const stateFilter = parsed.data.filter ?? "all";
  const pageSize = 25;
  const term = (parsed.data.search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const guideLearners = alias(learningLearnerDirectory, "assigned_guide");
  const titleMatches = term
    ? courses.filter((course) => course.title.toLowerCase().includes(term.toLowerCase())).map((course) => course.id)
    : [];
  const searchFilters = [
    ilike(learners.name, `%${term}%`),
    ilike(learners.email, `%${term}%`),
    ilike(guideLearners.name, `%${term}%`),
    ilike(enrollments.courseId, `%${term}%`),
    ...(titleMatches.length ? [inArray(enrollments.courseId, titleMatches)] : []),
  ];
  const stateCondition = stateFilter === "active" ? activeEnrollment
    : stateFilter === "completed" ? eq(enrollments.status, "completed")
      : stateFilter === "unassigned" ? and(activeEnrollment, isNull(enrollments.guideId))
        : stateFilter === "quiet" ? and(
          activeEnrollment,
          sql`${enrollments.createdAt} <= now() - make_interval(days => ${QUIET_DAYS})`,
          sql`not exists (select 1 from ${workLogs} where ${workLogs.enrollmentId} = ${enrollments.id} and ${workLogs.date} > current_date - ${QUIET_DAYS})`,
        )
          : undefined;
  const filters = and(eq(learners.role, "student"), live, term ? or(...searchFilters) : undefined, stateCondition);
  const [total, studentsPage, summaryRows] = await Promise.all([
    db.select({ total: sql<number>`count(distinct ${learners.id})`.mapWith(Number) }).from(enrollments)
      .innerJoin(learners, eq(learners.id, enrollments.userId))
      .leftJoin(guideLearners, eq(guideLearners.id, enrollments.guideId))
      .where(filters),
    db.selectDistinct({
      studentId: learners.id,
      studentName: learners.name,
      studentEmail: learners.email,
      college: learners.college,
      discipline: learners.discipline,
    }).from(enrollments)
      .innerJoin(learners, eq(learners.id, enrollments.userId))
      .leftJoin(guideLearners, eq(guideLearners.id, enrollments.guideId))
      .where(filters)
      .orderBy(learners.name, learners.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({
      id: enrollments.id,
      userId: enrollments.userId,
      courseId: enrollments.courseId,
      hours: enrollments.hours,
      completedModules: enrollments.completedModules,
      status: enrollments.status,
      guideId: enrollments.guideId,
      createdAt: enrollments.createdAt,
      loggedHours: sql<number>`coalesce((select sum(${workLogs.hours}) from ${workLogs} where ${workLogs.enrollmentId} = ${enrollments.id}), 0)`.mapWith(Number),
      lastLogDate: sql<string | null>`(select max(${workLogs.date})::text from ${workLogs} where ${workLogs.enrollmentId} = ${enrollments.id})`,
    }).from(enrollments)
      .innerJoin(learners, eq(learners.id, enrollments.userId))
      .where(and(eq(learners.role, "student"), live)),
  ]);
  const studentIds = studentsPage.map((student) => student.studentId);
  const rows = studentIds.length
    ? await db.select({
      enrollmentId: enrollments.id,
      studentId: learners.id,
      courseId: enrollments.courseId,
      guideName: guideLearners.name,
      hours: enrollments.hours,
      completedModules: enrollments.completedModules,
      status: enrollments.status,
      createdAt: enrollments.createdAt,
    }).from(enrollments)
      .innerJoin(learners, eq(learners.id, enrollments.userId))
      .leftJoin(guideLearners, eq(guideLearners.id, enrollments.guideId))
      .where(inArray(enrollments.userId, studentIds))
      .orderBy(learners.name, desc(enrollments.createdAt))
    : [];
  const enrollmentIds = rows.map((row) => row.enrollmentId);
  const logTotals = enrollmentIds.length
    ? await db.select({ enrollmentId: workLogs.enrollmentId, total: sum(workLogs.hours), last: sql<string | null>`max(${workLogs.date})::text` })
      .from(workLogs).where(inArray(workLogs.enrollmentId, enrollmentIds)).groupBy(workLogs.enrollmentId)
    : [];
  const hoursByEnrollment = new Map(logTotals.map((row) => [row.enrollmentId, Number(row.total ?? 0)]));
  const lastLogByEnrollment = new Map(logTotals.map((row) => [row.enrollmentId, row.last]));
  const studentRows = studentsPage.map((student) => ({
    ...student,
    enrollments: rows.filter((row) => row.studentId === student.studentId).map((row) => {
      const progress = moduleProgress(row.courseId, row.hours, row.completedModules);
      return {
        enrollmentId: row.enrollmentId,
        courseId: row.courseId,
        courseTitle: progress.title,
        guideName: row.guideName,
        hours: row.hours,
        completedModules: progress.done,
        totalModules: progress.total,
        loggedHours: hoursByEnrollment.get(row.enrollmentId) ?? 0,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        lastLogDate: lastLogByEnrollment.get(row.enrollmentId) ?? null,
      };
    }),
  }));

  // Platform-wide totals for the summary band: independent of the search, filter and page.
  const today = new Date();
  const share = (row: (typeof summaryRows)[number]) => {
    const progress = moduleProgress(row.courseId, row.hours, row.completedModules);
    return progress.total ? (progress.done / progress.total) * 100 : 0;
  };
  const mean = (values: number[]) => values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : 0;
  const byCourse = new Map<string, (typeof summaryRows)>();
  for (const row of summaryRows) byCourse.set(row.courseId, [...(byCourse.get(row.courseId) ?? []), row]);
  const summary = {
    studentCount: new Set(summaryRows.map((row) => row.userId)).size,
    enrollmentCount: summaryRows.length,
    activeCount: summaryRows.filter((row) => row.status !== "completed").length,
    completedCount: summaryRows.filter((row) => row.status === "completed").length,
    unassignedCount: summaryRows.filter((row) => row.status !== "completed" && !row.guideId).length,
    quietCount: summaryRows.filter((row) => isQuiet(row.status, row.createdAt, row.lastLogDate, today)).length,
    averageModuleCompletion: mean(summaryRows.map(share)),
    loggedHours: round1(summaryRows.reduce((total, row) => total + row.loggedHours, 0)),
    courses: [...byCourse.entries()].map(([courseId, list]) => ({
      courseId,
      title: moduleProgress(courseId, 60, []).title,
      activeCount: list.filter((row) => row.status !== "completed").length,
      completedCount: list.filter((row) => row.status === "completed").length,
      averageModuleCompletion: mean(list.map(share)),
    })).sort((a, b) => (b.activeCount + b.completedCount) - (a.activeCount + a.completedCount) || a.title.localeCompare(b.title)),
  };
  res.json(ListSuperadminEnrollmentsResponse.parse({
    students: studentRows,
    page,
    pageSize,
    matchCount: total[0]?.total ?? 0,
    summary,
  }));
});

const TREND_WEEKS = 12;
/** Monday 00:00 UTC of the week holding the date, matching Postgres date_trunc('week'). */
function mondayUtc(d: Date) {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
}

router.get("/superadmin/analytics", async (_req, res): Promise<void> => {
  const TREND_START = isoDay(new Date(mondayUtc(new Date()).getTime() - (TREND_WEEKS - 1) * 7 * DAY_MS));
  const [
    [accountTotals],
    [enrollmentTotals],
    [hours],
    [reports],
    [adminViews],
    [guideViews],
    courseRows,
    auditRows,
    studentWeeks,
    enrollmentWeeks,
    logWeeks,
    [recentLearners],
  ] = await Promise.all([
    db.select({
      totalAccounts: count(),
      studentCount: sql<number>`count(*) filter (where ${learners.role} = 'student')`.mapWith(Number),
      adminCount: sql<number>`count(*) filter (where ${learners.role} = 'admin')`.mapWith(Number),
      guideCount: sql<number>`count(*) filter (where ${learners.role} = 'guide')`.mapWith(Number),
      superadminCount: sql<number>`count(*) filter (where ${learners.role} = 'superadmin')`.mapWith(Number),
    }).from(learners).where(live),
    db.select({
      enrollmentCount: count(),
      activeEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
      completedEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} = 'completed')`.mapWith(Number),
    }).from(enrollments),
    db.select({ total: sum(workLogs.hours) }).from(workLogs),
    db.select({ total: count() }).from(assessmentAttempts).where(isNotNull(assessmentAttempts.report)),
    db.select({ total: count() }).from(adminReportAccess),
    db.select({ total: count() }).from(guideReportAccess),
    db.select({
      courseId: enrollments.courseId,
      enrollmentCount: count(),
      activeEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
      completedEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} = 'completed')`.mapWith(Number),
      unassignedActiveCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed' and ${enrollments.guideId} is null)`.mapWith(Number),
      loggedHours: sql<number>`coalesce(sum((select sum(${workLogs.hours}) from ${workLogs} where ${workLogs.enrollmentId} = ${enrollments.id})), 0)`.mapWith(Number),
    }).from(enrollments).groupBy(enrollments.courseId).orderBy(desc(count()), enrollments.courseId),
    rpc("learning", "identity", identityV1.IdentityService).listRoleChanges({ limit: 12 }).then((reply) => reply.changes),
    db.select({ week: sql<string>`date_trunc('week', ${learners.createdAt})::date::text`, total: count() })
      .from(learners).where(and(eq(learners.role, "student"), live, sql`${learners.createdAt} >= ${TREND_START}`)).groupBy(sql`1`),
    db.select({ week: sql<string>`date_trunc('week', ${enrollments.createdAt})::date::text`, total: count() })
      .from(enrollments).where(sql`${enrollments.createdAt} >= ${TREND_START}`).groupBy(sql`1`),
    db.select({
      week: sql<string>`date_trunc('week', ${workLogs.date})::date::text`,
      hours: sum(workLogs.hours),
      learners: sql<number>`count(distinct ${workLogs.userId})`.mapWith(Number),
    }).from(workLogs).where(sql`${workLogs.date} >= ${TREND_START}::date`).groupBy(sql`1`),
    db.select({ total: sql<number>`count(distinct ${workLogs.userId})`.mapWith(Number) })
      .from(workLogs).where(sql`${workLogs.date} > current_date - 7`),
  ]);
  const thisMonday = mondayUtc(new Date()).getTime();
  const weeks = Array.from({ length: TREND_WEEKS }, (_, i) => isoDay(new Date(thisMonday - (TREND_WEEKS - 1 - i) * 7 * DAY_MS)));
  const at = <T extends { week: string }>(list: T[], week: string) => list.find((row) => row.week === week);

  res.json(GetSuperadminAnalyticsResponse.parse({
    ...accountTotals,
    ...enrollmentTotals,
    loggedPracticalHours: Number(hours?.total ?? 0),
    savedReportCount: reports?.total ?? 0,
    adminReportViews: adminViews?.total ?? 0,
    guideReportViews: guideViews?.total ?? 0,
    courseTotals: courseRows.map((row) => ({
      courseId: row.courseId,
      title: findCourse(row.courseId)?.title ?? `Archived course ${row.courseId}`,
      enrollmentCount: row.enrollmentCount,
      activeEnrollmentCount: row.activeEnrollmentCount,
      completedEnrollmentCount: row.completedEnrollmentCount,
      unassignedActiveCount: row.unassignedActiveCount,
      loggedHours: round1(row.loggedHours),
    })),
    unassignedActiveEnrollmentCount: courseRows.reduce((total, row) => total + row.unassignedActiveCount, 0),
    activeLearnersLast7Days: recentLearners?.total ?? 0,
    weeklyTrend: weeks.map((week) => ({
      weekStart: week,
      newStudents: at(studentWeeks, week)?.total ?? 0,
      newEnrollments: at(enrollmentWeeks, week)?.total ?? 0,
      loggedHours: round1(Number(at(logWeeks, week)?.hours ?? 0)),
      activeLearners: at(logWeeks, week)?.learners ?? 0,
    })),
    recentRoleChanges: auditRows.map((row) => ({
      id: row.id,
      actorName: row.actorName || null,
      targetName: row.targetName || null,
      previousRole: row.previousRole,
      newRole: row.newRole,
      createdAt: new Date(row.createdAt),
    })),
  }));
});


export default router;
