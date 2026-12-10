import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { StudyBookBlock, StudyBookModuleContent } from "@workspace/db";
import { parseHTML } from "linkedom";

const elements = new Set([
  "section", "aside", "div", "h2", "h3", "h4", "p", "span", "strong", "em", "small",
  "blockquote", "ul", "ol", "li", "dl", "dt", "dd", "details", "summary",
  "table", "caption", "thead", "tbody", "tr", "th", "td", "br", "hr", "sup", "sub",
  "figure", "figcaption", "img",
]);
const voidElements = new Set(["br", "hr", "img"]);
/** Lesson images come only from the web app's own study folder, never another site. */
// Stored lesson HTML names an image /study/<name>; the reader loads it from /api/study-images/<name>.
const studyImageSource = /^\/(?:api\/study-images|study)\/([a-z0-9-]+\.(?:svg|webp|png|jpe?g))$/;
const embeddedBlocks = new Set(["animation", "checklist", "code", "glossary", "quiz", "video", "visual"]);
const markerPattern = /<!--\s*study-block:(\d+)\s*-->/g;

type LessonNode = {
  nodeType: number;
  textContent: string | null;
  childNodes: ArrayLike<LessonNode>;
};

type LessonElement = LessonNode & {
  localName: string;
  namespaceURI: string;
  attributes: ArrayLike<{ name: string; value: string }>;
  classList: { contains(name: string): boolean };
};

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Accepts editorial markup and serializes only permitted elements and attributes. */
export function canonicalStudyHtml(source: string): string {
  const { document } = parseHTML(`<!doctype html><html><head></head><body>${source}</body></html>`);
  function render(node: LessonNode): string {
    if (node.nodeType === 3) return escapeHtml(node.textContent ?? "");
    if (node.nodeType === 8) return "";
    if (node.nodeType !== 1) throw new Error("Use standard HTML lesson elements.");
    const element = node as LessonElement;
    const tag = element.localName.toLowerCase();
    if (!elements.has(tag) || element.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      throw new Error(`Unsupported lesson HTML element <${tag}>.`);
    }
    if (tag === "img") return `<img${imageAttributes(element)}>`;
    const attributes = Array.from(element.attributes, ({ name, value }) => {
      if (name === "class" && value.split(/\s+/).every((token) => /^fieldbook-[a-z0-9-]+$/.test(token))) {
        return ` class="${value}"`;
      }
      if (tag === "details" && name === "open") return " open";
      if (tag === "th" && name === "scope" && (value === "col" || value === "row")) return ` scope="${value}"`;
      if (tag === "div" && name === "tabindex" && value === "0" && element.classList.contains("fieldbook-table-scroll")) {
        return ' tabindex="0"';
      }
      throw new Error(`Unsupported lesson HTML attribute "${name}".`);
    }).join("");
    if (voidElements.has(tag)) return `<${tag}${attributes}>`;
    return `<${tag}${attributes}>${Array.from(node.childNodes, render).join("")}</${tag}>`;
  }
  const html = Array.from(document.body.childNodes, render).join("").trim();
  if (!html || !document.body.textContent?.trim()) throw new Error("Add text to the HTML section.");
  if (html.length > 48000) throw new Error("Split the HTML into sections of at most 48,000 characters.");
  return html;
}

function imageAttributes(element: LessonElement): string {
  const values = new Map(Array.from(element.attributes, ({ name, value }) => [name, value]));
  const image = (values.get("src") ?? "").match(studyImageSource)?.[1];
  const alt = values.get("alt")?.trim() ?? "";
  if (!image) throw new Error("Lesson images must use a file in the study folder.");
  if (!alt) throw new Error("Give every lesson image a description in its alt attribute.");
  let output = ` src="/study/${image}" alt="${escapeHtml(alt)}"`;
  for (const [name, value] of values) {
    // loading and decoding are added below; accepting them keeps cleaning already-clean HTML a no-op.
    if (name === "src" || name === "alt" || (name === "loading" && value === "lazy") || (name === "decoding" && value === "async")) continue;
    if ((name === "width" || name === "height") && /^\d{1,4}$/.test(value)) output += ` ${name}="${value}"`;
    else if (name === "class" && value.split(/\s+/).every((token) => /^fieldbook-[a-z0-9-]+$/.test(token))) output += ` class="${value}"`;
    else throw new Error(`Unsupported lesson HTML attribute "${name}".`);
  }
  return `${output} loading="lazy" decoding="async"`;
}

export function studyHtmlHeadings(source: string): string[] {
  const { document } = parseHTML(source);
  const headings = document.querySelectorAll("h2, h3, h4") as ArrayLike<LessonNode>;
  return Array.from(headings, (heading) => heading.textContent?.trim() ?? "").filter(Boolean);
}

export function authoredLessonBlocks(source: string, blocks: StudyBookBlock[]): StudyBookBlock[] {
  const used = new Set<number>();
  const authored: StudyBookBlock[] = [];
  const pieces = source.split(markerPattern);
  for (const [index, piece] of pieces.entries()) {
    if (index % 2 === 0) {
      if (piece.trim()) authored.push({ type: "html", html: canonicalStudyHtml(piece) });
      continue;
    }
    const blockIndex = Number(piece);
    const block = blocks[blockIndex];
    if (!block || !embeddedBlocks.has(block.type) || used.has(blockIndex)) {
      throw new Error(`Invalid lesson block reference ${piece}.`);
    }
    used.add(blockIndex);
    authored.push(block);
  }
  if (blocks.some((block, index) => embeddedBlocks.has(block.type) && !used.has(index))) {
    throw new Error("The HTML lesson must place each interactive or media block.");
  }
  if (!authored.some((block) => block.type === "html")) throw new Error("Add HTML lesson content.");
  return authored;
}

/** Every lesson that has an authored page in `<book>/html/<lesson id>.html` gets that page in place of its plain blocks. */
export function loadAuthoredLessons(bookDirectory: string, modules: StudyBookModuleContent[]): StudyBookModuleContent[] {
  return modules.map((module) => ({
    ...module,
    lessons: module.lessons.map((lesson) => {
      const file = join(bookDirectory, "html", lesson.id + ".html");
      return existsSync(file) ? { ...lesson, blocks: authoredLessonBlocks(readFileSync(file, "utf8"), lesson.blocks) } : lesson;
    }),
  }));
}

export function validateStudyModuleHtml(modules: StudyBookModuleContent[]): StudyBookModuleContent[] {
  return modules.map((module) => ({
    ...module,
    lessons: module.lessons.map((lesson) => ({
      ...lesson,
      blocks: lesson.blocks.map((block) => block.type === "html"
        ? { ...block, html: canonicalStudyHtml(block.html) }
        : block),
    })),
  }));
}
