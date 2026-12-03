import { randomBytes, randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, count, desc, eq, ilike, inArray, isNotNull, ne, or, sql, sum } from "drizzle-orm";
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

const router: IRouter = Router();
const pageSize = 25;
type UpdatedSuperadminAccount = {
  id: string; name: string; email: string; college: string; discipline: string;
  role: string; createdAt: Date; enrollmentCount: number;
};

router.use("/superadmin", requireSuperadmin);

router.get("/superadmin/enrollments", async (req, res): Promise<void> => {
  const parsed = ListSuperadminEnrollmentsQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the search or page number." }); return; }
  const page = parsed.data.page ?? 1;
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
  const filters = term
    ? and(eq(learners.role, "student"), or(...searchFilters))
    : eq(learners.role, "student");
  const [total, studentsPage] = await Promise.all([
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
    ? await db.select({ enrollmentId: workLogs.enrollmentId, total: sum(workLogs.hours) })
      .from(workLogs).where(inArray(workLogs.enrollmentId, enrollmentIds)).groupBy(workLogs.enrollmentId)
    : [];
  const hoursByEnrollment = new Map(logTotals.map((row) => [row.enrollmentId, Number(row.total ?? 0)]));
  const studentRows = studentsPage.map((student) => ({
    ...student,
    enrollments: rows.filter((row) => row.studentId === student.studentId).map((row) => {
      const course = findCourse(row.courseId);
      const modules = course?.modules.filter((module) => row.hours === 60
        ? module.hours60 > 0
        : module.hours120 > 0 || module.hours60 > 0) ?? [];
      const completed = Array.isArray(row.completedModules) ? row.completedModules : [];
      return {
        enrollmentId: row.enrollmentId,
        courseId: row.courseId,
        courseTitle: course?.title ?? `Archived course ${row.courseId}`,
        guideName: row.guideName,
        hours: row.hours,
        completedModules: course
          ? modules.filter((module) => completed.includes(module.id)).length
          : completed.length,
        totalModules: course ? modules.length : completed.length,
        loggedHours: hoursByEnrollment.get(row.enrollmentId) ?? 0,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      };
    }),
  }));
  res.json(ListSuperadminEnrollmentsResponse.parse({
    students: studentRows,
    page,
    pageSize,
    matchCount: total[0]?.total ?? 0,
  }));
});

router.get("/superadmin/analytics", async (_req, res): Promise<void> => {
  const [
    [accountTotals],
    [enrollmentTotals],
    [hours],
    [reports],
    [adminViews],
    [guideViews],
    courseRows,
    auditRows,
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
    }).from(enrollments).groupBy(enrollments.courseId).orderBy(desc(count()), enrollments.courseId),
    db.select({
      id: superadminRoleAudit.id,
      actorId: superadminRoleAudit.actorId,
      targetId: superadminRoleAudit.targetId,
      previousRole: superadminRoleAudit.previousRole,
      newRole: superadminRoleAudit.newRole,
      createdAt: superadminRoleAudit.createdAt,
    }).from(superadminRoleAudit).orderBy(desc(superadminRoleAudit.createdAt)).limit(12),
  ]);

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
  const { search, page = 1 } = parsed.data;
  const rawTerm = (search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const term = `%${rawTerm}%`;
  const matches = and(
    eq(learners.role, "guide"),
    rawTerm ? or(ilike(learners.name, term), ilike(learners.email, term)) : undefined,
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
    db.$count(learners, matches),
    db.select({
      id: learners.id,
      name: learners.name,
      supportedCourseIds: internshipGuides.supportedCourseIds,
      availableForAssignments: internshipGuides.availableForAssignments,
    }).from(learners)
      .leftJoin(internshipGuides, eq(internshipGuides.userId, learners.id))
      .where(eq(learners.role, "guide")),
  ]);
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
      .slice(0, 5),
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
  res.json(ResetSuperadminGuidePasswordResponse.parse({
    temporaryPassword,
    mustChangePassword: true,
  }));
});

router.get("/superadmin/accounts", async (req, res): Promise<void> => {
  const parsed = ListSuperadminAccountsQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the account search, role filter or page number." }); return; }
  const { search, role = "all", page = 1 } = parsed.data;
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
    }).from(learners).where(matches).orderBy(desc(learners.createdAt), learners.id)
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
        await tx.update(enrollments).set({ guideId: null })
          .where(and(eq(enrollments.guideId, target.id), ne(enrollments.status, "completed")));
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
