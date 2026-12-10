import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { authoredLessonBlocks, canonicalStudyHtml, studyHtmlHeadings } from "./study-book-html.ts";

test("lesson HTML keeps editorial markup and rejects executable elements and attributes", () => {
  const clean = '<section class="fieldbook-brief"><h2>Planning &amp; consent</h2><p>Explain your purpose.</p></section>';
  assert.equal(canonicalStudyHtml(clean), clean);
  assert.deepEqual(studyHtmlHeadings(clean), ["Planning & consent"]);
  assert.throws(() => canonicalStudyHtml("<p>Lesson</p><script></script>"), /Unsupported lesson HTML element/);
  assert.throws(() => canonicalStudyHtml('<p style="color:red">Lesson</p>'), /Unsupported lesson HTML attribute/);
  assert.throws(() => canonicalStudyHtml('<section class="unscoped"><p>Lesson</p></section>'), /Unsupported lesson HTML attribute/);
  assert.throws(() => canonicalStudyHtml("<svg></svg>"), /Unsupported lesson HTML element/);
});

test("lesson images come only from the study folder and always carry a description", () => {
  assert.equal(
    canonicalStudyHtml('<figure class="fieldbook-figure"><img src="/study/houses.svg" alt="Sixty houses" width="260" height="170"><figcaption>Who you ask</figcaption></figure>'),
    '<figure class="fieldbook-figure"><img src="/study/houses.svg" alt="Sixty houses" width="260" height="170" loading="lazy" decoding="async"><figcaption>Who you ask</figcaption></figure>',
  );
  const clean = canonicalStudyHtml('<p>Map</p><img src="/study/houses.svg" alt="x">');
  assert.equal(canonicalStudyHtml(clean), clean);
  assert.throws(() => canonicalStudyHtml('<img src="https://example.com/x.png" alt="x">'), /study folder/);
  assert.throws(() => canonicalStudyHtml('<img src="/study/../secret.png" alt="x">'), /study folder/);
  assert.throws(() => canonicalStudyHtml('<img src="javascript:alert(1)" alt="x">'), /study folder/);
  assert.throws(() => canonicalStudyHtml('<img src="/study/x.svg" alt=" ">'), /description/);
  assert.throws(() => canonicalStudyHtml('<img src="/study/x.svg" alt="x" onerror="alert(1)">'), /Unsupported lesson HTML attribute/);
  assert.throws(() => canonicalStudyHtml('<img src="/study/x.svg" alt="x" width="100%">'), /Unsupported lesson HTML attribute/);
});

test("chapter conversion keeps each existing quiz, checklist and media block in order", () => {
  const retained = new Set(["animation", "checklist", "code", "glossary", "quiz", "video", "visual"]);
  const source = new URL("../content-seed/course-books/01/", import.meta.url);
  for (const id of ["01-1-l1", "01-1-l2", "01-1-l3"]) {
    const lesson = JSON.parse(readFileSync(new URL(`lessons/${id}.json`, source), "utf8"));
    const html = readFileSync(new URL(`html/${id}.html`, source), "utf8");
    const blocks = authoredLessonBlocks(html, lesson.blocks);
    assert.equal(blocks[0]?.type, "html");
    assert.match(blocks[0].html, /What you will prepare/);
    assert.deepEqual(blocks.filter((block) => block.type !== "html"), lesson.blocks.filter((block) => retained.has(block.type)));
  }
});

test("HTML imports reject missing or duplicated embedded blocks", () => {
  const blocks = [{ type: "quiz" }];
  assert.throws(() => authoredLessonBlocks("<p>Plan the visit.</p>", blocks), /place each interactive/);
  assert.throws(() => authoredLessonBlocks("<p>Plan the visit.</p><!-- study-block:0 --><!-- study-block:0 -->", blocks), /Invalid lesson block reference/);
});
