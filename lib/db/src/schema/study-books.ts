import { createInsertSchema } from "drizzle-zod";
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { learners } from "./learning";

export type StudyBookBlock =
  | { type: "paragraph"; heading?: string; body: string }
  | { type: "callout"; tone: "note" | "safety" | "ethics" | "source"; heading: string; body: string }
  | { type: "list"; heading?: string; items: string[] }
  | { type: "steps"; heading?: string; steps: { title: string; body: string }[] }
  | { type: "table"; heading?: string; columns: string[]; rows: string[][] }
  | { type: "worked_example"; heading: string; context: string; steps: { title: string; body: string }[]; takeaway: string }
  | { type: "activity"; heading: string; prompt: string; deliverable?: string; minutes?: number }
  | { type: "visual"; visualKind: "flow" | "comparison" | "map" | "chart" | "process"; heading: string; description: string; altText: string; labels: string[]; imageUrl?: string; caption?: string }
  | { type: "animation"; heading: string; reducedMotionSummary: string; steps: { title: string; description: string }[] }
  | { type: "video"; heading: string; transcript: string; durationMinutes: number; videoUrl?: string; captionsUrl?: string }
  | { type: "reflection"; heading: string; prompt: string }
  | { type: "code"; language: string; code: string; explanation: string };

export type StudyBookLessonContent = {
  id: string;
  title: string;
  minutes: number;
  blocks: StudyBookBlock[];
  questions: { understand: string; apply: string; analyze: string };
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
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.editionId, table.languageCode] }),
  index("learning_study_book_locales_language").on(table.languageCode),
]);

export const insertStudyBookEditionSchema = createInsertSchema(studyBookEditions);
export const insertStudyBookLocaleSchema = createInsertSchema(studyBookLocales);
export type StudyBookEditionRow = typeof studyBookEditions.$inferSelect;
export type StudyBookLocaleRow = typeof studyBookLocales.$inferSelect;
