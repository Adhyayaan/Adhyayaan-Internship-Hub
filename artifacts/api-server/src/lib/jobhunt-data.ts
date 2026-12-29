import { and, count, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import {
  careerProfiles,
  careerQualifications,
  careerPreferences,
  db,
  jobhuntExams,
  jobhuntNoticeReadings,
  jobhuntNotices,
  jobhuntPosts,
} from "@workspace/db";
import { categoriesForQualifications } from "./jobhunt-categories";
import { evaluateJobEligibility } from "./jobhunt-eligibility";
import { matchScore } from "./jobhunt-match";
import { cached } from "./query-cache";
import type { PostRules } from "@workspace/db";

export type JoinedJob = {
  post: typeof jobhuntPosts.$inferSelect;
  notice: typeof jobhuntNotices.$inferSelect;
  exam: typeof jobhuntExams.$inferSelect | null;
  reading?: { state: string; confidence: string | null; readAt: Date | null } | null;
};

/** Columns of the AI reading that learner views need; select as `reading` and left-join readingJoin. */
export const readingColumns = {
  state: jobhuntNoticeReadings.state,
  confidence: jobhuntNoticeReadings.confidence,
  readAt: jobhuntNoticeReadings.readAt,
};
export const readingJoin = [jobhuntNoticeReadings, eq(jobhuntNoticeReadings.noticeId, jobhuntNotices.id)] as const;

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
    residenceState: profile?.residenceState ?? null,
    domicileState: profile?.domicileState ?? null,
    gender: profile?.gender ?? null,
    maritalStatus: profile?.maritalStatus ?? null,
    socialCategory: profile?.socialCategory ?? null,
    pwbd: profile?.pwbd ?? null,
    disabilities: profile?.disabilities ?? [],
    disabilityPercent: profile?.disabilityPercent ?? null,
    exServiceman: profile?.exServiceman ?? null,
    governmentEmployee: profile?.governmentEmployee ?? null,
    languages: profile?.languages ?? [],
    experienceYears: profile?.experienceYears ?? null,
    experienceAreas: profile?.experienceAreas ?? [],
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
      weeklyDigestEmail: preferences?.weeklyDigestEmail ?? false,
    },
  };
}

export type Lifecycle = "upcoming" | "open" | "closed" | "exam_announced" | "completed" | "cancelled" | "archived" | "unknown";

/** Stages a learner can still act on. "unknown" means the dates are not confirmed yet, not that it has closed. */
export const ACTIONABLE_LIFECYCLES: Lifecycle[] = ["open", "upcoming", "unknown"];

/** Cache namespace for the public catalogue; every writer of notices, posts, exams or readings invalidates it. */
export const JOBHUNT_CATALOGUE = "jobhunt-catalogue";
const CATALOGUE_TTL_SECONDS = 300;

const publicNotice = inArray(jobhuntNotices.verificationState, ["verified", "indexed"]);

/** SQL twin of effectiveLifecycle(): the stage as of today in India. */
function effectiveLifecycleSql() {
  const today = todayInIndia();
  return sql<Lifecycle>`case
    when ${jobhuntNotices.lifecycle} in ('open','upcoming','unknown') and ${jobhuntNotices.closeDate} < ${today} then 'closed'
    when ${jobhuntNotices.lifecycle} = 'upcoming' and ${jobhuntNotices.openDate} <= ${today} then 'open'
    when ${jobhuntNotices.lifecycle} = 'unknown' and ${jobhuntNotices.openDate} <= ${today} and ${jobhuntNotices.closeDate} is not null then 'open'
    else ${jobhuntNotices.lifecycle} end`;
}

function listingWhere(input: {
  search?: string;
  sector?: string;
  state?: string;
  category?: string;
  /** Stages as of today. Without it, everything except archived notices. */
  lifecycles?: Lifecycle[];
}) {
  const clauses = [publicNotice];
  if (input.lifecycles?.length) clauses.push(inArray(effectiveLifecycleSql(), input.lifecycles));
  else clauses.push(ne(jobhuntNotices.lifecycle, "archived"));
  if (input.search?.trim()) {
    const term = `%${input.search.trim().replace(/[\\%_]/g, "\\$&")}%`;
    clauses.push(or(
      ilike(jobhuntPosts.title, term),
      ilike(jobhuntNotices.title, term),
      ilike(jobhuntNotices.authority, term),
      ilike(jobhuntNotices.department, term),
      ilike(jobhuntNotices.officialNumber, term),
      ilike(jobhuntNotices.sector, term),
      ilike(jobhuntPosts.description, term),
    )!);
  }
  if (input.sector?.trim()) clauses.push(ilike(jobhuntNotices.sector, `%${input.sector.trim().replace(/[\\%_]/g, "\\$&")}%`));
  if (input.state) clauses.push(eq(jobhuntNotices.state, input.state));
  if (input.category && categoryCodes.has(input.category)) {
    clauses.push(sql`${jobhuntPosts.categories} @> ${JSON.stringify([input.category])}::jsonb`);
  }
  return and(...clauses)!;
}

/**
 * Public notices (reviewed or auto-indexed) joined to their posts. Filtering, ordering and,
 * when `page` is given, paging all happen in the database.
 */
export async function listVerifiedJobRecords(input: Parameters<typeof listingWhere>[0] & {
  order?: "deadline" | "recent_close";
  page?: { limit: number; offset: number };
}): Promise<{ rows: JoinedJob[]; total: number }> {
  // Free text would make a cache entry per search and fill Redis, which the rate limits share; those go to the database.
  if (input.search?.trim() || input.sector?.trim()) return loadVerifiedJobRecords(input);
  // Today is part of the key: the lifecycle filter reads it.
  return cached(JOBHUNT_CATALOGUE, ["list", todayInIndia(), input], CATALOGUE_TTL_SECONDS, () => loadVerifiedJobRecords(input));
}

async function loadVerifiedJobRecords(input: Parameters<typeof listVerifiedJobRecords>[0]): Promise<{ rows: JoinedJob[]; total: number }> {
  const where = listingWhere(input);
  const order = input.order === "recent_close"
    ? [sql`${jobhuntNotices.closeDate} desc nulls last`, sql`${jobhuntNotices.publishedAt} desc nulls last`, jobhuntPosts.id]
    : [sql`${jobhuntNotices.closeDate} asc nulls last`, sql`${jobhuntNotices.publishedAt} desc nulls last`, sql`${jobhuntNotices.lastSeenAt} desc nulls last`, jobhuntPosts.id];
  const base = db.select({ post: jobhuntPosts, notice: jobhuntNotices, exam: jobhuntExams, reading: readingColumns })
    .from(jobhuntPosts)
    .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
    .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
    .leftJoin(...readingJoin)
    .where(where)
    .orderBy(...order);
  if (!input.page) {
    const rows = await base;
    return { rows, total: rows.length };
  }
  const [rows, [counted]] = await Promise.all([
    base.limit(input.page.limit).offset(input.page.offset),
    db.select({ value: count() }).from(jobhuntPosts)
      .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
      .where(where),
  ]);
  return { rows, total: counted?.value ?? 0 };
}

/** True when at least one public notice exists, so the page can tell "no matches" from "nothing indexed yet". */
export function catalogueHasNotices() {
  return cached(JOBHUNT_CATALOGUE, ["any"], CATALOGUE_TTL_SECONDS, async () => {
    const [row] = await db.select({ id: jobhuntNotices.id }).from(jobhuntNotices)
      .where(and(publicNotice, ne(jobhuntNotices.lifecycle, "archived"))).limit(1);
    return Boolean(row);
  });
}

/** The stage as of today: an "open" notice whose last date has passed reads as closed, and so on. */
export function effectiveLifecycle(notice: { lifecycle: Lifecycle; openDate: string | null; closeDate: string | null }): Lifecycle {
  const today = todayInIndia();
  if ((notice.lifecycle === "open" || notice.lifecycle === "upcoming" || notice.lifecycle === "unknown") && notice.closeDate && notice.closeDate < today) return "closed";
  if (notice.lifecycle === "upcoming" && notice.openDate && notice.openDate <= today) return "open";
  if (notice.lifecycle === "unknown" && notice.openDate && notice.openDate <= today && notice.closeDate) return "open";
  return notice.lifecycle;
}

export function getVerifiedJobRecord(jobId: string): Promise<JoinedJob | null> {
  return cached(JOBHUNT_CATALOGUE, ["job", jobId], CATALOGUE_TTL_SECONDS, () => loadVerifiedJobRecord(jobId));
}

async function loadVerifiedJobRecord(jobId: string): Promise<JoinedJob | null> {
  const [row] = await db.select({
    post: jobhuntPosts,
    notice: jobhuntNotices,
    exam: jobhuntExams,
    reading: readingColumns,
  }).from(jobhuntPosts)
    .innerJoin(jobhuntNotices, eq(jobhuntNotices.id, jobhuntPosts.noticeId))
    .leftJoin(jobhuntExams, eq(jobhuntExams.id, jobhuntPosts.examId))
    .leftJoin(...readingJoin)
    .where(and(eq(jobhuntPosts.id, jobId), publicNotice))
    .limit(1);
  return row ?? null;
}

const CATEGORY_KEYS = ["general", "ews", "obc", "sc", "st"] as const;
/** A post's rules with every field present, for the API. */
export function rulesView(raw: PostRules | null | undefined) {
  const r = raw ?? {};
  const byCategory = (value: PostRules["vacanciesByCategory"]) =>
    Object.fromEntries(CATEGORY_KEYS.map((key) => [key, typeof value?.[key] === "number" ? value[key] : null])) as Record<(typeof CATEGORY_KEYS)[number], number | null>;
  return {
    read: Object.keys(r).length > 0,
    vacanciesByCategory: byCategory(r.vacanciesByCategory),
    openToCategories: arrayOfStrings(r.openToCategories).filter((c) => (CATEGORY_KEYS as readonly string[]).includes(c)) as Array<(typeof CATEGORY_KEYS)[number]>,
    pwbd: r.pwbd ?? null,
    pwbdTypes: arrayOfStrings(r.pwbdTypes),
    genders: arrayOfStrings(r.genders).filter((g) => g === "female" || g === "male" || g === "transgender") as Array<"female" | "male" | "transgender">,
    unmarriedOnly: r.unmarriedOnly === true,
    domicileState: r.domicileState ?? null,
    languages: arrayOfStrings(r.languages),
    experienceYears: typeof r.experienceYears === "number" ? r.experienceYears : null,
    experienceSummary: r.experienceSummary ?? "",
    physicalStandards: r.physicalStandards ?? "",
    maximumAgeByCategory: byCategory(r.maximumAgeByCategory),
    ageRelaxation: {
      pwbd: r.ageRelaxation?.pwbd ?? null,
      exServiceman: r.ageRelaxation?.exServiceman ?? null,
      governmentEmployee: r.ageRelaxation?.governmentEmployee ?? null,
      women: r.ageRelaxation?.women ?? null,
    },
    feeExempt: arrayOfStrings(r.feeExempt),
  };
}

export function careerJobView(
  row: JoinedJob,
  candidate: Awaited<ReturnType<typeof getJobhuntCandidate>>,
  saved: boolean,
  applicationStatus: string | null,
) {
  const { post, notice, exam, reading } = row;
  const categories = arrayOfStrings(post.categories).filter((value) => categoryCodes.has(value));
  const requiredQualificationLevels = arrayOfStrings(post.requiredQualificationLevels)
    .filter((value) => qualificationLevels.has(value));
  const lifecycle = effectiveLifecycle(notice);
  const eligibility = evaluateJobEligibility(post, notice, candidate);
  const locations = arrayOfStrings(post.locations);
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
    locations,
    publishedAt: notice.publishedAt,
    openDate: notice.openDate,
    closeDate: notice.closeDate,
    applicationFee: notice.applicationFee,
    officialNoticeUrl: notice.officialNoticeUrl,
    applicationUrl: notice.applicationUrl,
    lifecycle,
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
    eligibility,
    rules: rulesView(post.eligibilityRules),
    match: matchScore({
      job: {
        title: post.title,
        text: [notice.title, notice.department ?? "", post.qualificationSummary, post.description, ...arrayOfStrings(post.requiredSubjects)].join(" "),
        sector: notice.sector, governmentLevel: notice.governmentLevel, state: notice.state, locations,
        employmentType: post.employmentType, lifecycle, closeDate: notice.closeDate,
      },
      eligibility,
      candidate: { qualifications: candidate.qualifications, experienceAreas: candidate.experienceAreas },
      preferences: candidate.preferences,
      home: { residenceState: candidate.residenceState, domicileState: candidate.domicileState },
      today: todayInIndia(),
    }),
    saved,
    applicationStatus,
    noticeReading: reading?.state === "read" && reading.readAt && reading.confidence
      ? { readAt: reading.readAt.toISOString(), confidence: reading.confidence as "high" | "medium" | "low" }
      : null,
  };
}
