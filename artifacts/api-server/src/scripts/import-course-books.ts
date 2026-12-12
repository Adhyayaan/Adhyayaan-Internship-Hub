/**
 * Loads a written study book (src/content-seed/course-books/<id>/book.en.json + design.json) into the database
 * as a new shared edition.
 *
 *   DATABASE_URL=... pnpm --filter @workspace/scripts run books:import -- 01 10 22            (saved as drafts)
 *   DATABASE_URL=... pnpm --filter @workspace/scripts run books:import -- 01 10 22 --publish  (goes live)
 *
 * Any database that is not on localhost also needs --production, so a stray shell variable cannot
 * change the live site.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  pool,
  studyBookEditions,
  studyBookFrontMatterSchema,
  studyBookLocaleContentSchema,
  studyBookLessonContentSchema,
  studyBookLocales,
  type StudyBookModuleContent,
  type StudyBookPresentation,
} from "@workspace/db";
import { loadAuthoredLessons, validateStudyModuleHtml } from "../lib/study-book-html";

const here = path.dirname(fileURLToPath(import.meta.url));
const booksDir = process.env.COURSE_BOOKS_DIR ?? path.resolve(here, "../content-seed/course-books");

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const designSchema = z.object({
  layoutId: z.string().min(2).max(60),
  coverStyle: z.string().min(2).max(60),
  navigationStyle: z.string().min(2).max(60),
  theme: z.object({
    background: hex, surface: hex, ink: hex, accent: hex, secondary: hex,
    display: z.enum(["editorial", "technical", "friendly"]),
  }),
});
const bookSchema = studyBookLocaleContentSchema.extend({
  courseId: z.string(),
  languageCode: z.literal("en"),
  frontMatter: studyBookFrontMatterSchema,
});

/**
 * translations/<language>/<lesson id>.json holds a translated lesson with the same blocks as the English one.
 * Each language becomes its own locale; lessons not translated yet keep their English page.
 */
const bookTitlesSchema = z.object({
  title: z.string().min(1).optional(),
  modules: z.record(z.string(), z.object({ title: z.string().min(1), objectives: z.array(z.string().min(1)).optional() })).default({}),
  lessons: z.record(z.string(), z.string().min(1)).default({}),
  introduction: z.string().min(1).optional(),
  editorialNote: z.string().min(1).optional(),
  frontMatter: studyBookFrontMatterSchema.optional(),
});

function loadTranslations(dir: string, english: StudyBookModuleContent[]) {
  const root = path.join(dir, "translations");
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((name) => /^[a-z]{2,3}$/.test(name)).sort().map((languageCode) => {
    // translations/<language>/book.json names the book, chapters and lessons, so contents read in the language even before every lesson is translated.
    const titlesFile = path.join(root, languageCode, "book.json");
    const titles = bookTitlesSchema.parse(existsSync(titlesFile) ? JSON.parse(readFileSync(titlesFile, "utf8")) : {});
    const unknown = [...Object.keys(titles.modules).filter((id) => !english.some((module) => module.id === id)),
      ...Object.keys(titles.lessons).filter((id) => !english.some((module) => module.lessons.some((lesson) => lesson.id === id)))];
    if (unknown.length) throw new Error(`${titlesFile} names ids not in the book: ${unknown.join(", ")}.`);
    let count = 0;
    const modules = english.map((module) => {
      const named = titles.modules[module.id];
      if (named?.objectives && named.objectives.length !== module.objectives.length) throw new Error(`${titlesFile}: ${module.id} needs ${module.objectives.length} objectives.`);
      return {
        ...module,
        ...(named ? { title: named.title, objectives: named.objectives ?? module.objectives } : {}),
        lessons: module.lessons.map((lesson) => {
          const file = path.join(root, languageCode, `${lesson.id}.json`);
          if (!existsSync(file)) return titles.lessons[lesson.id] ? { ...lesson, title: titles.lessons[lesson.id]! } : lesson;
          const translated = studyBookLessonContentSchema.parse(JSON.parse(readFileSync(file, "utf8")));
          if (translated.id !== lesson.id) throw new Error(`${file} is for lesson ${translated.id}.`);
          count += 1;
          return translated;
        }),
      };
    });
    // translations/<language>/html/<lesson id>.html is the designed page, like html/ for English.
    return [languageCode, validateStudyModuleHtml(loadAuthoredLessons(path.join(root, languageCode), modules)), count, { title: titles.title, introduction: titles.introduction, editorialNote: titles.editorialNote, frontMatter: titles.frontMatter }] as const;
  });
}

async function importBook(courseId: string, publish: boolean) {
  const dir = path.join(booksDir, courseId);
  const book = bookSchema.parse(JSON.parse(readFileSync(path.join(dir, "book.en.json"), "utf8")));
  const presentation: StudyBookPresentation = designSchema.parse(JSON.parse(readFileSync(path.join(dir, "design.json"), "utf8")));
  if (book.courseId !== courseId) throw new Error(`${courseId}: book.en.json belongs to course ${book.courseId}.`);
  const plainModules = book.modules;
  if (existsSync(path.join(dir, "html"))) book.modules = loadAuthoredLessons(dir, book.modules);
  const modules = validateStudyModuleHtml(studyBookLocaleContentSchema.shape.modules.parse(book.modules));
  const lessons = book.modules.reduce((sum, module) => sum + module.lessons.length, 0);
  const translations = loadTranslations(dir, plainModules);

  const version = await db.transaction(async (tx) => {
    const [latest] = await tx.select({ version: studyBookEditions.version }).from(studyBookEditions)
      .where(and(eq(studyBookEditions.courseId, courseId), isNull(studyBookEditions.guideId)))
      .orderBy(desc(studyBookEditions.version)).limit(1);
    const next = (latest?.version ?? 0) + 1;
    if (publish) {
      await tx.update(studyBookEditions).set({ status: "archived", updatedAt: new Date() })
        .where(and(eq(studyBookEditions.courseId, courseId), isNull(studyBookEditions.guideId), eq(studyBookEditions.status, "published")));
    }
    const id = randomUUID();
    await tx.insert(studyBookEditions).values({
      id, courseId, guideId: null, createdBy: null, version: next,
      status: publish ? "published" : "draft", presentation,
      ...(publish ? { publishedAt: new Date() } : {}),
    });
    await tx.insert(studyBookLocales).values([["en", modules, 0, {}] as const, ...translations].map(([languageCode, localeModules, , own]: readonly [string, StudyBookModuleContent[], number, { title?: string; introduction?: string; editorialNote?: string; frontMatter?: typeof book.frontMatter }]) => ({
      editionId: id, languageCode, title: own.title ?? book.title, introduction: own.introduction ?? book.introduction,
      editorialNote: own.editorialNote ?? book.editorialNote, modules: localeModules, frontMatter: own.frontMatter ?? book.frontMatter,
    })));
    return next;
  });
  console.log(`${courseId}: version ${version} saved as ${publish ? "published" : "draft"} (${book.modules.length} chapters, ${lessons} lessons, design ${presentation.layoutId}).`);
  for (const [languageCode, , count] of translations) console.log(`${courseId}: ${languageCode} edition has ${count} of ${lessons} lessons translated; the rest are in English.`);
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const ids = args.filter((arg) => /^\d{2}$/.test(arg));
  if (!ids.length) throw new Error("Name the course ids to import, for example: 01 10 22");
  const host = new URL(process.env.DATABASE_URL ?? "postgresql://unset").hostname;
  const local = host === "localhost" || host === "127.0.0.1";
  if (!local && !args.includes("--production")) throw new Error(`DATABASE_URL points at ${host}. Add --production to write to it.`);
  console.log(`Writing to ${local ? "the local database" : `${host} (production)`}.`);
  for (const id of ids) await importBook(id, args.includes("--publish"));
}

main().then(() => pool.end()).catch(async (error) => { console.error(error); await pool.end(); process.exit(1); });
