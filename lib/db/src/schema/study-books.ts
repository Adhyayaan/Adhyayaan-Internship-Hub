import { createInsertSchema } from "drizzle-zod";
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { learners } from "./learning";

export type StudyBookBlock =
  | { type: "html"; html: string }
  | { type: "paragraph"; heading?: string; body: string }
  | { type: "callout"; tone: "note" | "safety" | "ethics" | "source"; heading: string; body: string }
  | { type: "list"; heading?: string; items: string[] }
  | { type: "steps"; heading?: string; steps: { title: string; body: string }[] }
  | { type: "table"; heading?: string; columns: string[]; rows: string[][] }
  | { type: "worked_example"; heading: string; context: string; steps: { title: string; body: string }[]; takeaway: string }
  | { type: "activity"; heading: string; prompt: string; deliverable?: string; minutes?: number }
  | { type: "visual"; visualKind: "flow" | "comparison" | "map" | "chart" | "process"; heading: string; description: string; altText: string; labels: string[]; imageUrl?: string; caption?: string }
  | { type: "animation"; heading: string; reducedMotionSummary: string; steps: { title: string; description: string }[] }
  | { type: "video"; heading: string; transcript: string; durationMinutes: number; videoUrl?: string; captionsUrl?: string; slotId?: string; storyboard?: string[]; onScreenText?: string[] }
  | { type: "reflection"; heading: string; prompt: string }
  | { type: "code"; language: string; code: string; explanation: string; heading?: string; output?: string }
  | { type: "quiz"; heading: string; questions: StudyBookQuizQuestion[] }
  | { type: "glossary"; heading?: string; terms: StudyBookTerm[] }
  | { type: "checklist"; heading: string; items: string[] };

export type StudyBookQuizQuestion = { prompt: string; options: string[]; answer: number; explanation: string };
export type StudyBookTerm = { term: string; definition: string };

/** What a learner should know before the first chapter: level, prerequisites, outcomes and the final project. */
export type StudyBookFrontMatter = {
  level: "from_scratch" | "some_background";
  audience: string;
  prerequisites: { title: string; why: string; howToPrepare: string }[];
  outcomes: string[];
  youWillNeed: string[];
  capstone: { title: string; description: string; milestones: string[] };
  glossary: StudyBookTerm[];
};

export type StudyBookLessonContent = {
  id: string;
  title: string;
  minutes: number;
  blocks: StudyBookBlock[];
  questions: { understand: string; apply: string; analyze: string };
  /** The lesson header picture: an image in the image library (content_assets). */
  headerImage?: { name: string; alt: string };
};

export type StudyBookModuleContent = {
  id: string;
  title: string;
  extended: boolean;
  hours60: number;
  hours120: number;
  objectives: string[];
  lessons: StudyBookLessonContent[];
};

export type StudyBookLocaleContent = {
  title: string;
  introduction: string;
  editorialNote: string;
  modules: StudyBookModuleContent[];
};

export type StudyBookPresentation = {
  layoutId: string;
  coverStyle: string;
  navigationStyle: string;
  theme: {
    background: string;
    surface: string;
    ink: string;
    accent: string;
    secondary: string;
    display: "editorial" | "technical" | "friendly";
  };
};

const stepSchema = z.object({ title: z.string().min(1), body: z.string().min(1) }).strict();
const animatedStepSchema = z.object({ title: z.string().min(1), description: z.string().min(1) }).strict();
const termSchema = z.object({ term: z.string().min(1), definition: z.string().min(1) }).strict();
const quizQuestionSchema = z.object({
  prompt: z.string().min(1), options: z.array(z.string().min(1)).min(2).max(5),
  answer: z.number().int().min(0), explanation: z.string().min(1),
}).strict().refine((q) => q.answer < q.options.length, "The answer must point at one of the options.");
const studyMediaUrlSchema = z.string().max(2048).refine(
  (value) => /^\/api\/[A-Za-z0-9/_?=&%-]+$/.test(value) || /^https:\/\/[^\s]+$/i.test(value),
  "Use an HTTPS media URL or a same-site API path.",
);
export const studyBookBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("html"), html: z.string().min(1).max(48000) }).strict(),
  z.object({ type: z.literal("paragraph"), heading: z.string().optional(), body: z.string().min(1) }).strict(),
  z.object({ type: z.literal("callout"), tone: z.enum(["note", "safety", "ethics", "source"]), heading: z.string().min(1), body: z.string().min(1) }).strict(),
  z.object({ type: z.literal("list"), heading: z.string().optional(), items: z.array(z.string().min(1)).min(1).max(20) }).strict(),
  z.object({ type: z.literal("steps"), heading: z.string().optional(), steps: z.array(stepSchema).min(1).max(12) }).strict(),
  z.object({ type: z.literal("table"), heading: z.string().optional(), columns: z.array(z.string().min(1)).min(1).max(8), rows: z.array(z.array(z.string()).min(1).max(8)).min(1).max(40) }).strict(),
  z.object({ type: z.literal("worked_example"), heading: z.string().min(1), context: z.string().min(1), steps: z.array(stepSchema).max(8), takeaway: z.string().min(1) }).strict(),
  z.object({ type: z.literal("activity"), heading: z.string().min(1), prompt: z.string().min(1), deliverable: z.string().optional(), minutes: z.number().int().min(1).max(600).optional() }).strict(),
  z.object({ type: z.literal("visual"), visualKind: z.enum(["flow", "comparison", "map", "chart", "process"]), heading: z.string().min(1), description: z.string().min(1), altText: z.string().min(1), labels: z.array(z.string().min(1)).min(1).max(8), imageUrl: studyMediaUrlSchema.optional(), caption: z.string().optional() }).strict(),
  z.object({ type: z.literal("animation"), heading: z.string().min(1), reducedMotionSummary: z.string().min(1), steps: z.array(animatedStepSchema).min(1).max(12) }).strict(),
  z.object({
    type: z.literal("video"), heading: z.string().min(1), transcript: z.string().min(1), durationMinutes: z.number().min(0).max(30),
    videoUrl: studyMediaUrlSchema.optional(), captionsUrl: studyMediaUrlSchema.optional(),
    slotId: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/).optional(),
    storyboard: z.array(z.string().min(1)).max(16).optional(), onScreenText: z.array(z.string().min(1)).max(16).optional(),
  }).strict(),
  z.object({ type: z.literal("reflection"), heading: z.string().min(1), prompt: z.string().min(1) }).strict(),
  z.object({ type: z.literal("code"), language: z.string().min(1), code: z.string().min(1), explanation: z.string(), heading: z.string().optional(), output: z.string().optional() }).strict(),
  z.object({ type: z.literal("quiz"), heading: z.string().min(1), questions: z.array(quizQuestionSchema).min(1).max(12) }).strict(),
  z.object({ type: z.literal("glossary"), heading: z.string().optional(), terms: z.array(termSchema).min(1).max(40) }).strict(),
  z.object({ type: z.literal("checklist"), heading: z.string().min(1), items: z.array(z.string().min(1)).min(1).max(20) }).strict(),
]);
export const studyBookFrontMatterSchema = z.object({
  level: z.enum(["from_scratch", "some_background"]),
  audience: z.string().min(1),
  prerequisites: z.array(z.object({ title: z.string().min(1), why: z.string().min(1), howToPrepare: z.string().min(1) }).strict()).max(8),
  outcomes: z.array(z.string().min(1)).min(1).max(12),
  youWillNeed: z.array(z.string().min(1)).max(12),
  capstone: z.object({ title: z.string().min(1), description: z.string().min(1), milestones: z.array(z.string().min(1)).max(12) }).strict(),
  glossary: z.array(termSchema).max(80),
}).strict();
export const studyBookLessonContentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  minutes: z.number().int().min(1),
  blocks: z.array(studyBookBlockSchema).min(1),
  questions: z.object({ understand: z.string().min(1), apply: z.string().min(1), analyze: z.string().min(1) }).strict(),
  headerImage: z.object({ name: z.string().regex(/^[a-z0-9-]+\.(?:svg|webp|png|jpe?g)$/), alt: z.string().trim().min(1).max(600) }).strict().optional(),
}).strict();
export const studyBookModuleContentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  extended: z.boolean(),
  hours60: z.number().min(0),
  hours120: z.number().min(0),
  objectives: z.array(z.string().min(1)).min(1),
  lessons: z.array(studyBookLessonContentSchema).min(1),
}).strict();
export const studyBookModulesContentSchema = z.array(studyBookModuleContentSchema).min(1);
export const studyBookLocaleContentSchema = z.object({
  title: z.string().min(1),
  introduction: z.string().min(1),
  editorialNote: z.string().min(1),
  modules: studyBookModulesContentSchema,
}).strict();

export const studyBookEditions = pgTable("learning_study_book_editions", {
  id: text("id").primaryKey(),
  courseId: text("course_id").notNull(),
  guideId: text("guide_id").references(() => learners.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => learners.id, { onDelete: "set null" }),
  version: integer("version").notNull(),
  status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  presentation: jsonb("presentation").$type<StudyBookPresentation>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
}, (table) => [
  index("learning_study_book_editions_course").on(table.courseId, table.status),
  index("learning_study_book_editions_guide_course").on(table.guideId, table.courseId, table.status),
  uniqueIndex("learning_study_book_editions_shared_published").on(table.courseId)
    .where(sql`${table.guideId} is null and ${table.status} = 'published'`),
  uniqueIndex("learning_study_book_editions_guide_published").on(table.courseId, table.guideId)
    .where(sql`${table.guideId} is not null and ${table.status} = 'published'`),
  uniqueIndex("learning_study_book_editions_shared_version").on(table.courseId, table.version)
    .where(sql`${table.guideId} is null`),
  uniqueIndex("learning_study_book_editions_guide_version").on(table.courseId, table.guideId, table.version)
    .where(sql`${table.guideId} is not null`),
]);

export const studyBookLocales = pgTable("learning_study_book_locales", {
  editionId: text("edition_id").notNull().references(() => studyBookEditions.id, { onDelete: "cascade" }),
  languageCode: text("language_code").notNull(),
  title: text("title").notNull(),
  introduction: text("introduction").notNull(),
  editorialNote: text("editorial_note").notNull(),
  modules: jsonb("modules").$type<StudyBookModuleContent[]>().notNull(),
  frontMatter: jsonb("front_matter").$type<StudyBookFrontMatter>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.editionId, table.languageCode] }),
  index("learning_study_book_locales_language").on(table.languageCode),
]);

export const insertStudyBookEditionSchema = createInsertSchema(studyBookEditions);
export const insertStudyBookLocaleSchema = createInsertSchema(studyBookLocales);
export type StudyBookEditionRow = typeof studyBookEditions.$inferSelect;
export type StudyBookLocaleRow = typeof studyBookLocales.$inferSelect;
