import { randomBytes, randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, sum, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  adminReportAccess, assessmentAttempts, db, enrollments, guideReportAccess, internshipGuides,
  learnerSessions, learners, superadminGuidePasswordAudit, superadminRoleAudit, workLogs,
} from "@workspace/db";
import {
  CreateSuperadminGuideBody, CreateSuperadminGuideResponse, GetSuperadminAnalyticsResponse,
  ListSuperadminGuidesQueryParams, ListSuperadminGuidesResponse,
  ListSuperadminEnrollmentsQueryParams, ListSuperadminEnrollmentsResponse,
  ListSuperadminAccountsQueryParams, ListSuperadminAccountsResponse,
  ResetSuperadminGuidePasswordParams, ResetSuperadminGuidePasswordResponse,
  UpdateSuperadminAccountRoleBody, UpdateSuperadminAccountRoleParams, UpdateSuperadminAccountRoleResponse,
} from "@workspace/api-zod";
import { hashPassword } from "../lib/auth";
import { courses, findCourse } from "../lib/catalog";
import { lockGuideAssignmentPool } from "../lib/guide-assignment";
import { requireSuperadmin } from "../lib/auth";
import { notifyUser, notifyUsers, type NotificationDraft } from "../lib/notifications";

import { publishChatSessionRevocation } from "../lib/chat-realtime";

import { publishMentorshipKeys } from "../lib/mentorship-events";

const router: IRouter = Router();
const pageSize = 25;
type UpdatedSuperadminAccount = {
  id: string; name: string; email: string; college: string; discipline: string;
  role: string; createdAt: Date; enrollmentCount: number;
};

router.use("/superadmin", requireSuperadmin);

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
  const guideLearners = alias(learners, "assigned_guide");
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
  const filters = and(eq(learners.role, "student"), term ? or(...searchFilters) : undefined, stateCondition);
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
      .where(eq(learners.role, "student")),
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
    }).from(learners),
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
    db.select({
      id: superadminRoleAudit.id,
      actorId: superadminRoleAudit.actorId,
      targetId: superadminRoleAudit.targetId,
      previousRole: superadminRoleAudit.previousRole,
      newRole: superadminRoleAudit.newRole,
      createdAt: superadminRoleAudit.createdAt,
    }).from(superadminRoleAudit).orderBy(desc(superadminRoleAudit.createdAt)).limit(12),
    db.select({ week: sql<string>`date_trunc('week', ${learners.createdAt})::date::text`, total: count() })
      .from(learners).where(and(eq(learners.role, "student"), sql`${learners.createdAt} >= ${TREND_START}`)).groupBy(sql`1`),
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

  const userIds = [...new Set(auditRows.flatMap((row) => [row.actorId, row.targetId].filter((id): id is string => !!id)))];
  const nameRows = userIds.length
    ? await db.select({ id: learners.id, name: learners.name }).from(learners).where(inArray(learners.id, userIds))
    : [];
  const names = new Map(nameRows.map((row) => [row.id, row.name]));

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
      actorName: row.actorId ? names.get(row.actorId) ?? null : null,
      targetName: row.targetId ? names.get(row.targetId) ?? null : null,
      previousRole: row.previousRole,
      newRole: row.newRole,
      createdAt: row.createdAt,
    })),
  }));
});

router.get("/superadmin/guides", async (req, res): Promise<void> => {
  const parsed = ListSuperadminGuidesQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the guide search or page number." }); return; }
  const { search, page = 1, availability = "all" } = parsed.data;
  const rawTerm = (search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const term = `%${rawTerm}%`;
  const matches = and(
    eq(learners.role, "guide"),
    rawTerm ? or(ilike(learners.name, term), ilike(learners.email, term)) : undefined,
    availability === "available" ? eq(internshipGuides.availableForAssignments, true)
      : availability === "paused" ? sql`coalesce(${internshipGuides.availableForAssignments}, false) = false` : undefined,
  );
  const [rows, matchCount, allGuideRows] = await Promise.all([
    db.select({
      id: learners.id,
      name: learners.name,
      email: learners.email,
      createdAt: learners.createdAt,
      supportedCourseIds: internshipGuides.supportedCourseIds,
      availableForAssignments: internshipGuides.availableForAssignments,
    }).from(learners)
      .leftJoin(internshipGuides, eq(internshipGuides.userId, learners.id))
      .where(matches)
      .orderBy(learners.name, learners.id)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(learners).leftJoin(internshipGuides, eq(internshipGuides.userId, learners.id)).where(matches).then((r) => r[0]?.total ?? 0),
    db.select({
      id: learners.id,
      name: learners.name,
      supportedCourseIds: internshipGuides.supportedCourseIds,
      availableForAssignments: internshipGuides.availableForAssignments,
    }).from(learners)
      .leftJoin(internshipGuides, eq(internshipGuides.userId, learners.id))
      .where(eq(learners.role, "guide")),
  ]);
  const demandRows = await db.select({
    courseId: enrollments.courseId,
    active: count(),
    unassigned: sql<number>`count(*) filter (where ${enrollments.guideId} is null)`.mapWith(Number),
  }).from(enrollments).where(activeEnrollment).groupBy(enrollments.courseId);
  const guideIds = rows.map((row) => row.id);
  const allGuideIds = allGuideRows.map((row) => row.id);
  const courseRows = guideIds.length ? await db.select({
      guideId: enrollments.guideId,
      courseId: enrollments.courseId,
      enrollmentCount: count(),
      activeEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
      completedEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} = 'completed')`.mapWith(Number),
      activeLearnerCount: sql<number>`count(distinct ${enrollments.userId}) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
    }).from(enrollments)
      .where(inArray(enrollments.guideId, guideIds))
      .groupBy(enrollments.guideId, enrollments.courseId) : [];
  const allTotalsRows = allGuideIds.length ? await db.select({
      guideId: enrollments.guideId,
      enrollmentCount: count(),
      activeEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
      completedEnrollmentCount: sql<number>`count(*) filter (where ${enrollments.status} = 'completed')`.mapWith(Number),
      activeLearnerCount: sql<number>`count(distinct ${enrollments.userId}) filter (where ${enrollments.status} <> 'completed')`.mapWith(Number),
    }).from(enrollments)
      .where(inArray(enrollments.guideId, allGuideIds))
      .groupBy(enrollments.guideId) : [];
  const coursesByGuide = new Map<string, typeof courseRows>();
  for (const row of courseRows) {
    if (!row.guideId) continue;
    const current = coursesByGuide.get(row.guideId) ?? [];
    current.push(row);
    coursesByGuide.set(row.guideId, current);
  }
  const totalsByGuide = new Map(allTotalsRows.flatMap((row) => row.guideId ? [[row.guideId, row] as const] : []));
  const guides = rows.map((guide) => {
    const supportedCourseIds = Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : [];
    const supported = new Set(supportedCourseIds);
    const statsByCourse = new Map((coursesByGuide.get(guide.id) ?? []).map((row) => [row.courseId, row]));
    const courseIds = [...new Set([...supportedCourseIds, ...statsByCourse.keys()])];
    const totals = totalsByGuide.get(guide.id);
    return {
      id: guide.id,
      name: guide.name,
      email: guide.email,
      createdAt: guide.createdAt.toISOString(),
      supportedCourseIds,
      availableForAssignments: guide.availableForAssignments ?? false,
      activeLearnerCount: totals?.activeLearnerCount ?? 0,
      enrollmentCount: totals?.enrollmentCount ?? 0,
      activeEnrollmentCount: totals?.activeEnrollmentCount ?? 0,
      completedEnrollmentCount: totals?.completedEnrollmentCount ?? 0,
      courses: courseIds.map((courseId) => {
        const stats = statsByCourse.get(courseId);
        return {
          courseId,
          courseTitle: findCourse(courseId)?.title ?? `Archived internship ${courseId}`,
          isSupported: supported.has(courseId),
          enrollmentCount: stats?.enrollmentCount ?? 0,
          activeEnrollmentCount: stats?.activeEnrollmentCount ?? 0,
          completedEnrollmentCount: stats?.completedEnrollmentCount ?? 0,
          activeLearnerCount: stats?.activeLearnerCount ?? 0,
        };
      }).sort((a, b) => a.courseTitle.localeCompare(b.courseTitle)),
    };
  });
  const allGuidesById = new Map(allGuideRows.map((guide) => [guide.id, guide]));
  const supportedCourseCount = new Set(allGuideRows.flatMap((guide) =>
    Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : [],
  )).size;
  const overview = {
    guideCount: allGuideRows.length,
    availableGuideCount: allGuideRows.filter((guide) => guide.availableForAssignments === true).length,
    unavailableGuideCount: allGuideRows.filter((guide) => guide.availableForAssignments !== true).length,
    supportedCourseCount,
    activeEnrollmentCount: allTotalsRows.reduce((sum, row) => sum + row.activeEnrollmentCount, 0),
    completedEnrollmentCount: allTotalsRows.reduce((sum, row) => sum + row.completedEnrollmentCount, 0),
    topGuidesByActiveEnrolments: allTotalsRows
      .flatMap((row) => {
        const guide = row.guideId ? allGuidesById.get(row.guideId) : undefined;
        return guide && row.activeEnrollmentCount > 0 ? [{
          guideId: guide.id,
          guideName: guide.name,
          availableForAssignments: guide.availableForAssignments ?? false,
          activeLearnerCount: row.activeLearnerCount,
          activeEnrollmentCount: row.activeEnrollmentCount,
          completedEnrollmentCount: row.completedEnrollmentCount,
          enrollmentCount: row.enrollmentCount,
        }] : [];
      })
      .sort((a, b) => b.activeEnrollmentCount - a.activeEnrollmentCount || a.guideName.localeCompare(b.guideName))
      .slice(0, 10),
    unassignedActiveEnrollmentCount: demandRows.reduce((total, row) => total + row.unassigned, 0),
    courseCoverage: [...new Set([
      ...allGuideRows.flatMap((guide) => Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : []),
      ...demandRows.map((row) => row.courseId),
    ])].map((courseId) => {
      const covering = allGuideRows.filter((guide) => Array.isArray(guide.supportedCourseIds) && guide.supportedCourseIds.includes(courseId));
      const demand = demandRows.find((row) => row.courseId === courseId);
      return {
        courseId,
        title: findCourse(courseId)?.title ?? `Archived internship ${courseId}`,
        guideCount: covering.length,
        availableGuideCount: covering.filter((guide) => guide.availableForAssignments === true).length,
        activeEnrollmentCount: demand?.active ?? 0,
        unassignedActiveCount: demand?.unassigned ?? 0,
      };
    }).sort((a, b) => b.activeEnrollmentCount - a.activeEnrollmentCount || a.title.localeCompare(b.title)),
  };
  res.json(ListSuperadminGuidesResponse.parse({ guides, page, pageSize, matchCount, overview }));
});

router.post("/superadmin/guides", async (req, res): Promise<void> => {
  const input = CreateSuperadminGuideBody.safeParse(req.body);
  if (!input.success || input.data.name.trim().length < 2) {
    res.status(400).json({ error: "Enter a name, valid email and at least one supported internship." });
    return;
  }
  const supportedCourseIds = [...new Set(input.data.supportedCourseIds)];
  if (supportedCourseIds.some((courseId) => !findCourse(courseId))) {
    res.status(400).json({ error: "Choose internships from the available course list." });
    return;
  }

  const email = input.data.email.trim().toLowerCase();
  const temporaryPassword = randomBytes(24).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  const userId = randomUUID();
  let emailExists = false;

  try {
    await db.transaction(async (tx) => {
      await lockGuideAssignmentPool(tx);
      const [existing] = await tx.select({ id: learners.id }).from(learners)
        .where(sql`lower(${learners.email}) = ${email}`).limit(1);
      if (existing) { emailExists = true; return; }

      await tx.insert(learners).values({
        id: userId,
        name: input.data.name.trim(),
        email,
        passwordHash,
        mustChangePassword: true,
      });
      await tx.update(learners).set({ role: "guide" }).where(eq(learners.id, userId));
      await tx.insert(internshipGuides).values({
        userId,
        supportedCourseIds,
        availableForAssignments: input.data.availableForAssignments ?? true,
      });
      await tx.insert(superadminRoleAudit).values({
        id: randomUUID(),
        actorId: req.learner!.id,
        targetId: userId,
        previousRole: "student",
        newRole: "guide",
      });
    });
  } catch (error) {
    const failure = error as { code?: string; cause?: { code?: string } };
    if (failure.code === "23505" || failure.cause?.code === "23505") emailExists = true;
    else throw error;
  }
  if (emailExists) { res.status(409).json({ error: "An account with this email already exists." }); return; }

  const superadmins = await db.select({ id: learners.id }).from(learners)
    .where(and(eq(learners.role, "superadmin"), ne(learners.id, req.learner!.id)));
  void Promise.all([
    notifyUser({
      recipientId: userId,
      actorId: req.learner!.id,
      type: "guide_account_ready",
      title: "Your Guide account is ready",
      body: "Sign in with the temporary password shared by your platform administrator, then set a new password.",
      href: "/guide",
      dedupeKey: `guide-account-ready:${userId}`,
    }),
    notifyUsers(superadmins.map(({ id }) => ({
      recipientId: id,
      actorId: req.learner!.id,
      type: "guide_account_created",
      title: "A new Guide account was created",
      body: `${input.data.name.trim()} can now support learners.`,
      href: "/superadmin/guides",
      dedupeKey: `guide-account-created:${userId}`,
    }))),
  ]);

  res.status(201).json(CreateSuperadminGuideResponse.parse({
    guide: {
      id: userId,
      name: input.data.name.trim(),
      email,
      supportedCourseIds,
      availableForAssignments: input.data.availableForAssignments ?? true,
      activeLearners: 0,
    },
    temporaryPassword,
    mustChangePassword: true,
  }));
});

router.post("/superadmin/guides/:id/temporary-password", async (req, res): Promise<void> => {
  const params = ResetSuperadminGuidePasswordParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Choose a valid guide account." });
    return;
  }

  const temporaryPassword = randomBytes(24).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  let guideFound = false;

  await db.transaction(async (tx) => {
    const [guide] = await tx.select({ id: learners.id })
      .from(learners)
      .where(and(eq(learners.id, params.data.id), eq(learners.role, "guide")))
      .for("update")
      .limit(1);
    if (!guide) return;

    guideFound = true;
    await tx.update(learners).set({ passwordHash, mustChangePassword: true })
      .where(eq(learners.id, guide.id));
    await tx.delete(learnerSessions).where(eq(learnerSessions.userId, guide.id));
    await tx.insert(superadminGuidePasswordAudit).values({
      id: randomUUID(),
      actorId: req.learner!.id,
      targetId: guide.id,
    });
  });

  if (!guideFound) {
    res.status(404).json({ error: "Guide account not found." });
    return;
  }
  await publishChatSessionRevocation(params.data.id);
  res.json(ResetSuperadminGuidePasswordResponse.parse({
    temporaryPassword,
    mustChangePassword: true,
  }));
});

/** One sort key in either direction, with empty values always last. */
const ordered = (expr: SQLWrapper, dir: "asc" | "desc") =>
  dir === "asc" ? sql`${expr} asc nulls last` : sql`${expr} desc nulls last`;

router.get("/superadmin/accounts", async (req, res): Promise<void> => {
  const parsed = ListSuperadminAccountsQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the account search, role filter or page number." }); return; }
  const { search, role = "all", sort = "joined", page = 1 } = parsed.data;
  const dir = parsed.data.dir ?? (sort === "name" || sort === "college" ? "asc" : "desc");
  const term = `%${(search ?? "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  const matches = and(
    term !== "%%" ? or(
      ilike(learners.name, term),
      ilike(learners.email, term),
      ilike(learners.college, term),
      ilike(learners.discipline, term),
    ) : undefined,
    role !== "all" ? eq(learners.role, role) : undefined,
  );
  const [rows, matchCount] = await Promise.all([
    db.select({
      id: learners.id,
      name: learners.name,
      email: learners.email,
      college: learners.college,
      discipline: learners.discipline,
      role: learners.role,
      createdAt: learners.createdAt,
      enrollmentCount: db.$count(enrollments, eq(enrollments.userId, learners.id)),
    }).from(learners).where(matches)
      .orderBy(ordered(({
        joined: learners.createdAt,
        name: sql`lower(${learners.name})`,
        college: sql`lower(nullif(${learners.college}, ''))`,
        courses: db.$count(enrollments, eq(enrollments.userId, learners.id)),
        role: sql`case ${learners.role} when 'superadmin' then 4 when 'admin' then 3 when 'guide' then 2 else 1 end`,
      })[sort], dir), desc(learners.createdAt), learners.id)
      .limit(pageSize).offset((page - 1) * pageSize),
    db.$count(learners, matches),
  ]);
  res.json(ListSuperadminAccountsResponse.parse({ accounts: rows, page, pageSize, matchCount }));
});

router.patch("/superadmin/accounts/:id/role", async (req, res): Promise<void> => {
  const params = UpdateSuperadminAccountRoleParams.safeParse(req.params);
  const input = UpdateSuperadminAccountRoleBody.safeParse(req.body);
  if (!params.success || !input.success) {
    res.status(400).json({ error: "Choose a valid account and role." });
    return;
  }
  if (params.data.id === req.learner!.id) {
    res.status(409).json({ error: "You cannot change your own Superadmin role." });
    return;
  }

  let result: UpdatedSuperadminAccount | null = null;
  let failure: "not_found" | "last_superadmin" | null = null;
  let previousRole: string | null = null;
  let detachedEnrollments: { id: string; userId: string; courseId: string }[] = [];

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('adhyayaan-superadmin-role-changes'))`);
    const [target] = await tx.select({
      id: learners.id,
      name: learners.name,
      email: learners.email,
      college: learners.college,
      discipline: learners.discipline,
      role: learners.role,
      createdAt: learners.createdAt,
    }).from(learners).where(eq(learners.id, params.data.id)).limit(1);
    if (!target) { failure = "not_found"; return; }
    previousRole = target.role;

    const nextRole = input.data.role;
    if (target.role === "superadmin" && nextRole !== "superadmin") {
      const [superadminTotal] = await tx.select({ total: count() }).from(learners).where(eq(learners.role, "superadmin"));
      if ((superadminTotal?.total ?? 0) <= 1) { failure = "last_superadmin"; return; }
    }

    if (target.role !== nextRole) {
      if (target.role === "guide") {
        await lockGuideAssignmentPool(tx);
        detachedEnrollments = await tx.select({
          id: enrollments.id,
          userId: enrollments.userId,
          courseId: enrollments.courseId,
        }).from(enrollments).where(and(
          eq(enrollments.guideId, target.id),
          ne(enrollments.status, "completed"),
        ));
        await tx.update(enrollments).set({ guideId: null, mentorshipGuideAssignedAt: null, mentorshipKeyEpoch: randomUUID() })
          .where(and(eq(enrollments.guideId, target.id), ne(enrollments.status, "completed")));
        await tx.update(enrollments).set({ mentorshipKeyEpoch: randomUUID() })
          .where(and(eq(enrollments.guideId, target.id), eq(enrollments.status, "completed")));
        await tx.delete(internshipGuides).where(eq(internshipGuides.userId, target.id));
      }
      await tx.update(learners).set({ role: nextRole }).where(eq(learners.id, target.id));
      await tx.insert(superadminRoleAudit).values({
        id: randomUUID(),
        actorId: req.learner!.id,
        targetId: target.id,
        previousRole: target.role,
        newRole: nextRole,
      });
    }
    result = {
      ...target,
      role: nextRole,
      enrollmentCount: await tx.$count(enrollments, eq(enrollments.userId, target.id)),
    };
  });

  if (failure === "not_found") { res.status(404).json({ error: "Account not found." }); return; }
  if (failure === "last_superadmin") {
    res.status(409).json({ error: "Promote another account before removing the last Superadmin." });
    return;
  }
  if (!result) { res.status(500).json({ error: "The account role could not be updated." }); return; }
  const updatedAccount = result as UpdatedSuperadminAccount;
  if (previousRole && previousRole !== updatedAccount.role) {
    const otherSuperadmins = await db.select({ id: learners.id }).from(learners)
      .where(and(eq(learners.role, "superadmin"), ne(learners.id, req.learner!.id)));
    const changeId = randomUUID();
    const notices: NotificationDraft[] = otherSuperadmins.map(({ id }) => ({
      recipientId: id,
      actorId: req.learner!.id,
      type: "security_role_change",
      title: "An account role changed",
      body: `${updatedAccount.name}: ${previousRole} → ${updatedAccount.role}.`,
      href: "/superadmin",
      dedupeKey: `role-change:${changeId}`,
    }));
    for (const enrollment of detachedEnrollments) {
      publishMentorshipKeys(enrollment.id);
      const courseTitle = findCourse(enrollment.courseId)?.title ?? "your learning pathway";
      notices.push({
        recipientId: enrollment.userId,
        actorId: req.learner!.id,
        type: "guide_removed",
        title: "Your Guide assignment changed",
        body: `Your previous Guide is no longer assigned to ${courseTitle}. Check My learning for your current Guide status.`,
        href: "/my-learning",
        dedupeKey: `guide-removed:${changeId}:${enrollment.id}`,
      });
    }
    if (detachedEnrollments.length) {
      const countText = `${detachedEnrollments.length} learner${detachedEnrollments.length === 1 ? "" : "s"} now need a Guide.`;
      notices.push(...otherSuperadmins.map(({ id }) => ({
        recipientId: id,
        actorId: req.learner!.id,
        type: "guide_assignment_attention",
        title: "Learners need a new Guide",
        body: countText,
        href: "/superadmin/enrollments",
        dedupeKey: `guide-detach-review:${changeId}`,
      })));
    }
    if (updatedAccount.role === "guide") {
      notices.push({
        recipientId: updatedAccount.id,
        actorId: req.learner!.id,
        type: "guide_role_assigned",
        title: "Guide access was enabled",
        body: "Your account now has access to the Guide workspace.",
        href: "/guide",
        dedupeKey: `guide-role-enabled:${changeId}`,
      });
    }
    await notifyUsers(notices);
  }
  res.json(UpdateSuperadminAccountRoleResponse.parse(updatedAccount));
});

export default router;
