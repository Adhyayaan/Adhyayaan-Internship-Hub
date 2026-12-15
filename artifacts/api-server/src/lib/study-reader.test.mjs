import assert from "node:assert/strict";
import test from "node:test";
import { readerLesson } from "./study-reader.ts";

test("repeated lesson reads preserve block indexes and only share clean HTML", () => {
  const lesson = { blocks: [
    { type: "html", html: '<p>Safe</p><!-- comment -->' },
    { type: "html", html: '<p onclick="run()">Unsafe</p>' },
    { type: "video", heading: "Demo", videoUrl: "/api/demo", transcript: "editor only" },
    { type: "video", transcript: "unpublished" },
  ] };
  const editor = readerLesson(lesson, "editor");
  const student = readerLesson(lesson, "student");
  assert.equal(editor.blocks[2].transcript, "editor only");
  assert.equal(student.blocks[0].html, "<p>Safe</p>");
  assert.equal(student.blocks[1].type, "paragraph");
  assert.equal(student.blocks[2].transcript, undefined);
  assert.equal(student.blocks[2].videoUrl, "/api/demo");
  assert.deepEqual(student.blocks[3], { type: "video" });
  assert.equal(lesson.blocks[2].transcript, "editor only");
});
