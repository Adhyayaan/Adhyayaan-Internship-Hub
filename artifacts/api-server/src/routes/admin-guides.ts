import { Router, type IRouter } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, learners } from "@workspace/db";
import { learningV1 } from "@workspace/contracts";
import {
  ListAdminGuidesResponse, ProvisionAdminGuideBody, ProvisionAdminGuideResponse,
  UpdateAdminGuideBody, UpdateAdminGuideParams, UpdateAdminGuideResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { findCourse } from "../lib/catalog";
import { publishLearnerChange } from "../lib/identity/learner-events";
import { rpc } from "../lib/rpc/client";

/** Admins manage guides (Identity: who is a guide; the assignment pool is Learning's, over gRPC). */
const router: IRouter = Router();
router.use("/admin/guides", requireAdmin);

const pools = () => rpc("identity", "learning", learningV1.GuidePoolService);

async function adminGuideView(userId: string) {
  const [guide] = await db.select({ id: learners.id, name: learners.name, email: learners.email }).from(learners)
    .where(and(eq(learners.id, userId), eq(learners.role, "guide"))).limit(1);
  if (!guide) return null;
  const { pools: [pool], workloads: [workload] } = await pools().listGuidePools({ guideIds: [userId] });
  if (!pool) return null;
  return {
    ...guide,
    supportedCourseIds: pool.supportedCourseIds,
    availableForAssignments: pool.availableForAssignments,
    activeLearners: workload?.totals?.activeLearnerCount ?? 0,
  };
}

const UNASSIGNED_SHOWN = 200;

router.get("/admin/guides", async (_req, res): Promise<void> => {
  const [guideRows, pool, unassigned] = await Promise.all([
    db.select({ id: learners.id, name: learners.name, email: learners.email }).from(learners)
      .where(eq(learners.role, "guide")).orderBy(learners.name),
    pools().listGuidePools({ guideIds: [] }),
    // The oldest waiting first, capped: the page lists them for assignment, and unassignedTotal (below) counts them all.
    rpc("identity", "learning", learningV1.EnrollmentService).listEnrollments({ unassignedOnly: true, activeOnly: true, limit: UNASSIGNED_SHOWN }),
  ]);
  const poolById = new Map(pool.pools.map((item) => [item.guideId, item]));
  const loadById = new Map(pool.workloads.map((item) => [item.guideId, item]));
  const learnerIds = [...new Set(unassigned.enrollments.map((row) => row.learnerId))];
  const owners = learnerIds.length
    ? new Map((await db.select({ id: learners.id, name: learners.name, email: learners.email }).from(learners).where(inArray(learners.id, learnerIds)))
      .map((row) => [row.id, row]))
    : new Map<string, { id: string; name: string; email: string }>();
  res.json(ListAdminGuidesResponse.parse({
    guides: guideRows.flatMap((guide) => {
      const entry = poolById.get(guide.id);
      return entry ? [{
        ...guide, supportedCourseIds: entry.supportedCourseIds, availableForAssignments: entry.availableForAssignments,
        activeLearners: loadById.get(guide.id)?.totals?.activeLearnerCount ?? 0,
      }] : [];
    }),
    unassignedEnrollments: unassigned.enrollments
      .filter((row) => owners.has(row.learnerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((row) => ({
        id: row.id, learnerId: row.learnerId, learnerName: owners.get(row.learnerId)!.name, learnerEmail: owners.get(row.learnerId)!.email,
        courseId: row.courseId, courseTitle: findCourse(row.courseId)?.title ?? `Archived course ${row.courseId}`,
        hours: row.hours, status: row.status, createdAt: new Date(row.createdAt).toISOString(),
      })),
    unassignedTotal: pool.demand.reduce((total, course) => total + course.unassigned, 0),
  }));
});

router.post("/admin/guides", async (req, res): Promise<void> => {
  const input = ProvisionAdminGuideBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Enter an account email and at least one supported internship." }); return; }
  const supportedCourseIds = [...new Set(input.data.supportedCourseIds)];
  if (supportedCourseIds.some((courseId) => !findCourse(courseId))) {
    res.status(400).json({ error: "Choose internships from the available course list." }); return;
  }
  const [account] = await db.select({ id: learners.id, role: learners.role }).from(learners)
    .where(sql`lower(${learners.email}) = ${input.data.email.trim().toLowerCase()}`).limit(1);
  if (!account) { res.status(404).json({ error: "No account matches that email. Ask the person to register first." }); return; }
  if (account.role === "admin" || account.role === "superadmin") { res.status(409).json({ error: "An admin or Superadmin account cannot be changed to a guide." }); return; }
  // Pool entry first: until the role changes nobody is assigned to it (assignment confirms the role live).
  await pools().setGuidePool({
    guideId: account.id, create: true, supportedCourseIds, setCourses: true,
    availableForAssignments: input.data.availableForAssignments, setAvailable: true,
  });
  const changed = await db.transaction(async (tx) => {
    const [row] = await tx.update(learners).set({ role: "guide" })
      .where(and(eq(learners.id, account.id), sql`${learners.role} not in ('admin', 'superadmin')`)).returning({ id: learners.id });
    if (row) await publishLearnerChange(tx, row.id);
    return Boolean(row);
  });
  if (!changed) { res.status(409).json({ error: "An admin or Superadmin account cannot be changed to a guide." }); return; }
  const guide = await adminGuideView(account.id);
  if (!guide) { res.status(500).json({ error: "The guide account could not be saved." }); return; }
  res.status(201).json(ProvisionAdminGuideResponse.parse(guide));
});

router.patch("/admin/guides/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminGuideParams.safeParse(req.params);
  const input = UpdateAdminGuideBody.safeParse(req.body);
  if (!params.success || !input.success || (input.data.supportedCourseIds === undefined && input.data.availableForAssignments === undefined)) {
    res.status(400).json({ error: "Choose course coverage, availability, or both." }); return;
  }
  const supportedCourseIds = input.data.supportedCourseIds === undefined ? undefined : [...new Set(input.data.supportedCourseIds)];
  if (supportedCourseIds?.some((courseId) => !findCourse(courseId))) {
    res.status(400).json({ error: "Choose internships from the available course list." }); return;
  }
  const [guide] = await db.select({ id: learners.id }).from(learners).where(and(eq(learners.id, params.data.id), eq(learners.role, "guide"))).limit(1);
  if (!guide) { res.status(404).json({ error: "Guide not found." }); return; }
  const { found } = await pools().setGuidePool({
    guideId: guide.id, create: true,
    supportedCourseIds: supportedCourseIds ?? [], setCourses: supportedCourseIds !== undefined,
    availableForAssignments: input.data.availableForAssignments ?? false, setAvailable: input.data.availableForAssignments !== undefined,
  });
  if (!found) { res.status(404).json({ error: "Guide not found." }); return; }
  const view = await adminGuideView(guide.id);
  if (!view) { res.status(404).json({ error: "Guide not found." }); return; }
  res.json(UpdateAdminGuideResponse.parse(view));
});

export default router;
