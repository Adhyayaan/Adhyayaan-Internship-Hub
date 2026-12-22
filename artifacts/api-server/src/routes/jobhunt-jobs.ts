import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  careerApplications,
  db,
  jobhuntExams,
  jobhuntNotices,
  jobhuntPosts,
  savedCareerJobs,
} from "@workspace/db";
import { emitEvent } from "../lib/events";
import {
  GetJobhuntJobParams,
  GetJobhuntJobResponse,
  ListJobhuntJobsQueryParams,
  ListJobhuntJobsResponse,
  ListJobhuntSavedJobsResponse,
  RemoveJobhuntSavedJobParams,
  RemoveJobhuntSavedJobResponse,
  SaveJobhuntJobParams,
  SaveJobhuntJobResponse,
} from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";
import { requestSyllabi, syllabiFor } from "../lib/jobhunt-syllabus";
import { ACTIONABLE_LIFECYCLES, readingColumns, readingJoin, careerJobView, catalogueHasNotices, getJobhuntCandidate, getVerifiedJobRecord, listVerifiedJobRecords, type Lifecycle } from "../lib/jobhunt-data";

const router: IRouter = Router();
router.use("/jobhunt", requireStudent);
const pageSize = 20;
const eligibilityViews = new Set(["recommended", "eligible", "potential", "future"]);

router.get("/jobhunt/jobs", async (req, res): Promise<void> => {
  const query = ListJobhuntJobsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Check the search filters and try again." }); return; }
  const { search, view, category, sector, state, lifecycle: requested, page } = query.data;
  const userId = req.learner!.id;

  // Which stages (as of today) this view covers. Eligibility views only show notices a learner can still act on.
  let lifecycles: Lifecycle[] | undefined;
  if (requested && requested !== "all") lifecycles = view === "upcoming" && requested !== "upcoming" ? [] : [requested];
  else if (view === "upcoming") lifecycles = ["upcoming"];
  else if (eligibilityViews.has(view)) lifecycles = ACTIONABLE_LIFECYCLES;
  if (eligibilityViews.has(view) && lifecycles) lifecycles = lifecycles.filter((stage) => ACTIONABLE_LIFECYCLES.includes(stage));

  const filters = { search, sector, state, category, lifecycles };
  const [candidate, listing, savedRows, applicationRows] = await Promise.all([
    getJobhuntCandidate(userId),
    lifecycles?.length === 0
      ? Promise.resolve({ rows: [], total: 0 })
      : listVerifiedJobRecords({ ...filters, order: lifecycles?.length === 1 && lifecycles[0] === "closed" ? "recent_close" : "deadline" }),
    db.select({ jobId: savedCareerJobs.jobId }).from(savedCareerJobs).where(eq(savedCareerJobs.userId, userId)),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status })
      .from(careerApplications).where(eq(careerApplications.userId, userId)),
  ]);
  const savedIds = new Set(savedRows.map((row) => row.jobId));
  const applicationByJob = new Map(applicationRows.map((row) => [row.jobId, row.status]));

  // Every view is ordered by how well each notice matches the learner's profile; within the same
  // score the database order (nearest deadline first) is kept.
  let all = listing.rows.map((row) => careerJobView(row, candidate, savedIds.has(row.post.id), applicationByJob.get(row.post.id) ?? null));
  if (view === "eligible") all = all.filter((job) => job.eligibility.status === "eligible");
  if (view === "potential") all = all.filter((job) =>
    job.eligibility.status === "potentially_eligible"
    || job.eligibility.status === "additional_information_required"
    || job.eligibility.status === "manual_verification_required");
  if (view === "future") all = all.filter((job) => job.eligibility.status === "future_eligibility");
  if (view === "recommended") all = all.filter((job) => job.match.checked && job.eligibility.status !== "not_eligible" && job.match.score >= 45);
  const categoryFit = (job: (typeof all)[number]) => (job.categories.some((code) => (candidate.categories as string[]).includes(code)) ? 1 : 0);
  all.sort((a, b) => b.match.score - a.match.score || categoryFit(b) - categoryFit(a));
  const matchCount = all.length;
  const jobs = all.slice((page - 1) * pageSize, page * pageSize);
  res.json(ListJobhuntJobsResponse.parse({
    jobs,
    page,
    pageSize,
    matchCount,
    verifiedCatalogueReady: matchCount > 0 || await catalogueHasNotices(),
  }));
});

router.get("/jobhunt/jobs/:id", async (req, res): Promise<void> => {
  const params = GetJobhuntJobParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Verified job not found." }); return; }
  const [row, candidate, [saved], [application]] = await Promise.all([
    getVerifiedJobRecord(params.data.id),
    getJobhuntCandidate(req.learner!.id),
    db.select().from(savedCareerJobs).where(and(eq(savedCareerJobs.userId, req.learner!.id), eq(savedCareerJobs.jobId, params.data.id))).limit(1),
    db.select().from(careerApplications).where(and(eq(careerApplications.userId, req.learner!.id), eq(careerApplications.jobId, params.data.id))).limit(1),
  ]);
  if (!row) { res.status(404).json({ error: "Verified job not found." }); return; }
  res.json(GetJobhuntJobResponse.parse(careerJobView(row, candidate, Boolean(saved), application?.status ?? null)));
});

router.get("/jobhunt/saved-jobs", async (req, res): Promise<void> => {
  const [savedRows, candidate, applications] = await Promise.all([
    db.select({
      savedAt: savedCareerJobs.savedAt,
      post: jobhuntPosts,
      notice: jobhuntNotices,
      exam: jobhuntExams,
      reading: readingColumns,
    }).from(savedCareerJobs)
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
      .leftJoin(...readingJoin)
      .where(and(eq(savedCareerJobs.userId, req.learner!.id), inArray(jobhuntNotices.verificationState, ["verified", "indexed"])))
      .orderBy(desc(savedCareerJobs.savedAt)),
    getJobhuntCandidate(req.learner!.id),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status })
      .from(careerApplications).where(eq(careerApplications.userId, req.learner!.id)),
  ]);
  const applicationByJob = new Map(applications.map((row) => [row.jobId, row.status]));
  const savedJobs = savedRows.map((saved) => ({
    savedAt: saved.savedAt.toISOString(),
    job: careerJobView({ post: saved.post, notice: saved.notice, exam: saved.exam, reading: saved.reading }, candidate, true, applicationByJob.get(saved.post.id) ?? null),
  }));
  res.json(ListJobhuntSavedJobsResponse.parse({ savedJobs }));
});

router.post("/jobhunt/saved-jobs/:jobId", async (req, res): Promise<void> => {
  const params = SaveJobhuntJobParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Verified job not found." }); return; }
  const row = await getVerifiedJobRecord(params.data.jobId);
  if (!row) { res.status(404).json({ error: "Verified job not found." }); return; }
  const [saved] = await db.transaction(async (tx) => {
    const rows = await tx.insert(savedCareerJobs).values({ userId: req.learner!.id, jobId: params.data.jobId })
      .onConflictDoNothing().returning();
    if (rows.length) await emitEvent(tx, { type: "jobhunt.job_saved", learnerId: req.learner!.id, payload: { jobId: params.data.jobId } });
    return rows;
  });
  if (!saved) { res.status(409).json({ error: "This job is already saved." }); return; }
  // Start preparing the notice's syllabus, so it is ready when the student opens it.
  void syllabiFor([row.notice.id]).then((rows) => requestSyllabi([row.notice.id], rows)).catch(() => undefined);
  const [candidate, [application]] = await Promise.all([
    getJobhuntCandidate(req.learner!.id),
    db.select().from(careerApplications).where(and(eq(careerApplications.userId, req.learner!.id), eq(careerApplications.jobId, params.data.jobId))).limit(1),
  ]);
  res.status(201).json(SaveJobhuntJobResponse.parse({
    savedAt: saved!.savedAt.toISOString(),
    job: careerJobView(row, candidate, true, application?.status ?? null),
  }));
});

router.delete("/jobhunt/saved-jobs/:jobId", async (req, res): Promise<void> => {
  const params = RemoveJobhuntSavedJobParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Saved job not found." }); return; }
  const [removed] = await db.delete(savedCareerJobs)
    .where(and(eq(savedCareerJobs.userId, req.learner!.id), eq(savedCareerJobs.jobId, params.data.jobId)))
    .returning({ jobId: savedCareerJobs.jobId });
  if (!removed) { res.status(404).json({ error: "Saved job not found." }); return; }
  res.status(204).end();
});

export default router;
