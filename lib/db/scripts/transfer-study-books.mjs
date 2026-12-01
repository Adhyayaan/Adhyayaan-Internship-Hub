import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const languages = ["en", "hi", "bn"];
const argv = process.argv.slice(2).filter((argument) => argument !== "--");
let apply = false;
let help = false;
let inputFile;
for (let index = 0; index < argv.length; index++) {
  const argument = argv[index];
  if (argument === "--apply") apply = true;
  else if (argument === "--help" || argument === "-h") help = true;
  else if (argument === "--file") {
    inputFile = argv[index + 1];
    if (!inputFile || inputFile.startsWith("--")) {
      console.error("--file requires a path to the exported JSON file.");
      process.exit(1);
    }
    index++;
  } else if (argument.startsWith("--file=")) {
    inputFile = argument.slice("--file=".length);
    if (!inputFile) {
      console.error("--file requires a path to the exported JSON file.");
      process.exit(1);
    }
  } else {
    console.error(`Unknown argument: ${argument}`);
    process.exit(1);
  }
}

if (help) {
  console.log([
    "Transfer published shared course books to the PostgreSQL database in DATABASE_URL.",
    "",
    "Export from the Replit development workspace:",
    "  pnpm --filter @workspace/db run export-study-books",
    "",
    "Dry run using the exported file:",
    "  pnpm --filter @workspace/db run transfer-study-books -- --file ./adhyayaan-study-books-export.json",
    "",
    "Apply the import:",
    "  pnpm --filter @workspace/db run transfer-study-books -- --file ./adhyayaan-study-books-export.json --apply",
    "",
    "Optional API-source mode, if the source endpoint is publicly reachable:",
    "  STUDY_BOOK_SOURCE_URL=https://<replit-dev-domain> pnpm --filter @workspace/db run transfer-study-books",
    "",
    "Only shared course-book editions and en/hi/bn locales are copied.",
    "It does not migrate schema or copy learners, enrollments, messages, or guide-private editions.",
  ].join("\n"));
  process.exit(0);
}

let sourceOrigin;
if (!inputFile) {
  const sourceValue = process.env.STUDY_BOOK_SOURCE_URL;
  if (!sourceValue) {
    console.error("Set STUDY_BOOK_SOURCE_URL or pass --file <path> to an exported textbook JSON file.");
    process.exit(1);
  }
  try {
    const sourceUrl = new URL(sourceValue);
    const localSource = ["localhost", "127.0.0.1"].includes(sourceUrl.hostname);
    if (sourceUrl.protocol !== "https:" && !(localSource && sourceUrl.protocol === "http:")) {
      throw new Error("Use HTTPS for the source app.");
    }
    if (sourceUrl.username || sourceUrl.password || sourceUrl.search || sourceUrl.hash) {
      throw new Error("Use the app origin only; do not put credentials in the source URL.");
    }
    sourceOrigin = sourceUrl.origin;
  } catch (error) {
    console.error(`Invalid STUDY_BOOK_SOURCE_URL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../..");
const coursePlanPath = path.join(repoRoot, "artifacts/api-server/src/data/courses.json");
let courses;
try {
  const coursePlans = JSON.parse(await readFile(coursePlanPath, "utf8"));
  courses = coursePlans.map((course) => course.id);
  if (courses.length !== 30 || courses.some((id) => typeof id !== "string")) {
    throw new Error("Expected exactly 30 course plans with string IDs.");
  }
} catch (error) {
  console.error(`Could not read the 30 course plans: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

async function fetchLocale(courseId, languageCode) {
  const url = new URL(`/api/study-books/${encodeURIComponent(courseId)}/locales/${languageCode}`, sourceOrigin);
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(45_000),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error(
      `Source returned HTTP ${response.status} with Content-Type "${contentType || "missing"}" for course ${courseId} (${languageCode}); expected JSON. A Replit Shield redirect cannot be used by an external server. Export inside Replit with "pnpm --filter @workspace/db run export-study-books", then import that file with --file.`,
    );
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Source returned HTTP ${response.status} for course ${courseId} (${languageCode}).`);
  }
  let data;
  try {
    data = JSON.parse(await response.text());
  } catch {
    throw new Error(`Source returned invalid JSON for course ${courseId} (${languageCode}).`);
  }
  if (data.courseId !== courseId || data.scope !== "shared" || data.guideCurated === true ||
      data.languageCode !== languageCode || !Number.isInteger(data.version) ||
      !data.presentation || !Array.isArray(data.modules) || data.modules.length === 0) {
    throw new Error(`Source response failed validation for course ${courseId} (${languageCode}).`);
  }
  return data;
}

function structureKey(modules) {
  if (!Array.isArray(modules)) return null;
  return JSON.stringify(modules.map((module) => ({
    id: module.id,
    lessons: Array.isArray(module.lessons) ? module.lessons.map((lesson) => lesson?.id) : [],
  })));
}

async function collectPublishedBooks() {
  const books = [];
  const incomplete = [];
  for (const courseId of courses) {
    const english = await fetchLocale(courseId, "en");
    if (!english) {
      incomplete.push(`${courseId}: not published yet`);
      continue;
    }
    const missingFromHeader = languages.filter((languageCode) => !english.availableLanguages?.includes(languageCode));
    const locales = new Map([["en", english]]);
    for (const languageCode of ["hi", "bn"]) {
      const locale = await fetchLocale(courseId, languageCode);
      if (locale) locales.set(languageCode, locale);
      else incomplete.push(`${courseId}: missing ${languageCode}`);
    }
    if (missingFromHeader.length) {
      incomplete.push(`${courseId}: English edition does not list ${missingFromHeader.join(", ")}`);
    }
    if (locales.size !== languages.length) continue;

    const presentation = JSON.stringify(english.presentation);
    const key = structureKey(english.modules);
    for (const languageCode of ["hi", "bn"]) {
      const locale = locales.get(languageCode);
      if (locale.version !== english.version || JSON.stringify(locale.presentation) !== presentation ||
          structureKey(locale.modules) !== key) {
        throw new Error(`Course ${courseId} has mismatched structure or presentation in ${languageCode}.`);
      }
    }
    books.push({
      courseId,
      version: english.version,
      presentation: english.presentation,
      locales: languages.map((languageCode) => locales.get(languageCode)),
    });
  }
  if (incomplete.length) {
    console.error(`Only ${books.length}/30 shared books are ready. Nothing was written.`);
    for (const entry of incomplete) console.error(`  - ${entry}`);
    return null;
  }
  return books;
}

function hasValidModules(modules) {
  return Array.isArray(modules) && modules.length > 0 &&
    modules.every((module) => module && typeof module.id === "string" &&
      Array.isArray(module.lessons) && module.lessons.length > 0 &&
      module.lessons.every((lesson) => lesson && typeof lesson.id === "string"));
}

async function collectBooksFromFile(filePath) {
  let exportData;
  try {
    const resolvedPath = path.isAbsolute(filePath) ? filePath : path.resolve(repoRoot, filePath);
    exportData = JSON.parse(await readFile(resolvedPath, "utf8"));
  } catch (error) {
    throw new Error(`Could not read exported textbook JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (exportData?.format !== "adhyayaan-study-books-v1" || exportData.scope !== "shared" ||
      !Array.isArray(exportData.courses) || exportData.courses.length !== 30) {
    throw new Error("Export file must contain exactly 30 shared course books in adhyayaan-study-books-v1 format.");
  }

  const byCourse = new Map();
  for (const course of exportData.courses) {
    if (!course || typeof course.courseId !== "string" || byCourse.has(course.courseId)) {
      throw new Error("Export file contains an invalid or duplicate course ID.");
    }
    byCourse.set(course.courseId, course);
  }

  const books = [];
  for (const courseId of courses) {
    const course = byCourse.get(courseId);
    if (!course || !Number.isInteger(course.version) || course.version < 1 || !course.presentation ||
        !Array.isArray(course.locales)) {
      throw new Error(`Export file is missing valid shared edition data for course ${courseId}.`);
    }
    const byLanguage = new Map();
    for (const locale of course.locales) {
      if (!locale || !languages.includes(locale.languageCode) || byLanguage.has(locale.languageCode)) {
        throw new Error(`Export file contains an invalid or duplicate locale for course ${courseId}.`);
      }
      byLanguage.set(locale.languageCode, locale);
    }
    if (byLanguage.size !== languages.length) {
      throw new Error(`Export file must include en, hi, and bn for course ${courseId}.`);
    }

    const english = byLanguage.get("en");
    const expectedStructure = structureKey(english.modules);
    for (const languageCode of languages) {
      const locale = byLanguage.get(languageCode);
      if (locale.courseId !== courseId || locale.version !== course.version ||
          locale.scope !== "shared" || locale.guideCurated === true ||
          !locale.availableLanguages?.includes("en") ||
          !locale.availableLanguages?.includes("hi") ||
          !locale.availableLanguages?.includes("bn") ||
          JSON.stringify(locale.presentation) !== JSON.stringify(course.presentation) ||
          typeof locale.title !== "string" || !locale.title.trim() ||
          typeof locale.introduction !== "string" || !locale.introduction.trim() ||
          typeof locale.editorialNote !== "string" || !locale.editorialNote.trim() ||
          !hasValidModules(locale.modules) || structureKey(locale.modules) !== expectedStructure) {
        throw new Error(`Export file failed validation for course ${courseId} (${languageCode}).`);
      }
    }
    books.push({
      courseId,
      version: course.version,
      presentation: course.presentation,
      locales: languages.map((languageCode) => byLanguage.get(languageCode)),
    });
  }
  return books;
}

const books = inputFile
  ? await collectBooksFromFile(inputFile)
  : await collectPublishedBooks();
if (!books) process.exit(2);

const localeCount = books.reduce((sum, book) => sum + book.locales.length, 0);
console.log(`Ready to transfer ${books.length} shared course books and ${localeCount} language editions.`);
console.log("Only textbook rows will be copied. Learners, guides, enrollments, messages, and guide-private editions are excluded.");

if (!apply) {
  console.log("Dry run only: no database connection was opened and no rows were written. Re-run with --apply to import.");
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Set it securely to the external PostgreSQL database before using --apply.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const target = await client.query("SELECT current_database() AS database_name");
  console.log(`Target database: ${target.rows[0]?.database_name ?? "(name unavailable)"}`);
  await client.query("BEGIN");

  const existing = await client.query(
    "SELECT course_id, version, status FROM learning_study_book_editions WHERE guide_id IS NULL AND course_id = ANY($1::text[])",
    [books.map((book) => book.courseId)],
  );
  const sourceVersions = new Map(books.map((book) => [book.courseId, book.version]));
  const conflicts = existing.rows.filter((row) =>
    row.status === "published" && Number(row.version) !== sourceVersions.get(row.course_id));
  if (conflicts.length) {
    throw new Error(`Target has a different published shared version for: ${conflicts.map((row) => `${row.course_id} (v${row.version})`).join(", ")}. Nothing was imported.`);
  }

  let editionCount = 0;
  let importedLocaleCount = 0;
  for (const book of books) {
    const editionResult = await client.query(
      `INSERT INTO learning_study_book_editions
         (id, course_id, guide_id, created_by, version, status, presentation, created_at, updated_at, published_at)
       VALUES ($1, $2, NULL, NULL, $3, 'published', $4::jsonb, NOW(), NOW(), NOW())
       ON CONFLICT (course_id, version) WHERE guide_id IS NULL
       DO UPDATE SET status = 'published', presentation = EXCLUDED.presentation,
         updated_at = NOW(), published_at = COALESCE(learning_study_book_editions.published_at, NOW())
       RETURNING id`,
      [randomUUID(), book.courseId, book.version, JSON.stringify(book.presentation)],
    );
    const editionId = editionResult.rows[0]?.id;
    if (!editionId) throw new Error(`Could not import shared edition ${book.courseId}.`);
    editionCount++;

    for (const locale of book.locales) {
      await client.query(
        `INSERT INTO learning_study_book_locales
           (edition_id, language_code, title, introduction, editorial_note, modules, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
         ON CONFLICT (edition_id, language_code)
         DO UPDATE SET title = EXCLUDED.title, introduction = EXCLUDED.introduction,
           editorial_note = EXCLUDED.editorial_note, modules = EXCLUDED.modules, updated_at = NOW()`,
        [editionId, locale.languageCode, locale.title, locale.introduction, locale.editorialNote, JSON.stringify(locale.modules)],
      );
      importedLocaleCount++;
    }
  }

  await client.query("COMMIT");
  console.log(`Imported ${editionCount} shared editions and ${importedLocaleCount} language editions.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  const message = error instanceof Error ? error.message : String(error);
  if (/relation .* does not exist|undefined_table/i.test(message)) {
    console.error("The external database is missing the course-book tables. Apply the Drizzle schema there first with `pnpm --filter @workspace/db run push`.");
  }
  console.error(`Transfer stopped; the import transaction was rolled back. ${message}`);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
