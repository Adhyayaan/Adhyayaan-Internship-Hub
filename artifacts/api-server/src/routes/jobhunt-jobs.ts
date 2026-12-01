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
import { careerJobView, getJobhuntCandidate, getVerifiedJobRecord, listVerifiedJobRecords } from "../lib/jobhunt-data";

const router: IRouter = Router();
router.use("/jobhunt", requireStudent);
const pageSize = 20;
const statusOrder: Record<string, number> = {
  eligible: 0,
  potentially_eligible: 1,
  additional_information_required: 2,
  future_eligibility: 3,
  manual_verification_required: 4,
  not_eligible: 5,
};

function recommendationOrder(a: ReturnType<typeof careerJobView>, b: ReturnType<typeof careerJobView>, preferences: Awaited<ReturnType<typeof getJobhuntCandidate>>["preferences"], categories: string[]) {
  const categoryFit = (job: typeof a) => job.categories.some((category) => categories.includes(category)) ? 1 : 0;
  const matches = (options: string[], value: string | null) =>
    Boolean(value && options.some((option) => option.trim().toLocaleLowerCase("en-IN") === value.trim().toLocaleLowerCase("en-IN")));
  const preferenceFit = (job: typeof a) =>
    Number(matches(preferences.governmentLevels, job.governmentLevel))
    + Number(matches(preferences.sectors, job.sector))
    + Number(matches(preferences.careerDomains, job.sector))
    + Number(matches(preferences.preferredStates, job.state))
    + Number(matches(preferences.jobTypes, job.employmentType));
  return categoryFit(b) - categoryFit(a)
    || (statusOrder[a.eligibility.status] ?? 5) - (statusOrder[b.eligibility.status] ?? 5)
    || preferenceFit(b) - preferenceFit(a)
    || (a.closeDate ? new Date(a.closeDate).getTime() : Number.MAX_SAFE_INTEGER)
      - (b.closeDate ? new Date(b.closeDate).getTime() : Number.MAX_SAFE_INTEGER);
}

router.get("/jobhunt/jobs", async (req, res): Promise<void> => {
  const query = ListJobhuntJobsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Check the search filters and try again." }); return; }
  const { search, view, category, sector, state, lifecycle: requestedLifecycle, page } = query.data;
  const lifecycle = requestedLifecycle && requestedLifecycle !== "all"
    ? requestedLifecycle
    : view === "upcoming" ? "upcoming" : (view === "eligible" || view === "potential") ? "open" : undefined;
  const activeOnly = requestedLifecycle === "all"
    ? view !== "all" && view !== "eligible" && view !== "potential"
    : !requestedLifecycle && view !== "all" && view !== "eligible" && view !== "potential";
  const [candidate, rows, savedRows, applicationRows, catalogueRows] = await Promise.all([
    getJobhuntCandidate(req.learner!.id),
    listVerifiedJobRecords({ search, sector, state, category, activeOnly, lifecycle }),
    db.select({ jobId: savedCareerJobs.jobId }).from(savedCareerJobs).where(eq(savedCareerJobs.userId, req.learner!.id)),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status })
      .from(careerApplications).where(eq(careerApplications.userId, req.learner!.id)),
    listVerifiedJobRecords({ activeOnly: false }),
  ]);
  const savedIds = new Set(savedRows.map((row) => row.jobId));
  const applicationByJob = new Map(applicationRows.map((row) => [row.jobId, row.status]));
  let jobs = rows.map((row) => careerJobView(row, candidate, savedIds.has(row.post.id), applicationByJob.get(row.post.id) ?? null));

  if (!requestedLifecycle || requestedLifecycle === "all") {
    jobs = jobs.filter((job) => job.lifecycle !== "archived");
  }
  if (view === "eligible") jobs = jobs.filter((job) => job.eligibility.status === "eligible");
  if (view === "potential") jobs = jobs.filter((job) =>
    job.eligibility.status === "potentially_eligible"
    || job.eligibility.status === "additional_information_required"
    || job.eligibility.status === "manual_verification_required");
  if (view === "future") jobs = jobs.filter((job) => job.eligibility.status === "future_eligibility");
  if (view === "upcoming") jobs = jobs.filter((job) => job.lifecycle === "upcoming");
  if (requestedLifecycle && requestedLifecycle !== "all") {
    jobs = jobs.filter((job) => job.lifecycle === requestedLifecycle);
  }
  if (view === "recommended") {
    jobs = jobs.filter((job) => job.eligibility.status !== "not_eligible");
    jobs.sort((a, b) => recommendationOrder(a, b, candidate.preferences, candidate.categories));
  } else if (requestedLifecycle === "closed") {
    jobs.sort((a, b) => (b.closeDate ? new Date(b.closeDate).getTime() : 0)
      - (a.closeDate ? new Date(a.closeDate).getTime() : 0));
  } else {
    jobs.sort((a, b) => (a.closeDate ? new Date(a.closeDate).getTime() : Number.MAX_SAFE_INTEGER)
      - (b.closeDate ? new Date(b.closeDate).getTime() : Number.MAX_SAFE_INTEGER));
  }
  const matchCount = jobs.length;
  const start = (page - 1) * pageSize;
  const result = ListJobhuntJobsResponse.parse({
    jobs: jobs.slice(start, start + pageSize),
    page,
    pageSize,
    matchCount,
    verifiedCatalogueReady: catalogueRows.length > 0,
  });
  res.json(result);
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
    }).from(savedCareerJobs)
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
      .where(and(eq(savedCareerJobs.userId, req.learner!.id), inArray(jobhuntNotices.verificationState, ["verified", "indexed"])))
      .orderBy(desc(savedCareerJobs.savedAt)),
    getJobhuntCandidate(req.learner!.id),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status })
      .from(careerApplications).where(eq(careerApplications.userId, req.learner!.id)),
  ]);
  const applicationByJob = new Map(applications.map((row) => [row.jobId, row.status]));
  const savedJobs = savedRows.map((saved) => ({
    savedAt: saved.savedAt.toISOString(),
    job: careerJobView({ post: saved.post, notice: saved.notice, exam: saved.exam }, candidate, true, applicationByJob.get(saved.post.id) ?? null),
  }));
  res.json(ListJobhuntSavedJobsResponse.parse({ savedJobs }));
});

router.post("/jobhunt/saved-jobs/:jobId", async (req, res): Promise<void> => {
  const params = SaveJobhuntJobParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Verified job not found." }); return; }
  const row = await getVerifiedJobRecord(params.data.jobId);
  if (!row) { res.status(404).json({ error: "Verified job not found." }); return; }
  const [saved] = await db.insert(savedCareerJobs).values({ userId: req.learner!.id, jobId: params.data.jobId })
    .onConflictDoNothing().returning();
  if (!saved) { res.status(409).json({ error: "This job is already saved." }); return; }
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
