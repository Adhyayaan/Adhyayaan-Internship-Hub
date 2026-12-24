import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, avg, count, desc, eq, ilike, isNotNull, isNull, ne, or, sql, sum, type SQLWrapper } from "drizzle-orm";
import { db, enrollments, learningLearnerDirectory, workLogs } from "@workspace/db";
import { publishEnrollmentChange } from "../lib/learning-events";
import {
  AssignAdminGuideParams, AssignAdminGuideResponse,
  GetAdminLearnerParams, GetAdminLearnerResponse, GetAdminLearningReportParams,
  ListAdminGuidesResponse, ProvisionAdminGuideBody, ProvisionAdminGuideResponse,
  ListAdminLearnersQueryParams, ListAdminLearnersResponse,
  UpdateAdminGuideBody, UpdateAdminGuideParams, UpdateAdminGuideResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/auth";
import { reportSummaries, savedReport } from "../lib/assessment";
import { courses, findCourse } from "../lib/catalog";
import { assignNextGuide, lockGuideAssignmentPool } from "../lib/guide-assignment";
import { enrollmentViewWithPacing, userEnrollments } from "../lib/learning";
import { requestNotification } from "../lib/notify";


const router: IRouter = Router();
router.use("/admin/enrollments", requireAdmin);

router.post("/admin/enrollments/:id/assign-guide", async (req, res): Promise<void> => {
  const params = AssignAdminGuideParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Enrolment not found." }); return; }
  let enrollment: typeof enrollments.$inferSelect | undefined;
  let failure: "missing" | "assigned" | "none" | null = null;
  await db.transaction(async (tx) => {
    await lockGuideAssignmentPool(tx);
    const [existing] = await tx.select().from(enrollments).where(eq(enrollments.id, params.data.id)).limit(1).for("update");
    if (!existing) { failure = "missing"; return; }
    if (existing.guideId || existing.status === "completed") { failure = "assigned"; return; }
    const guideId = await assignNextGuide(tx, existing.courseId, true);
    if (!guideId) { failure = "none"; return; }
    await tx.update(enrollments).set({ guideId, mentorshipGuideAssignedAt: new Date(), mentorshipKeyEpoch: randomUUID() })
      .where(eq(enrollments.id, existing.id));
    // enrollment.changed also tells Communication to renew the conversation keys.
    enrollment = (await publishEnrollmentChange(tx, existing.id)) ?? undefined;
  });
  if (failure === "missing") { res.status(404).json({ error: "Enrolment not found." }); return; }
  if (failure === "assigned") { res.status(409).json({ error: "This enrolment is already assigned or complete." }); return; }
  if (failure === "none" || !enrollment) { res.status(409).json({ error: "No available guide covers this internship yet." }); return; }
  const logs = await db.select({ enrollmentId: workLogs.enrollmentId, hours: workLogs.hours })
    .from(workLogs).where(eq(workLogs.enrollmentId, enrollment.id));
  const [student, guide] = await Promise.all([
    db.select({ name: learningLearnerDirectory.name }).from(learningLearnerDirectory).where(eq(learningLearnerDirectory.id, enrollment.userId)).limit(1),
    db.select({ name: learningLearnerDirectory.name }).from(learningLearnerDirectory).where(eq(learningLearnerDirectory.id, enrollment.guideId!)).limit(1),
  ]);
  const courseTitle = findCourse(enrollment.courseId)?.title ?? "the learning pathway";
  void Promise.all([
    requestNotification("learning", {
      recipientId: enrollment.userId,
      actorId: req.learner!.id,
      type: "guide_assigned",
      title: "A guide has been assigned",
      body: `${guide[0]?.name ?? "Your guide"} will support you in ${courseTitle}.`,
      href: "/my-learning",
      dedupeKey: `guide-assigned:${enrollment.id}`,
    }),
    requestNotification("learning", {
      recipientId: enrollment.guideId!,
      actorId: req.learner!.id,
      type: "learner_assigned",
      title: "A learner was assigned to you",
      body: `${student[0]?.name ?? "A learner"} is enrolled in ${courseTitle}.`,
      href: "/guide",
      dedupeKey: `learner-assigned:${enrollment.id}`,
    }),
  ]);
  res.json(AssignAdminGuideResponse.parse(await enrollmentViewWithPacing(enrollment, logs)));
});

export default router;
