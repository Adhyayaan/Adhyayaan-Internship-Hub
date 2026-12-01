import { and, eq, gte, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import {
  careerProfiles,
  careerQualifications,
  careerPreferences,
  db,
  jobhuntExams,
  jobhuntNotices,
  jobhuntPosts,
} from "@workspace/db";
import { categoriesForQualifications } from "./jobhunt-categories";
import { evaluateJobEligibility } from "./jobhunt-eligibility";

export type JoinedJob = {
  post: typeof jobhuntPosts.$inferSelect;
  notice: typeof jobhuntNotices.$inferSelect;
  exam: typeof jobhuntExams.$inferSelect | null;
};

const categoryCodes = new Set(["C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09", "C10"]);
const qualificationLevels = new Set([
  "below_class10", "class10", "class12", "iti", "vocational", "diploma",
  "undergraduate", "engineering", "postgraduate", "teaching", "professional", "other",
]);
const indiaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const todayInIndia = () => {
  const parts = Object.fromEntries(indiaDate.formatToParts(new Date()).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

export function arrayOfStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export async function getJobhuntCandidate(userId: string) {
  const [[profile], qualifications, [preferences]] = await Promise.all([
    db.select().from(careerProfiles).where(eq(careerProfiles.userId, userId)).limit(1),
    db.select().from(careerQualifications).where(eq(careerQualifications.userId, userId)),
    db.select().from(careerPreferences).where(eq(careerPreferences.userId, userId)).limit(1),
  ]);
  return {
    dateOfBirth: profile?.dateOfBirth ?? null,
    qualifications,
    categories: categoriesForQualifications(qualifications).map((category) => category.code),
    preferences: {
      governmentLevels: preferences?.governmentLevels ?? [],
      sectors: preferences?.sectors ?? [],
      preferredStates: preferences?.preferredStates ?? [],
      jobTypes: preferences?.jobTypes ?? [],
      careerDomains: preferences?.careerDomains ?? [],
      examLanguages: preferences?.examLanguages ?? ["English"],
      dailyStudyMinutes: preferences?.dailyStudyMinutes ?? null,
      notificationsEnabled: preferences?.notificationsEnabled ?? false,
    },
  };
}

export async function listVerifiedJobRecords(input: {
  search?: string;
  sector?: string;
  state?: string;
  category?: string;
  activeOnly?: boolean;
  lifecycle?: "upcoming" | "open" | "closed" | "exam_announced" | "completed" | "cancelled" | "archived" | "unknown";
}) {
  const clauses = [inArray(jobhuntNotices.verificationState, ["verified", "indexed"])];
  if (input.activeOnly) {
    const today = todayInIndia();
    clauses.push(input.lifecycle
      ? eq(jobhuntNotices.lifecycle, input.lifecycle)
      : inArray(jobhuntNotices.lifecycle, ["open", "upcoming"]));
    clauses.push(or(isNull(jobhuntNotices.closeDate), gte(jobhuntNotices.closeDate, today))!);
  }
  if (input.search?.trim()) {
    const term = `%${input.search.trim()}%`;
    clauses.push(or(
      ilike(jobhuntPosts.title, term),
      ilike(jobhuntNotices.title, term),
      ilike(jobhuntNotices.authority, term),
      ilike(jobhuntNotices.department, term),
      ilike(jobhuntNotices.sector, term),
      ilike(jobhuntPosts.description, term),
    )!);
  }
  if (input.sector) clauses.push(eq(jobhuntNotices.sector, input.sector));
  if (input.state) clauses.push(eq(jobhuntNotices.state, input.state));
  if (input.category && categoryCodes.has(input.category)) {
    clauses.push(sql`${jobhuntPosts.categories} @> ${JSON.stringify([input.category])}::jsonb`);
  }
  const rows = await db.select({
    post: jobhuntPosts,
    notice: jobhuntNotices,
    exam: jobhuntExams,
  }).from(jobhuntPosts)
    .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
    .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
    .where(and(...clauses))
    .orderBy(jobhuntNotices.closeDate, jobhuntPosts.title);
  return rows;
}

export async function getVerifiedJobRecord(jobId: string): Promise<JoinedJob | null> {
  const [row] = await db.select({
    post: jobhuntPosts,
    notice: jobhuntNotices,
    exam: jobhuntExams,
  }).from(jobhuntPosts)
    .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
    .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
    .where(and(eq(jobhuntPosts.id, jobId), inArray(jobhuntNotices.verificationState, ["verified", "indexed"])))
    .limit(1);
  return row ?? null;
}

export function careerJobView(
  row: JoinedJob,
  candidate: Awaited<ReturnType<typeof getJobhuntCandidate>>,
  saved: boolean,
  applicationStatus: string | null,
) {
  const { post, notice, exam } = row;
  const categories = arrayOfStrings(post.categories).filter((value) => categoryCodes.has(value));
  const requiredQualificationLevels = arrayOfStrings(post.requiredQualificationLevels)
    .filter((value) => qualificationLevels.has(value));
  return {
    id: post.id,
    noticeId: notice.id,
    title: post.title,
    authority: notice.authority,
    department: notice.department,
    governmentLevel: notice.governmentLevel,
    state: notice.state,
    sector: notice.sector,
    postCode: post.postCode,
    vacancies: post.vacancies,
    employmentType: post.employmentType,
    payRange: post.payRange,
    locations: arrayOfStrings(post.locations),
    publishedAt: notice.publishedAt,
    openDate: notice.openDate,
    closeDate: notice.closeDate,
    applicationFee: notice.applicationFee,
    officialNoticeUrl: notice.officialNoticeUrl,
    applicationUrl: notice.applicationUrl,
    lifecycle: notice.lifecycle,
    verificationState: notice.verificationState === "indexed" ? "indexed" as const : "verified" as const,
    lastVerifiedAt: notice.lastVerifiedAt?.toISOString() ?? null,
    sourceOrigin: notice.sourceId ? "official_portal" as const : "superadmin_catalogue" as const,
    sourceLastCheckedAt: notice.lastSeenAt?.toISOString() ?? notice.lastVerifiedAt?.toISOString() ?? null,
    categories,
    requiredQualificationLevels,
    requiredSubjects: arrayOfStrings(post.requiredSubjects),
    qualificationSummary: post.qualificationSummary,
    minimumPercentage: post.minimumPercentage,
    allowsPursuing: post.allowsPursuing,
    minimumAge: post.minimumAge,
    maximumAge: post.maximumAge,
    ageCutoffDate: post.ageCutoffDate,
    selectionStages: arrayOfStrings(post.selectionStages),
    description: post.description,
    examId: exam?.id ?? null,
    examTitle: exam?.name ?? null,
    eligibility: evaluateJobEligibility(post, notice, candidate),
    saved,
    applicationStatus,
  };
}
