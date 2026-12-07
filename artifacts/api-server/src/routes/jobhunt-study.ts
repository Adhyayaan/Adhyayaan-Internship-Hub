import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { careerApplications, db, jobhuntExams, jobhuntNotices, jobhuntPosts, savedCareerJobs } from "@workspace/db";
import {
  GetJobhuntInsightsResponse,
  GetJobhuntJobSyllabusParams,
  GetJobhuntJobSyllabusResponse,
  GetJobhuntSavedSyllabusResponse,
} from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";
import {
  ACTIONABLE_LIFECYCLES, careerJobView, getJobhuntCandidate, getVerifiedJobRecord, listVerifiedJobRecords, readingColumns, readingJoin,
} from "../lib/jobhunt-data";
import { jobhuntInsights } from "../lib/jobhunt-insights";
import { requestSyllabi, syllabiFor, syllabusView } from "../lib/jobhunt-syllabus";
import { combineSyllabi } from "../lib/jobhunt-syllabus-rules";

/** The student's JobHunt overview numbers and the syllabi of their saved notices. */
const router: IRouter = Router();
router.use("/jobhunt", requireStudent);

const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

router.get("/jobhunt/insights", async (req, res): Promise<void> => {
  const userId = req.learner!.id;
  const [candidate, listing, savedRows, applications] = await Promise.all([
    getJobhuntCandidate(userId),
    listVerifiedJobRecords({ lifecycles: ACTIONABLE_LIFECYCLES }),
    db.select({ post: jobhuntPosts, notice: jobhuntNotices, exam: jobhuntExams, reading: readingColumns })
      .from(savedCareerJobs)
      .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
      .leftJoin(...readingJoin)
      .where(and(eq(savedCareerJobs.userId, userId), inArray(jobhuntNotices.verificationState, ["verified", "indexed"]))),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status })
      .from(careerApplications).where(eq(careerApplications.userId, userId)),
  ]);
  const statusByJob = new Map(applications.map((row) => [row.jobId, row.status]));
  const savedIds = new Set(savedRows.map((row) => row.post.id));
  const actionable = listing.rows.map((row) => careerJobView(row, candidate, savedIds.has(row.post.id), statusByJob.get(row.post.id) ?? null));
  // Tracked posts that are not saved still have deadlines worth showing.
  const trackedOnly = applications.map((row) => row.jobId).filter((jobId) => !savedIds.has(jobId));
  const tracked = trackedOnly.length ? await Promise.all(trackedOnly.map((jobId) => getVerifiedJobRecord(jobId))) : [];
  const mine = [...savedRows, ...tracked.filter((row) => row !== null)]
    .map((row) => careerJobView(row, candidate, savedIds.has(row.post.id), statusByJob.get(row.post.id) ?? null));
  res.set("Cache-Control", "private, no-store").json(GetJobhuntInsightsResponse.parse(
    jobhuntInsights({ actionable, mine, applications, today: todayInIndia() }),
  ));
});

router.get("/jobhunt/syllabus", async (req, res): Promise<void> => {
  const saved = await db.select({
    jobId: jobhuntPosts.id, noticeId: jobhuntNotices.id, title: jobhuntPosts.title, authority: jobhuntNotices.authority,
    closeDate: jobhuntNotices.closeDate, officialNoticeUrl: jobhuntNotices.officialNoticeUrl,
  }).from(savedCareerJobs)
    .innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId))
    .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
    .where(and(eq(savedCareerJobs.userId, req.learner!.id), inArray(jobhuntNotices.verificationState, ["verified", "indexed"])))
    .orderBy(desc(savedCareerJobs.savedAt));
  const rows = await syllabiFor(saved.map((item) => item.noticeId));
  requestSyllabi(saved.map((item) => item.noticeId), rows);
  const items = saved.map((item) => ({ ...item, syllabus: syllabusView(rows.get(item.noticeId)) }));
  const combined = combineSyllabi(items.filter((item) => item.syllabus.status === "ready")
    .map((item) => ({ jobId: item.jobId, sections: item.syllabus.sections })));
  res.set("Cache-Control", "private, no-store").json(GetJobhuntSavedSyllabusResponse.parse({
    items, ...combined, preparingCount: items.filter((item) => item.syllabus.status === "preparing").length,
  }));
});

router.get("/jobhunt/jobs/:id/syllabus", async (req, res): Promise<void> => {
  const params = GetJobhuntJobSyllabusParams.safeParse(req.params);
  const row = params.success ? await getVerifiedJobRecord(params.data.id) : null;
  if (!params.success || !row) { res.status(404).json({ error: "Notice not found." }); return; }
  const [[saved], syllabi] = await Promise.all([
    db.select({ jobId: savedCareerJobs.jobId }).from(savedCareerJobs)
      .where(and(eq(savedCareerJobs.userId, req.learner!.id), eq(savedCareerJobs.jobId, row.post.id))).limit(1),
    syllabiFor([row.notice.id]),
  ]);
  const existing = syllabi.get(row.notice.id);
  // Syllabi are prepared for saved notices only, so browsing does not start an AI request for every notice.
  if (saved) requestSyllabi([row.notice.id], syllabi);
  const view = syllabusView(existing);
  res.set("Cache-Control", "private, no-store").json(GetJobhuntJobSyllabusResponse.parse(
    !saved && view.status !== "ready" ? { ...view, status: "not_saved" } : view,
  ));
});

export default router;
