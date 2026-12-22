import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, enrollments, guideReportAccess } from "@workspace/db";
import { GetGuideLearningReportParams, GetGuideLearningReportResponse } from "@workspace/api-zod";
import { requireGuide } from "../lib/auth";
import { savedReport } from "../lib/assessment";

/** A guide reads the saved assessment reports of learners assigned to them (Learning: the reports and assignments are its own). */
const router: IRouter = Router();

router.get("/guide/learners/:learnerId/reports/:reportId", requireGuide, async (req, res): Promise<void> => {
  const params = GetGuideLearningReportParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Learning report not found." }); return; }
  const { learnerId, reportId } = params.data;
  const [assigned] = await db.select({ id: enrollments.id }).from(enrollments)
    .where(and(eq(enrollments.guideId, req.learner!.id), eq(enrollments.userId, learnerId))).limit(1);
  const report = assigned ? await savedReport(learnerId, reportId) : null;
  if (!report) { res.status(404).json({ error: "Learning report not found." }); return; }
  await db.insert(guideReportAccess).values({
    id: randomUUID(), guideId: req.learner!.id, learnerId, reportId: report.id,
  });
  res.set("Cache-Control", "private, no-store");
  res.json(GetGuideLearningReportResponse.parse(report));
});

export default router;
