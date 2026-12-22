import { randomBytes, randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, sum, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, identityEnrollmentDirectory, learnerSessions, learners, superadminGuidePasswordAudit, superadminRoleAudit } from "@workspace/db";
import { learningV1 } from "@workspace/contracts";
import { publishLearnerChange } from "../lib/identity/learner-events";
import { rpc } from "../lib/rpc/client";
import {
  CreateSuperadminGuideBody, CreateSuperadminGuideResponse, GetSuperadminAnalyticsResponse,
  ListSuperadminGuidesQueryParams, ListSuperadminGuidesResponse,
  ListSuperadminEnrollmentsQueryParams, ListSuperadminEnrollmentsResponse,
  ListSuperadminAccountsQueryParams, ListSuperadminAccountsResponse,
  ResetSuperadminGuidePasswordParams, ResetSuperadminGuidePasswordResponse,
  UpdateSuperadminAccountRoleBody, UpdateSuperadminAccountRoleParams, UpdateSuperadminAccountRoleResponse,
} from "@workspace/api-zod";
import { hashPassword } from "../lib/auth";
import { emitEvent } from "../lib/events";
import { courses, findCourse } from "../lib/catalog";
import { requireSuperadmin } from "../lib/auth";
import { requestNotification, requestNotifications, type NotificationDraft } from "../lib/notify";

import { revokeRealtimeSessions } from "../lib/identity/realtime";


const router: IRouter = Router();
router.use(["/superadmin/guides", "/superadmin/accounts"], requireSuperadmin);

const pageSize = 25;
type UpdatedSuperadminAccount = {
  id: string; name: string; email: string; college: string; discipline: string;
  role: string; createdAt: Date; enrollmentCount: number;
};


const QUIET_DAYS = 14;
const DAY_MS = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;
/** Enrolments per learner, from Identity's copy of Learning's enrolments (display and sorting only). */
const enrollmentCountOf = (learnerId: typeof learners.id) =>
  db.$count(identityEnrollmentDirectory, and(eq(identityEnrollmentDirectory.learnerId, learnerId), eq(identityEnrollmentDirectory.deleted, false)));

router.get("/superadmin/guides", async (req, res): Promise<void> => {
  const parsed = ListSuperadminGuidesQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Check the guide search or page number." }); return; }
  const { search, page = 1, availability = "all" } = parsed.data;
  const rawTerm = (search ?? "").trim().replace(/[\\%_]/g, "\\$&");
  const term = `%${rawTerm}%`;
  // Who is a guide is Identity's; coverage, availability and workload are Learning's (gRPC).
  const [guideAccounts, pool] = await Promise.all([
    db.select({ id: learners.id, name: learners.name, email: learners.email, createdAt: learners.createdAt })
      .from(learners).where(eq(learners.role, "guide")).orderBy(learners.name, learners.id),
    rpc("identity", "learning", learningV1.GuidePoolService).listGuidePools({ guideIds: [] }),
  ]);
  const poolById = new Map(pool.pools.map((entry) => [entry.guideId, entry]));
  const allGuideRows = guideAccounts.map((guide) => ({
    ...guide,
    supportedCourseIds: poolById.get(guide.id)?.supportedCourseIds ?? null,
    availableForAssignments: poolById.get(guide.id)?.availableForAssignments ?? null,
  }));
  const needle = rawTerm ? (search ?? "").trim().toLowerCase() : "";
  const matching = allGuideRows.filter((guide) =>
    (!needle || guide.name.toLowerCase().includes(needle) || guide.email.toLowerCase().includes(needle))
    && (availability === "available" ? guide.availableForAssignments === true : availability === "paused" ? guide.availableForAssignments !== true : true));
  const matchCount = matching.length;
  const rows = matching.slice((page - 1) * pageSize, page * pageSize);
  const demandRows = pool.demand;
  const pageIds = new Set(rows.map((row) => row.id));
  const courseRows = pool.workloads.filter((load) => pageIds.has(load.guideId))
    .flatMap((load) => load.courses.map((course) => ({ guideId: load.guideId as string | null, ...course })));
  const allTotalsRows = pool.workloads.map((load) => ({
    guideId: load.guideId as string | null,
    enrollmentCount: load.totals?.enrollmentCount ?? 0,
    activeEnrollmentCount: load.totals?.activeEnrollmentCount ?? 0,
    completedEnrollmentCount: load.totals?.completedEnrollmentCount ?? 0,
    activeLearnerCount: load.totals?.activeLearnerCount ?? 0,
  }));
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
      await emitEvent(tx, { type: "learner.registered", learnerId: userId, key: userId, payload: { details: { name: input.data.name.trim(), role: "guide" } } });
      await publishLearnerChange(tx, userId);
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
  try {
    await rpc("identity", "learning", learningV1.GuidePoolService).setGuidePool({
      guideId: userId, create: true, supportedCourseIds, setCourses: true,
      availableForAssignments: input.data.availableForAssignments ?? true, setAvailable: true,
    });
  } catch {
    // The account exists; only its coverage is missing. Saving coverage on the guides page creates it.
    res.status(503).json({ error: "The guide account was created, but its internships could not be saved. Set them on the guides page." });
    return;
  }

  const superadmins = await db.select({ id: learners.id }).from(learners)
    .where(and(eq(learners.role, "superadmin"), ne(learners.id, req.learner!.id)));
  void Promise.all([
    requestNotification("identity", {
      recipientId: userId,
      actorId: req.learner!.id,
      type: "guide_account_ready",
      title: "Your Guide account is ready",
      body: "Sign in with the temporary password shared by your platform administrator, then set a new password.",
      href: "/guide",
      dedupeKey: `guide-account-ready:${userId}`,
    }),
    requestNotifications("identity", superadmins.map(({ id }) => ({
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
    await publishLearnerChange(tx, guide.id);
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
  await revokeRealtimeSessions(params.data.id);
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
    // An account being erased has no details left and leaves the list at once.
    isNull(learners.erasedAt),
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
      enrollmentCount: enrollmentCountOf(learners.id),
    }).from(learners).where(matches)
      .orderBy(ordered(({
        joined: learners.createdAt,
        name: sql`lower(${learners.name})`,
        college: sql`lower(nullif(${learners.college}, ''))`,
        courses: enrollmentCountOf(learners.id),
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
    }).from(learners).where(and(eq(learners.id, params.data.id), isNull(learners.erasedAt))).limit(1);
    if (!target) { failure = "not_found"; return; }
    previousRole = target.role;

    const nextRole = input.data.role;
    if (target.role === "superadmin" && nextRole !== "superadmin") {
      const [superadminTotal] = await tx.select({ total: count() }).from(learners).where(eq(learners.role, "superadmin"));
      if ((superadminTotal?.total ?? 0) <= 1) { failure = "last_superadmin"; return; }
    }

    if (target.role !== nextRole) {
      await tx.update(learners).set({ role: nextRole }).where(eq(learners.id, target.id));
      await emitEvent(tx, { type: "learner.details_updated", learnerId: target.id, payload: { details: { role: nextRole } } });
      // Learning sees learner.changed and, for a former guide, releases their learners (lib/guide-pool.ts).
      await publishLearnerChange(tx, target.id);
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
      enrollmentCount: await tx.$count(identityEnrollmentDirectory, and(eq(identityEnrollmentDirectory.learnerId, target.id), eq(identityEnrollmentDirectory.deleted, false))),
    };
  });

  if (failure === "not_found") { res.status(404).json({ error: "Account not found." }); return; }
  if (failure === "last_superadmin") {
    res.status(409).json({ error: "Promote another account before removing the last Superadmin." });
    return;
  }
  if (!result) { res.status(500).json({ error: "The account role could not be updated." }); return; }
  const updatedAccount = result as UpdatedSuperadminAccount;
  const changeId = randomUUID();
  if (previousRole === "guide" && updatedAccount.role !== "guide") {
    // Release their learners now, so the change is visible at once; Learning's consumer of the
    // learner.changed event does it (once) if this call does not get through.
    await rpc("identity", "learning", learningV1.GuidePoolService).releaseGuide({ guideId: updatedAccount.id, changeId })
      .catch(() => undefined);
  }
  if (previousRole && previousRole !== updatedAccount.role) {
    const otherSuperadmins = await db.select({ id: learners.id }).from(learners)
      .where(and(eq(learners.role, "superadmin"), ne(learners.id, req.learner!.id)));
    const notices: NotificationDraft[] = otherSuperadmins.map(({ id }) => ({
      recipientId: id,
      actorId: req.learner!.id,
      type: "security_role_change",
      title: "An account role changed",
      body: `${updatedAccount.name}: ${previousRole} → ${updatedAccount.role}.`,
      href: "/superadmin",
      dedupeKey: `role-change:${changeId}`,
    }));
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
    await requestNotifications("identity", notices);
  }
  res.json(UpdateSuperadminAccountRoleResponse.parse(updatedAccount));
});

export default router;
