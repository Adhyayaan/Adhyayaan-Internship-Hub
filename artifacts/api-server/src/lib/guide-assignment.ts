import { and, eq, isNotNull, ne } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db, enrollments, internshipGuides, learningLearnerDirectory } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import { chooseGuideCandidate } from "./guide-selection";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

type GuideAssignmentTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockGuideAssignmentPool(tx: GuideAssignmentTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('adhyayaan-guide-assignment')::bigint)`);
}

export async function assignNextGuide(tx: GuideAssignmentTx, courseId: string, alreadyLocked = false): Promise<string | null> {
  if (!alreadyLocked) await lockGuideAssignmentPool(tx);

  const [guides, assignments] = await Promise.all([
    tx.select({
      userId: internshipGuides.userId,
      supportedCourseIds: internshipGuides.supportedCourseIds,
      availableForAssignments: internshipGuides.availableForAssignments,
      lastAssignedAt: internshipGuides.lastAssignedAt,
    })
      .from(internshipGuides)
      .innerJoin(learningLearnerDirectory, eq(learningLearnerDirectory.id, internshipGuides.userId))
      .where(eq(learningLearnerDirectory.role, "guide")),
    tx.select({ guideId: enrollments.guideId, learnerId: enrollments.userId })
      .from(enrollments)
      .where(and(isNotNull(enrollments.guideId), ne(enrollments.status, "completed"))),
  ]);

  const activeLearners = new Map<string, Set<string>>();
  for (const assignment of assignments) {
    if (!assignment.guideId) continue;
    const learnersForGuide = activeLearners.get(assignment.guideId) ?? new Set<string>();
    learnersForGuide.add(assignment.learnerId);
    activeLearners.set(assignment.guideId, learnersForGuide);
  }

  let pool = guides.map((guide) => ({
    ...guide,
    supportedCourseIds: Array.isArray(guide.supportedCourseIds) ? guide.supportedCourseIds : [],
    activeLearners: activeLearners.get(guide.userId)?.size ?? 0,
  }));
  let candidate = chooseGuideCandidate(pool, courseId);
  // The role in the directory can be seconds old, and assigning grants access: confirm it with Identity.
  // If Identity cannot answer, nobody is assigned (an admin can assign later); access is never granted on a guess.
  while (candidate) {
    const role = await rpc("learning", "identity", identityV1.IdentityService).getRole({ learnerId: candidate.userId })
      .then((reply) => reply.role)
      .catch((error: unknown) => { logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not confirm the guide's role; left unassigned"); return null; });
    if (role === null) return null;
    if (role === "guide") break;
    const rejected = candidate.userId;
    pool = pool.filter((guide) => guide.userId !== rejected);
    candidate = chooseGuideCandidate(pool, courseId);
  }
  if (!candidate) return null;

  await tx.update(internshipGuides)
    .set({ lastAssignedAt: new Date() })
    .where(eq(internshipGuides.userId, candidate.userId));
  return candidate.userId;
}
