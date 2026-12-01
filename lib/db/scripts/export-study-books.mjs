import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const languages = ["en", "hi", "bn"];
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../..");
const outputPath = path.join(repoRoot, "generated-artifacts", "adhyayaan-study-books-export.json");
const coursePlanPath = path.join(repoRoot, "artifacts/api-server/src/data/courses.json");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set for this Replit development environment.");
}

const coursePlans = JSON.parse(await readFile(coursePlanPath, "utf8"));
const courseIds = coursePlans.map((course) => course.id);
if (courseIds.length !== 30 || courseIds.some((id) => typeof id !== "string")) {
  throw new Error("Expected exactly 30 course plans.");
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const result = await pool.query(
    `SELECT
       edition.course_id AS "courseId",
       edition.version AS "version",
       edition.presentation AS "presentation",
       locale.language_code AS "languageCode",
       locale.title AS "title",
       locale.introduction AS "introduction",
       locale.editorial_note AS "editorialNote",
       locale.modules AS "modules"
     FROM learning_study_book_editions AS edition
     JOIN learning_study_book_locales AS locale ON locale.edition_id = edition.id
     WHERE edition.guide_id IS NULL
       AND edition.status = 'published'
       AND edition.course_id = ANY($1::text[])
     ORDER BY edition.course_id, locale.language_code`,
    [courseIds],
  );

  const byCourse = new Map();
  for (const row of result.rows) {
    const course = byCourse.get(row.courseId) ?? {
      courseId: row.courseId,
      version: Number(row.version),
      presentation: row.presentation,
      locales: new Map(),
    };
    if (course.version !== Number(row.version) ||
        JSON.stringify(course.presentation) !== JSON.stringify(row.presentation)) {
      throw new Error(`Inconsistent shared edition data for course ${row.courseId}.`);
    }
    if (course.locales.has(row.languageCode)) {
      throw new Error(`Duplicate ${row.languageCode} locale for course ${row.courseId}.`);
    }
    course.locales.set(row.languageCode, row);
    byCourse.set(row.courseId, course);
  }

  const incomplete = [];
  const books = courseIds.map((courseId) => {
    const course = byCourse.get(courseId);
    if (!course) {
      incomplete.push(`${courseId}: no published shared book`);
      return null;
    }
    for (const languageCode of languages) {
      if (!course.locales.has(languageCode)) incomplete.push(`${courseId}: missing ${languageCode}`);
    }
    if (languages.some((code) => !course.locales.has(code))) return null;

    const locales = languages.map((languageCode) => {
      const row = course.locales.get(languageCode);
      if (!Array.isArray(row.modules) || row.modules.length === 0) {
        throw new Error(`Empty ${languageCode} module content for course ${courseId}.`);
      }
      return {
        courseId,
        version: course.version,
        scope: "shared",
        guideCurated: false,
        languageCode,
        availableLanguages: languages,
        title: row.title,
        introduction: row.introduction,
        editorialNote: row.editorialNote,
        presentation: course.presentation,
        modules: row.modules,
      };
    });
    return {
      courseId,
      version: course.version,
      presentation: course.presentation,
      locales,
    };
  });

  if (incomplete.length || books.some((book) => !book)) {
    throw new Error(`Cannot export an incomplete set:\n${incomplete.map((item) => `- ${item}`).join("\n")}`);
  }

  const exportData = {
    format: "adhyayaan-study-books-v1",
    exportedAt: new Date().toISOString(),
    scope: "shared",
    courses: books,
  };
  const serialized = `${JSON.stringify(exportData)}\n`;
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, serialized, "utf8");
  console.log(`Exported ${books.length} shared course books and ${books.length * languages.length} language editions.`);
  console.log(`File: ${path.relative(repoRoot, outputPath)} (${Buffer.byteLength(serialized)} bytes).`);
  console.log("Only published shared textbook rows were exported; user, guide, enrollment, and message data were excluded.");
} finally {
  await pool.end();
}
