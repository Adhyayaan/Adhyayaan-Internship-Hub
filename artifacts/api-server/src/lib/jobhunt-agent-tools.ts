import { desc, eq } from "drizzle-orm";
import { careerApplications, db, jobhuntNotices, jobhuntPosts, savedCareerJobs } from "@workspace/db";
import { ACTIONABLE_LIFECYCLES, careerJobView, getJobhuntCandidate, listVerifiedJobRecords } from "./jobhunt-data";

/** JobHunt's answers to the Adhya agent's job tools (served over gRPC to AI). */

async function savedAndTracked(userId: string) {
  const [saved, tracked] = await Promise.all([
    db.select({ jobId: savedCareerJobs.jobId }).from(savedCareerJobs).where(eq(savedCareerJobs.userId, userId)),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status }).from(careerApplications).where(eq(careerApplications.userId, userId)),
  ]);
  return { saved: new Set(saved.map((row) => row.jobId)), tracked: new Map(tracked.map((row) => [row.jobId, row.status])) };
}

export async function searchJobsFor(userId: string, query: string, openOnly: boolean, limit: number) {
  const [candidate, mine, listing] = await Promise.all([
    getJobhuntCandidate(userId),
    savedAndTracked(userId),
    listVerifiedJobRecords({ search: query.slice(0, 120), lifecycles: openOnly ? ACTIONABLE_LIFECYCLES : undefined, page: { limit, offset: 0 } }),
  ]);
  const jobs = listing.rows.map((row) => careerJobView(row, candidate, mine.saved.has(row.post.id), mine.tracked.get(row.post.id) ?? null));
  return {
    total: listing.total,
    jobs: jobs.map((job) => ({
      jobId: job.id, title: job.title, authority: job.authority ?? "", lastDate: job.closeDate ?? "", stage: job.lifecycle,
      match: job.match.score, eligibility: job.eligibility.status, saved: job.saved, tracked: job.applicationStatus ?? "",
    })),
  };
}

export async function myJobhuntFor(userId: string) {
  const [candidate, saved, tracked] = await Promise.all([
    getJobhuntCandidate(userId),
    db.select({ jobId: jobhuntPosts.id, title: jobhuntPosts.title, authority: jobhuntNotices.authority, lastDate: jobhuntNotices.closeDate })
      .from(savedCareerJobs).innerJoin(jobhuntPosts, eq(jobhuntPosts.id, savedCareerJobs.jobId)).innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(eq(savedCareerJobs.userId, userId)).orderBy(desc(savedCareerJobs.savedAt)).limit(25),
    db.select({ jobId: careerApplications.jobId, status: careerApplications.status, title: jobhuntPosts.title })
      .from(careerApplications).innerJoin(jobhuntPosts, eq(jobhuntPosts.id, careerApplications.jobId))
      .where(eq(careerApplications.userId, userId)).limit(25),
  ]);
  return {
    saved: saved.map((row) => ({ jobId: row.jobId, title: row.title, authority: row.authority ?? "", lastDate: row.lastDate ?? "" })),
    tracked,
    qualifications: candidate.qualifications.length,
    dateOfBirthGiven: !!candidate.dateOfBirth,
    categoryGiven: !!candidate.socialCategory,
    preferredStates: candidate.preferences.preferredStates,
  };
}
