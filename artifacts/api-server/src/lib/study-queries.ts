import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db, studyBookEditions as editions, studyBookLocales as locales, type StudyBookLessonContent, type StudyBookModuleContent } from "@workspace/db";
import type { StudyOutlineModule } from "@workspace/api-zod";

// Only the assignment checked by the server may select a guide edition.
export async function publishedEdition(courseId: string, guideId?: string) {
  const shared = isNull(editions.guideId);
  const [edition] = await db.select().from(editions).where(and(
    eq(editions.courseId, courseId), eq(editions.status, "published"),
    guideId ? or(eq(editions.guideId, guideId), shared) : shared,
  )).orderBy(sql`${editions.guideId} is null`, desc(editions.version)).limit(1);
  return edition;
}

export function editionLanguages(editionId: string) {
  return db.select({ languageCode: locales.languageCode }).from(locales)
    .where(eq(locales.editionId, editionId)).orderBy(locales.languageCode);
}

function localeFilter(editionId: string, language: string) {
  return and(eq(locales.editionId, editionId), eq(locales.languageCode, language));
}

// Project inside PostgreSQL. The multi-megabyte JSONB column never travels to
// Node for a contents page, a single lesson, or a reading-position check.
export async function studyOutline(editionId: string, language: string) {
  const [outline] = await db.select({
    languageCode: locales.languageCode,
    title: locales.title,
    introduction: locales.introduction,
    editorialNote: locales.editorialNote,
    frontMatter: locales.frontMatter,
    modules: sql<StudyOutlineModule[]>`(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m->'id', 'title', m->'title', 'extended', m->'extended', 'objectives', m->'objectives',
        'lessons', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', l->'id', 'title', l->'title', 'minutes', l->'minutes',
            'videoCount', (select count(*) from jsonb_array_elements(l->'blocks') b
              where b->>'type' = 'video' and b->>'videoUrl' ~ '^(/api/|https://)')
          ) order by li), '[]'::jsonb)
          from jsonb_array_elements(m->'lessons') with ordinality as lessons(l, li)
        )
      ) order by mi), '[]'::jsonb)
      from jsonb_array_elements(${locales.modules}) with ordinality as modules(m, mi)
    )`,
  }).from(locales).where(localeFilter(editionId, language));
  return outline;
}

export async function studyLesson(editionId: string, language: string, lessonId: string) {
  const [row] = await db.select({
    lesson: sql<StudyBookLessonContent | null>`jsonb_path_query_first(
      ${locales.modules}, '$[*].lessons[*] ? (@.id == $id)', jsonb_build_object('id', ${lessonId}::text)
    )`,
  }).from(locales).where(localeFilter(editionId, language));
  return row?.lesson;
}

export async function studyModule(editionId: string, language: string, moduleId: string) {
  const [row] = await db.select({
    module: sql<StudyBookModuleContent | null>`jsonb_path_query_first(
      ${locales.modules}, '$[*] ? (@.id == $id)', jsonb_build_object('id', ${moduleId}::text)
    )`,
  }).from(locales).where(localeFilter(editionId, language));
  return row?.module;
}

export async function publishedLessonExists(courseId: string, guideId: string, lessonId: string) {
  const edition = await publishedEdition(courseId, guideId);
  if (!edition) return false;
  const [row] = await db.select({ found: sql<boolean>`jsonb_path_exists(
    ${locales.modules}, '$[*].lessons[*] ? (@.id == $id)', jsonb_build_object('id', ${lessonId}::text)
  )` }).from(locales).where(localeFilter(edition.id, "en"));
  return !!row?.found;
}
