import { contentDocuments, db } from "@workspace/db";
import { coursesV1 } from "@workspace/contracts";
import { Code, ConnectError } from "@connectrpc/connect";
import { findLessons, publishedEdition, publishedLessonExists, studyModule } from "../lib/study-queries";
import { defineRpc } from "../lib/rpc/define";
import { SERVICES } from "../services/registry";

export const coursesRpc = defineRpc({
  owner: "courses",
  service: coursesV1.CatalogueService,
  callers: {
    // Every process keeps a copy of the catalogue (src/lib/content-loader.ts).
    getSnapshot: [...SERVICES],
  },
  impl: {
    async getSnapshot() {
      const rows = await db.select({
        kind: contentDocuments.kind, key: contentDocuments.key, position: contentDocuments.position, body: contentDocuments.body,
      }).from(contentDocuments);
      return { documents: rows.map((row) => ({ kind: row.kind, key: row.key, position: row.position, bodyJson: JSON.stringify(row.body) })) };
    },
  },
});

export const studyBookRpc = defineRpc({
  owner: "courses",
  service: coursesV1.StudyBookService,
  callers: {
    // Learning's study help (teach-back) and progress check the published book.
    getStudyModule: ["learning"],
    lessonExists: ["learning"],
    // Reels link to lessons.
    findLessons: ["reels"],
  },
  impl: {
    async getStudyModule({ courseId, guideId, languageCode, moduleId }) {
      if (!courseId || !languageCode || !moduleId) throw new ConnectError("Give courseId, languageCode and moduleId.", Code.InvalidArgument);
      const edition = await publishedEdition(courseId, guideId || undefined);
      if (!edition) return { found: false };
      const module = await studyModule(edition.id, languageCode, moduleId);
      return { found: true, editionId: edition.id, moduleJson: module ? JSON.stringify(module) : "" };
    },
    async lessonExists({ courseId, guideId, lessonId }) {
      if (!courseId || !lessonId) throw new ConnectError("Give courseId and lessonId.", Code.InvalidArgument);
      return { exists: await publishedLessonExists(courseId, guideId, lessonId) };
    },
    async findLessons({ query, courseId, lessonId, limit }) {
      const rows = await findLessons({ q: query || undefined, courseId: courseId || undefined, lessonId: lessonId || undefined }, Math.min(Math.max(limit || 20, 1), 100));
      return { lessons: rows.map((row) => ({ courseId: row.course_id, lessonId: row.lesson_id, title: row.title, moduleTitle: row.module_title })) };
    },
  },
});
