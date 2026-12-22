import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  careerApplicationStatusHistory,
  careerApplications,
  db,
  jobhuntExams,
  jobhuntNotices,
  jobhuntPosts,
  savedCareerJobs,
} from "@workspace/db";
import { emitEvent } from "../lib/events";
import {
  CreateJobhuntApplicationBody,
  CreateJobhuntApplicationResponse,
  DeleteJobhuntApplicationParams,
  ListJobhuntApplicationsResponse,
  UpdateJobhuntApplicationBody,
  UpdateJobhuntApplicationParams,
  UpdateJobhuntApplicationResponse,
} from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";
import { careerJobView, getJobhuntCandidate, getVerifiedJobRecord, readingColumns, readingJoin, type JoinedJob } from "../lib/jobhunt-data";

const router: IRouter = Router();
router.use("/jobhunt", requireStudent);

function dateOnly(value: Date | null | undefined) {
  return value ? value.toISOString().slice(0, 10) : null;
}

function applicationView(
  application: typeof careerApplications.$inferSelect,
  job: JoinedJob,
  candidate: Awaited<ReturnType<typeof getJobhuntCandidate>>,
  saved: boolean,
) {
  return {
    id: application.id,
    job: careerJobView(job, candidate, saved, application.status),
    status: application.status,
    applicationDate: application.applicationDate,
    referenceNumber: application.referenceNumber,
    notes: application.notes,
    userReported: true,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
  };
}

router.get("/jobhunt/applications", async (req, res): Promise<void> => {
  const userId = req.learner!.id;
  const [rows, candidate, savedRows] = await Promise.all([
    db.select({ application: careerApplications, post: jobhuntPosts, notice: jobhuntNotices, exam: jobhuntExams, reading: readingColumns })
      .from(careerApplications)
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, careerApplications.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
      .leftJoin(...readingJoin)
      .where(and(eq(careerApplications.userId, userId), inArray(jobhuntNotices.verificationState, ["verified", "indexed"])))
      .orderBy(desc(careerApplications.updatedAt)),
    getJobhuntCandidate(userId),
    db.select({ jobId: savedCareerJobs.jobId }).from(savedCareerJobs).where(eq(savedCareerJobs.userId, userId)),
  ]);
  const savedIds = new Set(savedRows.map((row) => row.jobId));
  const applications = rows.map((row) => applicationView(
    row.application,
    { post: row.post, notice: row.notice, exam: row.exam, reading: row.reading },
    candidate,
    savedIds.has(row.application.jobId),
  ));
  res.json(ListJobhuntApplicationsResponse.parse({ applications }));
});

router.post("/jobhunt/applications", async (req, res): Promise<void> => {
  const input = CreateJobhuntApplicationBody.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Choose a verified job and check the application details." }); return; }
  const job = await getVerifiedJobRecord(input.data.jobId);
  if (!job) { res.status(404).json({ error: "Verified job not found." }); return; }
  const userId = req.learner!.id;
  const now = new Date();
  const status = input.data.status ?? "interested";
  const created = await db.transaction(async (tx) => {
    const [application] = await tx.insert(careerApplications).values({
      id: randomUUID(),
      userId,
      jobId: input.data.jobId,
      status,
      applicationDate: dateOnly(input.data.applicationDate),
      referenceNumber: input.data.referenceNumber?.trim() || null,
      notes: input.data.notes?.trim() ?? "",
      createdAt: now,
      updatedAt: now,
    }).onConflictDoNothing().returning();
    if (!application) return null;
    await tx.insert(careerApplicationStatusHistory).values({
      id: randomUUID(),
      applicationId: application.id,
      previousStatus: null,
      newStatus: status,
      note: "Student-created tracker",
      occurredAt: now,
    });
    // Career details stay in JobHunt; Profile hears only which job and which stage.
    await emitEvent(tx, { type: "jobhunt.application_changed", learnerId: userId, payload: { jobId: application.jobId, status, previousStatus: null }, occurredAt: now });
    return application;
  });
  if (!created) { res.status(409).json({ error: "You already have an application tracker for this job." }); return; }
  const [candidate, [saved]] = await Promise.all([
    getJobhuntCandidate(userId),
    db.select().from(savedCareerJobs).where(and(eq(savedCareerJobs.userId, userId), eq(savedCareerJobs.jobId, input.data.jobId))).limit(1),
  ]);
  res.status(201).json(CreateJobhuntApplicationResponse.parse(applicationView(created, job, candidate, Boolean(saved))));
});

router.patch("/jobhunt/applications/:id", async (req, res): Promise<void> => {
  const params = UpdateJobhuntApplicationParams.safeParse(req.params);
  const input = UpdateJobhuntApplicationBody.safeParse(req.body);
  if (!params.success) { res.status(404).json({ error: "Application tracker not found." }); return; }
  if (!input.success || Object.keys(input.data).length === 0) {
    res.status(400).json({ error: "Add at least one valid application update." }); return;
  }
  const userId = req.learner!.id;
  const result = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(careerApplications)
      .where(and(eq(careerApplications.id, params.data.id), eq(careerApplications.userId, userId))).for("update").limit(1);
    if (!existing) return null;
    const nextStatus = input.data.status ?? existing.status;
    const setValues = {
      ...(Object.hasOwn(input.data, "status") ? { status: input.data.status! } : {}),
      ...(Object.hasOwn(input.data, "applicationDate") ? { applicationDate: dateOnly(input.data.applicationDate) } : {}),
      ...(Object.hasOwn(input.data, "referenceNumber") ? { referenceNumber: input.data.referenceNumber?.trim() || null } : {}),
      ...(Object.hasOwn(input.data, "notes") ? { notes: input.data.notes?.trim() ?? "" } : {}),
      updatedAt: new Date(),
    };
    const [updated] = await tx.update(careerApplications).set(setValues)
      .where(and(eq(careerApplications.id, existing.id), eq(careerApplications.userId, userId))).returning();
    if (nextStatus !== existing.status) {
      await tx.insert(careerApplicationStatusHistory).values({
        id: randomUUID(),
        applicationId: existing.id,
        previousStatus: existing.status,
        newStatus: nextStatus,
        note: "Student updated the tracker",
      });
      await emitEvent(tx, { type: "jobhunt.application_changed", learnerId: userId, payload: { jobId: existing.jobId, status: nextStatus, previousStatus: existing.status } });
    }
    return updated ?? null;
  });
  if (!result) { res.status(404).json({ error: "Application tracker not found." }); return; }
  const [job, candidate, [saved]] = await Promise.all([
    getVerifiedJobRecord(result.jobId),
    getJobhuntCandidate(userId),
    db.select().from(savedCareerJobs).where(and(eq(savedCareerJobs.userId, userId), eq(savedCareerJobs.jobId, result.jobId))).limit(1),
  ]);
  if (!job) { res.status(404).json({ error: "Verified job not found." }); return; }
  res.json(UpdateJobhuntApplicationResponse.parse(applicationView(result, job, candidate, Boolean(saved))));
});

router.delete("/jobhunt/applications/:id", async (req, res): Promise<void> => {
  const params = DeleteJobhuntApplicationParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Application tracker not found." }); return; }
  const [removed] = await db.delete(careerApplications)
    .where(and(eq(careerApplications.id, params.data.id), eq(careerApplications.userId, req.learner!.id)))
    .returning({ id: careerApplications.id });
  if (!removed) { res.status(404).json({ error: "Application tracker not found." }); return; }
  res.status(204).end();
});

export default router;
