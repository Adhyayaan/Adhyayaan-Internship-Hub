/**
 * The numbers on a student's JobHunt overview, computed from notices already scored against their
 * profile. Pure, so it is tested without a database.
 */

export const MATCH_BANDS = ["Excellent match", "Good match", "Fair match", "Low match", "Not eligible"] as const;
export const APPLICATION_STAGES = [
  "interested", "planning", "started", "applied", "admit_card_available", "exam_completed",
  "result_awaited", "shortlisted", "selected", "not_selected", "withdrawn",
] as const;

export type ScoredJob = {
  id: string; title: string; authority: string; sector: string; publishedAt: string | null; closeDate: string | null;
  match: { label: string; score: number; checked: boolean }; eligibility: { status: string };
};
export type TrackedJob = ScoredJob & { saved: boolean; applicationStatus: string | null };

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const addDays = (date: string, count: number) => new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);

/** The same rule the recommended view uses. */
export const isRecommended = (job: ScoredJob) => job.match.checked && job.eligibility.status !== "not_eligible" && job.match.score >= 45;

export function jobhuntInsights({ actionable, mine, applications, today, weeks = 8 }: {
  /** Notices a student can still act on (open, upcoming or with unknown dates), scored for this student. */
  actionable: ScoredJob[];
  /** Saved or tracked posts. */
  mine: TrackedJob[];
  applications: Array<{ status: string }>;
  today: string;
  weeks?: number;
}) {
  const recommended = actionable.filter(isRecommended);
  const closingWithin = (job: ScoredJob, limit: number) => !!job.closeDate && days(today, job.closeDate) >= 0 && days(today, job.closeDate) < limit;

  const sectors = new Map<string, number>();
  for (const job of recommended) sectors.set(job.sector, (sectors.get(job.sector) ?? 0) + 1);

  const deadlineWeeks = Array.from({ length: weeks }, (_, index) => {
    const start = addDays(today, index * 7);
    const count = recommended.filter((job) => job.closeDate && job.closeDate >= start && job.closeDate < addDays(start, 7)).length;
    return { weekStart: start, count };
  });

  const stages = new Map<string, number>();
  for (const application of applications) stages.set(application.status, (stages.get(application.status) ?? 0) + 1);

  return {
    actionableCount: actionable.length,
    recommendedCount: recommended.length,
    eligibleCount: actionable.filter((job) => job.eligibility.status === "eligible").length,
    closingThisWeekCount: recommended.filter((job) => closingWithin(job, 7)).length,
    newThisWeekCount: recommended.filter((job) => job.publishedAt && days(job.publishedAt, today) >= 0 && days(job.publishedAt, today) < 7).length,
    matchBands: MATCH_BANDS.map((label) => ({ label, count: actionable.filter((job) => job.match.label === label).length })),
    topSectors: [...sectors.entries()].map(([sector, count]) => ({ sector, count }))
      .sort((a, b) => b.count - a.count || a.sector.localeCompare(b.sector)).slice(0, 6),
    deadlineWeeks,
    upcomingDeadlines: mine.filter((job) => job.closeDate && days(today, job.closeDate) >= 0)
      .sort((a, b) => a.closeDate!.localeCompare(b.closeDate!) || a.title.localeCompare(b.title))
      .slice(0, 8)
      .map((job) => ({
        jobId: job.id, title: job.title, authority: job.authority, closeDate: job.closeDate!,
        daysLeft: days(today, job.closeDate!), saved: job.saved, applicationStatus: job.applicationStatus,
      })),
    pipeline: APPLICATION_STAGES.map((status) => ({ status, count: stages.get(status) ?? 0 })),
  };
}
