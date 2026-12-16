import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { learners } from "./learning";

export const careerProfiles = pgTable("jobhunt_career_profiles", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  dateOfBirth: date("date_of_birth", { mode: "string" }),
  nationality: text("nationality"),
  residenceState: text("residence_state"),
  district: text("district"),
  domicileState: text("domicile_state"),
  /** Facts recruitment rules depend on. All optional: null means the learner has not answered. */
  gender: text("gender", { enum: ["female", "male", "transgender"] }),
  maritalStatus: text("marital_status", { enum: ["unmarried", "married", "widowed", "divorced"] }),
  socialCategory: text("social_category", { enum: ["general", "ews", "obc", "sc", "st"] }),
  pwbd: boolean("pwbd"),
  /** Disability codes as notices print them (B, LV, D, HH, OL, OA, ...); see PWBD_CODES. */
  disabilities: jsonb("disabilities").$type<string[]>().notNull().default([]),
  disabilityPercent: integer("disability_percent"),
  exServiceman: boolean("ex_serviceman"),
  governmentEmployee: text("government_employee", { enum: ["no", "central", "state"] }),
  /** Languages the learner can read and write, for notices that require a local language. */
  languages: jsonb("languages").$type<string[]>().notNull().default([]),
  experienceYears: doublePrecision("experience_years"),
  experienceAreas: jsonb("experience_areas").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const careerQualifications = pgTable("jobhunt_qualifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  level: text("level", {
    enum: ["below_class10", "class10", "class12", "iti", "vocational", "diploma", "undergraduate", "engineering", "postgraduate", "teaching", "professional", "other"],
  }).notNull(),
  title: text("title").notNull(),
  institution: text("institution"),
  boardUniversity: text("board_university"),
  stream: text("stream"),
  specialisation: text("specialisation"),
  subjects: jsonb("subjects").$type<string[]>().notNull().default([]),
  status: text("status", { enum: ["completed", "pursuing", "awaiting_results", "discontinued"] }).notNull(),
  passingYear: integer("passing_year"),
  completionDate: date("completion_date", { mode: "string" }),
  expectedCompletionDate: date("expected_completion_date", { mode: "string" }),
  percentage: doublePrecision("percentage"),
  cgpa: doublePrecision("cgpa"),
  cgpaScale: doublePrecision("cgpa_scale"),
  recognized: boolean("recognized"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_qualifications_user").on(table.userId),
]);

export const careerPreferences = pgTable("jobhunt_career_preferences", {
  userId: text("user_id").primaryKey().references(() => learners.id, { onDelete: "cascade" }),
  governmentLevels: jsonb("government_levels").$type<string[]>().notNull().default([]),
  sectors: jsonb("sectors").$type<string[]>().notNull().default([]),
  preferredStates: jsonb("preferred_states").$type<string[]>().notNull().default([]),
  jobTypes: jsonb("job_types").$type<string[]>().notNull().default([]),
  careerDomains: jsonb("career_domains").$type<string[]>().notNull().default([]),
  examLanguages: jsonb("exam_languages").$type<string[]>().notNull().default(["English"]),
  dailyStudyMinutes: integer("daily_study_minutes"),
  notificationsEnabled: boolean("notifications_enabled").notNull().default(false),
  /** Separate opt-in for the weekly JobHunt email; deadline reminders alone never subscribe anyone. */
  weeklyDigestEmail: boolean("weekly_digest_email").notNull().default(false),
  /** India-time Monday of the last digest Resend accepted. */
  digestSentWeek: text("digest_sent_week"),
  /** Set while a digest send is in flight; a stale value means the sender died and may be retried. */
  digestClaimedAt: timestamp("digest_claimed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobhuntExams = pgTable("jobhunt_examinations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  authority: text("authority").notNull(),
  cycle: text("cycle"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  mode: text("mode"),
  durationMinutes: integer("duration_minutes"),
  totalMarks: doublePrecision("total_marks"),
  questionCount: integer("question_count"),
  negativeMarking: text("negative_marking"),
  languages: jsonb("languages").$type<string[]>().notNull().default([]),
  officialSyllabusUrl: text("official_syllabus_url"),
  version: text("version").notNull().default("1"),
  lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
  verificationState: text("verification_state", { enum: ["pending", "verified", "rejected"] }).notNull().default("pending"),
  sections: jsonb("sections").$type<Array<{ id: string; title: string; topics: string[] }>>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobhuntSources = pgTable("jobhunt_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  authority: text("authority").notNull(),
  governmentLevel: text("government_level").notNull(),
  state: text("state"),
  sourceUrl: text("source_url").notNull().unique(),
  sourceType: text("source_type", { enum: ["html", "rss", "atom"] }).notNull().default("html"),
  enabled: boolean("enabled").notNull().default(true),
  pollIntervalMinutes: integer("poll_interval_minutes").notNull().default(360),
  nextFetchAt: timestamp("next_fetch_at", { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastHttpStatus: integer("last_http_status"),
  lastIndexedCount: integer("last_indexed_count").notNull().default(0),
  lastError: text("last_error"),
  createdBy: text("created_by").references(() => learners.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_sources_due").on(table.enabled, table.nextFetchAt),
  index("jobhunt_sources_state").on(table.state, table.enabled),
]);

export const jobhuntNotices = pgTable("jobhunt_notices", {
  id: text("id").primaryKey(),
  createdBy: text("created_by").references(() => learners.id, { onDelete: "set null" }),
  reviewedBy: text("reviewed_by").references(() => learners.id, { onDelete: "set null" }),
  sourceId: text("source_id").references(() => jobhuntSources.id, { onDelete: "set null" }),
  sourceFingerprint: text("source_fingerprint"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  officialNumber: text("official_number"),
  title: text("title").notNull(),
  authority: text("authority").notNull(),
  department: text("department"),
  governmentLevel: text("government_level").notNull(),
  state: text("state"),
  sector: text("sector").notNull(),
  publishedAt: date("published_at", { mode: "string" }),
  openDate: date("open_date", { mode: "string" }),
  closeDate: date("close_date", { mode: "string" }),
  applicationFee: doublePrecision("application_fee"),
  officialNoticeUrl: text("official_notice_url").notNull(),
  applicationUrl: text("application_url"),
  lifecycle: text("lifecycle", { enum: ["upcoming", "open", "closed", "exam_announced", "completed", "cancelled", "archived", "unknown"] }).notNull().default("unknown"),
  verificationState: text("verification_state", { enum: ["pending", "verified", "rejected", "indexed"] }).notNull().default("pending"),
  verificationNote: text("verification_note").notNull().default(""),
  lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
  version: text("version").notNull().default("1"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_notices_public_listing").on(table.verificationState, table.lifecycle, table.closeDate),
  index("jobhunt_notices_source").on(table.sourceId, table.lastSeenAt),
  uniqueIndex("jobhunt_notices_source_fingerprint").on(table.sourceId, table.sourceFingerprint),
  uniqueIndex("jobhunt_notices_official_number").on(table.authority, table.officialNumber),
]);

export type SocialCategory = "general" | "ews" | "obc" | "sc" | "st";
type ByCategory = Partial<Record<SocialCategory, number | null>>;
/**
 * A post's rules on who may apply, as read from the official notice. Every field is optional;
 * a missing field means the notice says nothing about it (or it has not been read yet).
 */
export type PostRules = {
  /** Vacancies per category as printed (UR = general). */
  vacanciesByCategory?: ByCategory;
  /** Only these categories may apply. Empty or missing: anyone. */
  openToCategories?: SocialCategory[];
  /** only: reserved exclusively for PwBD; suitable: PwBD of pwbdTypes may also apply; not_suitable: not identified suitable for PwBD. */
  pwbd?: "only" | "suitable" | "not_suitable" | null;
  pwbdTypes?: string[];
  /** Only these genders may apply. Empty or missing: anyone. */
  genders?: Array<"female" | "male" | "transgender">;
  unmarriedOnly?: boolean;
  /** Only domiciles (permanent residents) of this state may apply. */
  domicileState?: string | null;
  /** The candidate must read and write one of these. */
  languages?: string[];
  experienceYears?: number | null;
  experienceSummary?: string;
  physicalStandards?: string;
  /** Upper age limit per category after its relaxation, as printed or computed from a stated relaxation. */
  maximumAgeByCategory?: ByCategory;
  /** Further years added to the upper age limit. */
  ageRelaxation?: { pwbd?: number | null; exServiceman?: number | null; governmentEmployee?: number | null; women?: number | null };
  /** Who pays no application fee: female, sc, st, pwbd, ews, obc, exServiceman. */
  feeExempt?: string[];
};

export const jobhuntPosts = pgTable("jobhunt_posts", {
  id: text("id").primaryKey(),
  noticeId: text("notice_id").notNull().references(() => jobhuntNotices.id, { onDelete: "cascade" }),
  examId: text("exam_id").references(() => jobhuntExams.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  postCode: text("post_code"),
  vacancies: integer("vacancies"),
  employmentType: text("employment_type").notNull().default("permanent"),
  payRange: text("pay_range"),
  locations: jsonb("locations").$type<string[]>().notNull().default([]),
  categories: jsonb("categories").$type<string[]>().notNull().default([]),
  requiredQualificationLevels: jsonb("required_qualification_levels").$type<string[]>().notNull().default([]),
  requiredSubjects: jsonb("required_subjects").$type<string[]>().notNull().default([]),
  qualificationSummary: text("qualification_summary").notNull().default(""),
  minimumPercentage: doublePrecision("minimum_percentage"),
  allowsPursuing: boolean("allows_pursuing").notNull().default(false),
  minimumAge: integer("minimum_age"),
  maximumAge: integer("maximum_age"),
  ageCutoffDate: date("age_cutoff_date", { mode: "string" }),
  selectionStages: jsonb("selection_stages").$type<string[]>().notNull().default([]),
  description: text("description").notNull().default(""),
  /** Who may apply, beyond qualification and age: filled by the AI notice reader. See PostRules. */
  eligibilityRules: jsonb("eligibility_rules").$type<PostRules>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_posts_notice").on(table.noticeId),
  index("jobhunt_posts_exam").on(table.examId),
]);

/**
 * What the AI notice reader found in a notice's official document. One row per notice.
 * The extracted values are written onto the notice and its posts; this row keeps the
 * reading's state, the quotes that back each value, and retry bookkeeping.
 */
export const jobhuntNoticeReadings = pgTable("jobhunt_notice_readings", {
  noticeId: text("notice_id").primaryKey().references(() => jobhuntNotices.id, { onDelete: "cascade" }),
  state: text("state", { enum: ["pending", "read", "failed", "skipped"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  documentUrl: text("document_url"),
  documentHash: text("document_hash"),
  model: text("model"),
  kind: text("kind"),
  confidence: text("confidence", { enum: ["high", "medium", "low"] }),
  evidence: jsonb("evidence").$type<Array<{ field: string; quote: string }>>().notNull().default([]),
  note: text("note").notNull().default(""),
  error: text("error"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_notice_readings_due").on(table.state, table.nextAttemptAt),
]);

export type SyllabusSection = { title: string; topics: string[] };
export type SyllabusStage = { name: string; detail: string };

/**
 * The syllabus for a notice, prepared when a student saves it. `official_notice` means the notice
 * prints it (quotes in `evidence`); `ai_outline` means the notice does not, and the AI prepared a
 * study outline from the post and the usual exam pattern, which the app labels as such.
 */
export const jobhuntNoticeSyllabi = pgTable("jobhunt_notice_syllabi", {
  noticeId: text("notice_id").primaryKey().references(() => jobhuntNotices.id, { onDelete: "cascade" }),
  state: text("state", { enum: ["pending", "ready", "failed"] }).notNull().default("pending"),
  source: text("source", { enum: ["official_notice", "ai_outline"] }),
  examName: text("exam_name"),
  sections: jsonb("sections").$type<SyllabusSection[]>().notNull().default([]),
  stages: jsonb("stages").$type<SyllabusStage[]>().notNull().default([]),
  evidence: jsonb("evidence").$type<string[]>().notNull().default([]),
  note: text("note").notNull().default(""),
  documentUrl: text("document_url"),
  model: text("model"),
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  preparedAt: timestamp("prepared_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const savedCareerJobs = pgTable("jobhunt_saved_jobs", {
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  jobId: text("job_id").notNull().references(() => jobhuntPosts.id, { onDelete: "cascade" }),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.jobId] }),
  index("jobhunt_saved_jobs_user_date").on(table.userId, table.savedAt),
]);

export const careerApplications = pgTable("jobhunt_applications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => learners.id, { onDelete: "cascade" }),
  jobId: text("job_id").notNull().references(() => jobhuntPosts.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["interested", "planning", "started", "applied", "admit_card_available", "exam_completed", "result_awaited", "shortlisted", "selected", "not_selected", "withdrawn"] }).notNull().default("interested"),
  applicationDate: date("application_date", { mode: "string" }),
  referenceNumber: text("reference_number"),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("jobhunt_applications_user_post").on(table.userId, table.jobId),
  index("jobhunt_applications_user_status").on(table.userId, table.status),
]);

export const careerApplicationStatusHistory = pgTable("jobhunt_application_status_history", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").notNull().references(() => careerApplications.id, { onDelete: "cascade" }),
  previousStatus: text("previous_status"),
  newStatus: text("new_status").notNull(),
  note: text("note").notNull().default(""),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("jobhunt_application_status_history_application").on(table.applicationId, table.occurredAt),
]);

export const insertCareerProfileSchema = createInsertSchema(careerProfiles);
export const insertCareerQualificationSchema = createInsertSchema(careerQualifications);
export const insertCareerPreferencesSchema = createInsertSchema(careerPreferences);
export const insertJobhuntExamSchema = createInsertSchema(jobhuntExams);
export const insertJobhuntSourceSchema = createInsertSchema(jobhuntSources);
export const insertJobhuntNoticeSchema = createInsertSchema(jobhuntNotices);
export const insertJobhuntPostSchema = createInsertSchema(jobhuntPosts);
export const insertCareerApplicationSchema = createInsertSchema(careerApplications);

export type CareerProfile = typeof careerProfiles.$inferSelect;
export type CareerQualification = typeof careerQualifications.$inferSelect;
export type CareerPreferences = typeof careerPreferences.$inferSelect;
export type JobhuntExam = typeof jobhuntExams.$inferSelect;
export type JobhuntSource = typeof jobhuntSources.$inferSelect;
export type JobhuntNotice = typeof jobhuntNotices.$inferSelect;
export type JobhuntPost = typeof jobhuntPosts.$inferSelect;
export type CareerApplication = typeof careerApplications.$inferSelect;
export type JobhuntNoticeReading = typeof jobhuntNoticeReadings.$inferSelect;
export type JobhuntNoticeSyllabus = typeof jobhuntNoticeSyllabi.$inferSelect;
