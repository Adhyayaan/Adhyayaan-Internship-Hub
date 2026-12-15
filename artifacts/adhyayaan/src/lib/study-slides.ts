import type { CourseStudyBookLesson, StudyBookBlock, StudyOutline } from '@workspace/api-client-react';

type Point = { title: string; detail: string; value?: string };
type Picture = { src: string; alt: string };

export function orderedLessons(outline: StudyOutline) {
  let index = 0;
  return outline.modules.flatMap((module, moduleIndex) =>
    module.lessons.map((lesson, lessonIndex) => ({ module, lesson, moduleIndex, lessonIndex, index: index++ })),
  );
}

export type FlatLesson = ReturnType<typeof orderedLessons>[number];

function clean(text?: string | null) {
  return text?.replace(/\s+/g, ' ').trim() ?? '';
}

// Keep a complete thought when a caption or a definition spans several sentences.
function short(text?: string | null, limit = 160) {
  const value = clean(text);
  if (value.length <= limit) return value;
  const first = value.match(/^.{12,}?[.!?।](?=\s|$)/u)?.[0];
  if (first && first.length <= limit) return first;
  const words = value.slice(0, limit - 1).replace(/\s+\S*$/, '');
  return words + '…';
}

function localPicture(name: string | undefined, alt: string, baseUrl: string): Picture | undefined {
  if (!name || !/^[a-z0-9-]+\.(?:svg|webp|png|jpe?g)$/.test(name)) return;
  return { src: `${baseUrl}api/study-images/${name}`, alt };
}

// The reader API supplies sanitized fieldbook markup. Inspect it in a detached
// template so off-slide images never load. Only text and approved image names
// leave the template, never the original markup.
function fieldbook(blocks: StudyBookBlock[], baseUrl: string) {
  const html = blocks.filter((b) => b.type === 'html').map((b) => b.html).join('');
  if (!html) return;
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  const figure = root.querySelector('figure.fieldbook-illustration') ?? root.querySelector('figure img')?.closest('figure');
  const image = figure?.querySelector('img');
  const name = image?.getAttribute('src')?.match(/^\/(?:study|api\/study-images)\/([^/]+)$/)?.[1];
  const facts = Array.from(root.querySelectorAll('.fieldbook-deliverable'), (node) => ({
    value: clean(node.querySelector('.fieldbook-big')?.textContent),
    title: clean(node.querySelector('strong')?.textContent),
    detail: short(node.querySelector('span:last-child')?.textContent),
  })).filter((point) => point.value && point.title && point.detail);
  return {
    title: clean(root.querySelector('.fieldbook-brief h2')?.textContent),
    caption: clean(figure?.querySelector('figcaption')?.textContent),
    image: localPicture(name, image?.getAttribute('alt') ?? '', baseUrl),
    brief: clean(root.querySelector('.fieldbook-brief h2 + p')?.textContent),
    headings: Array.from(root.querySelectorAll('h2, h3'), (node) => ({
      title: clean(node.textContent),
      detail: short(node.nextElementSibling?.matches('p') ? node.nextElementSibling.textContent : ''),
    })),
    facts,
  };
}

function keyPoints(blocks: StudyBookBlock[], headings: Point[]): Point[] {
  const terms = blocks.flatMap((block) => block.terms ?? []).map(({ term, definition }) => ({
    title: clean(term), detail: short(definition),
  }));
  const steps = blocks.flatMap((block) => block.steps ?? []).map((step) => ({
    title: clean(step.title), detail: short(step.body ?? step.description),
  }));
  const highlights = blocks.map((block) => ({
    title: clean(block.heading), detail: short(block.takeaway || block.body || block.prompt || block.explanation),
  }));
  const points = [...terms, ...steps, ...highlights, ...headings].filter((point) => point.title && point.detail);
  const unique = points.filter((point, i) => points.findIndex((other) => other.title === point.title) === i);
  const concise = unique.filter((point) => point.title.length <= 44 && !point.detail.endsWith('…'));
  return (concise.length >= 3 ? concise : unique).slice(0, 3);
}

export function buildStudySlide(lesson: CourseStudyBookLesson, baseUrl = '/') {
  const { blocks } = lesson;
  const page = fieldbook(blocks, baseUrl);
  const visual = blocks.find((block) => block.type === 'visual');
  const header = lesson.headerImage;
  const image = page?.image ?? (visual?.imageUrl && /^(?:\/api\/|https:\/\/)/.test(visual.imageUrl)
    ? { src: visual.imageUrl, alt: visual.altText ?? '' }
    : localPicture(header?.name, header?.alt ?? '', baseUrl));
  const facts = (page?.facts ?? []).map((point) => ({
    ...point,
    // Labels sometimes repeat their callout (e.g. “Charts” and “Charts and tables”).
    value: point.title.startsWith(point.value) ? '' : point.value,
  }));
  const points: Point[] = facts.length >= 2 ? facts.slice(0, 3) : keyPoints(blocks, page?.headings ?? []);
  const labels = visual?.labels?.length ? visual.labels : blocks.flatMap((b) => b.items ?? []).slice(0, 4);
  const takeaway = page?.caption || visual?.caption || blocks.find((b) => b.takeaway)?.takeaway ||
    page?.brief || visual?.description || blocks.find((b) => b.type === 'paragraph')?.body || blocks.find((b) => b.prompt)?.prompt ||
    page?.headings.find((h) => h.detail)?.detail || lesson.questions.understand;
  const quiz = blocks.flatMap((block) => block.questions ?? [])
    .find((q) => q.prompt.length <= 200 && q.options.length >= 2 && q.options.length <= 4 && q.options[q.answer] && q.options.every((o) => o.length <= 125));
  return {
    title: short(page?.title || lesson.title, 100),
    takeaway: short(takeaway, 175),
    image,
    diagram: {
      title: short(visual?.heading || blocks.find((b) => b.items?.length)?.heading, 75),
      flow: visual?.visualKind === 'process' || visual?.visualKind === 'flow',
      labels: labels.slice(0, 8).map((label) => short(label, 58)).filter(Boolean),
    },
    points,
    quiz: quiz && { ...quiz, explanation: short(quiz.explanation) },
  };
}

export type StudySlide = ReturnType<typeof buildStudySlide>;
