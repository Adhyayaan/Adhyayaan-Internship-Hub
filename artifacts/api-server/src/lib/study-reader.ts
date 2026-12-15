import type { StudyBookLessonContent } from "@workspace/db";
import { canonicalStudyHtml } from "./study-book-html.ts";
import { studyVideo } from "./study-video.ts";

// Key by exact input so publication never reuses an earlier edit. Only sanitized
// markup is shared, never permissions, video details or personal progress.
const cleaned = new Map<string, string>();
function cleanHtml(source: string) {
  const cached = cleaned.get(source);
  if (cached !== undefined) return cached;
  const html = canonicalStudyHtml(source);
  if (source.length <= 48000) {
    if (cleaned.size >= 128) cleaned.delete(cleaned.keys().next().value!);
    cleaned.set(source, html);
  }
  return html;
}

export function readerLesson(lesson: StudyBookLessonContent, audience: "student" | "editor") {
  return {
    ...lesson,
    blocks: lesson.blocks.map((block) => {
      if (block.type === "video") return studyVideo(block, audience);
      if (block.type !== "html") return block;
      try {
        return { ...block, html: cleanHtml(block.html) };
      } catch {
        return { type: "paragraph" as const, body: "This lesson section is unavailable." };
      }
    }),
  };
}
