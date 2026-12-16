import type { slideCopy } from './study-slide-copy';
import type { CourseStudyBookLesson, StudyBookBlock, StudyOutline } from '@workspace/api-client-react';

type Point = { title: string; detail: string; value?: string; full?: string; tag?: string };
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

// Keep the full sentence when a length cut would leave a fragment.
// The card can wrap and the deck supports scrolling on small screens.
function complete(text?: string | null, limit = 135) {
  const value = clean(text);
  if (value.length <= limit) return value;
  const first = value.match(/^.{12,}?[.!?।](?=\s|$)/u)?.[0];
  return first || value;
}

// Keep a complete thought when a caption or a definition spans several sentences.
function short(text?: string | null, limit = 130) {
  const value = clean(text);
  if (value.length <= limit) return value;
  const first = complete(value, limit);
  if (first.length <= limit) return first;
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
  const figures = root.querySelectorAll('figure.fieldbook-illustration img');
  const pictures = Array.from(figures.length ? figures : root.querySelectorAll('figure img')).flatMap((img) => {
    const name = img.getAttribute('src')?.match(/^\/(?:study|api\/study-images)\/([^/]+)$/)?.[1];
    const image = localPicture(name, img.getAttribute('alt') ?? '', baseUrl);
    const caption = clean(img.closest('figure')?.querySelector('figcaption')?.textContent);
    const title = clean(img.closest('section')?.querySelector('h2, h3')?.textContent);
    return image ? [{ image, title, caption }] : [];
  });
  const example = root.querySelector('.fieldbook-example');
  // A case study can also contain a chart whose numeric labels are list items.
  const steps = Array.from(example?.querySelectorAll('.fieldbook-checks > li, .fieldbook-stages > li') ?? []).flatMap((item) => {
    const title = clean(item.querySelector('strong')?.textContent);
    const text = clean(item.textContent);
    if (!title || !text.startsWith(title)) return [];
    const detail = text.slice(title.length).trim();
    return detail ? [{ title, detail }] : [];
  });
  const mistakes = Array.from(root.querySelectorAll('.fieldbook-mistakes li')).flatMap((item) => {
    const title = clean(item.querySelector('.fieldbook-wrong, strong')?.textContent);
    const detail = clean(item.querySelector('.fieldbook-right')?.textContent) || clean(item.textContent).slice(title.length).trim();
    return title && detail ? [{ title, detail }] : [];
  }).slice(0, 3);
  const facts = Array.from(root.querySelectorAll('.fieldbook-deliverable'), (node) => ({
    value: clean(node.querySelector('.fieldbook-big')?.textContent),
    title: clean(node.querySelector('strong')?.textContent),
    detail: short(node.querySelector('span:last-child')?.textContent),
  })).filter((point) => point.value && point.title && point.detail);
  return {
    title: clean(root.querySelector('.fieldbook-brief h2')?.textContent),
    pictures,
    example: { title: clean(example?.querySelector('h2')?.textContent), steps },
    mistakes,
    mistakesTitle: short(root.querySelector('.fieldbook-mistakes-box h2')?.textContent, 90),
    brief: clean(root.querySelector('.fieldbook-brief h2 + p')?.textContent),
    headings: Array.from(root.querySelectorAll('h2, h3'), (node) => ({
      title: clean(node.textContent),
      detail: short(node.nextElementSibling?.matches('p') ? node.nextElementSibling.textContent : ''),
    })),
    facts,
  };
}

function keyPoints(blocks: StudyBookBlock[], headings: Point[], reviewed: boolean): Point[] {
  const terms = blocks.flatMap((block) => block.terms ?? []).map(({ term, definition }) => ({
    title: clean(term), detail: reviewed ? clean(definition) : short(definition),
  }));
  const steps = blocks.flatMap((block) => block.steps ?? []).map((step) => ({
    title: clean(step.title), detail: short(step.body ?? step.description),
  }));
  const highlights = blocks.map((block) => ({
    title: clean(block.heading), detail: short(block.takeaway || block.body || block.prompt || block.explanation),
  }));
  const points = [...terms, ...steps, ...highlights, ...headings].filter((point) => point.title && point.detail);
  const unique = points.filter((point, i) => points.findIndex((other) => other.title === point.title) === i);
  // Keep terms in source order across translations, regardless of word length.
  if (reviewed) return unique.slice(0, 3);
  const concise = unique.filter((point) => point.title.length <= 44 && !point.detail.endsWith('…'));
  return (concise.length >= 3 ? concise : unique).slice(0, 3);
}

// A stable section ID keeps the same topic selected across translations.
type Diagram = { title: string; flow: boolean; compare: boolean; labels: string[] };

// "Integrity: true and complete?" or "GSTR-1 (by the 11th)" become a short title and a note.
export function splitLabel(label: string) {
  const colon = label.match(/^([^:：]{2,40})[:：]\s*(.+)$/u);
  if (colon) return { title: colon[1]!.trim(), note: colon[2]!.trim() };
  const bracket = label.match(/^(.{2,}?)\s*\(([^()]+)\)$/u);
  if (bracket) return { title: bracket[1]!.trim(), note: bracket[2]!.trim() };
  return { title: label, note: '' };
}
export type VisualSlide = {
  kind: 'overview' | 'visual'; id: string; title: string; takeaway: string;
  image?: Picture; diagram: Diagram; points: Point[];
};
export type StudySlide = VisualSlide
  | { kind: 'concepts' | 'mistakes' | 'example'; id: string; title: string; points: Point[]; takeaway?: string; start?: number }
  | { kind: 'practice'; id: string; title: string; items: string[] }
  | { kind: 'quiz'; id: string; title: string; quiz: NonNullable<StudyBookBlock['questions']>[number] };

function diagramFor(visual: StudyBookBlock | undefined, label: (s: string) => string): Diagram {
  return {
    title: short(visual?.heading, 90),
    flow: visual?.visualKind === 'process' || visual?.visualKind === 'flow',
    compare: visual?.visualKind === 'comparison',
    labels: (visual?.labels ?? visual?.items ?? []).slice(0, 8).map(label).filter(Boolean),
  };
}

// A worked-example step shows its opening sentence; the rest stays one tap away,
// and a closing "(Integrity.)" becomes a tag instead of trailing text.
function exampleStep(title: string, text: string, reviewed: boolean, preview?: string): Point {
  let body = clean(text);
  const tag = body.match(/\s*\(([^()]{2,80})\)\s*[.।]?$/u);
  if (tag) body = body.slice(0, tag.index).trim();
  const detail = preview ?? (reviewed ? complete(body, 140) : short(body, 160));
  return {
    title: reviewed ? clean(title) : short(title, 64), detail,
    full: detail === body ? undefined : body,
    tag: tag?.[1]?.replace(/[.।]$/u, '').trim(),
  };
}

function pictureFor(visual?: StudyBookBlock): Picture | undefined {
  if (visual?.imageUrl && /^(?:\/api\/|https:\/\/)/.test(visual.imageUrl)) {
    return { src: visual.imageUrl, alt: visual.altText ?? '' };
  }
  return undefined;
}

// Derive a presentation entirely from the selected lesson. Only the visible
// slide mounts its image, and moving between topics never fetches a lesson.
export function buildLessonDeck(lesson: CourseStudyBookLesson, baseUrl = '/', language = 'en', editor?: typeof slideCopy) {
  const { blocks } = lesson;
  const page = fieldbook(blocks, baseUrl);
  const copy = editor?.(language, lesson.id, page?.title);
  const text = (value: string) => copy ? copy.text(value) : value;
  const summary = (value: string | undefined, limit = 130) =>
    copy ? complete(text(clean(value)), limit) : short(value, limit);
  const label = (value: string) => copy ? copy.term(value) : short(value, 58);
  const visuals = blocks.filter((block) => block.type === 'visual' && (block.labels?.length || pictureFor(block)));
  const visual = visuals[0];
  const header = lesson.headerImage;
  const image = page?.pictures[0]?.image ?? localPicture(header?.name, header?.alt ?? '', baseUrl) ?? pictureFor(visual);
  const facts = (page?.facts ?? []).map((point) => ({
    ...point,
    value: point.title.startsWith(point.value) ? '' : point.value,
  }));
  const points = facts.length >= 2 ? facts.slice(0, 3) : keyPoints(blocks, page?.headings ?? [], !!copy);
  const takeaway = page?.pictures[0]?.caption || page?.brief || visual?.caption ||
    blocks.find((b) => b.takeaway)?.takeaway || visual?.description || blocks.find((b) => b.type === 'paragraph')?.body ||
    blocks.find((b) => b.prompt)?.prompt || page?.headings.find((h) => h.detail)?.detail || lesson.questions.understand;
  const slides: StudySlide[] = [{
    id: 'overview', kind: 'overview', title: copy?.title ?? short(page?.title || lesson.title, 100),
    takeaway: copy?.takeaway ?? short(takeaway, 135), image,
    points: copy ? points.map((p) => ({ ...p, title: copy.term(p.title), detail: complete(text(p.detail)) })) : points,
    diagram: diagramFor(visual ?? blocks.find((b) => b.items?.length), label),
  }];

  let visualIndex = 0;
  visuals.forEach((block, i) => {
    const picture = pictureFor(block);
    if (i === 0 && (!image || image.src === picture?.src)) return;
    const diagram = diagramFor(block, label);
    slides.push({
      id: 'visual-' + i, kind: 'visual', title: copy?.visuals?.[visualIndex++] ?? (diagram.title || lesson.title),
      takeaway: summary(block.caption || lesson.questions.understand), image: picture,
      diagram: { ...diagram, title: '' }, points: [],
    });
  });
  page?.pictures.slice(1).forEach(({ image, title, caption }, i) => {
    slides.push({
      id: 'picture-' + i, kind: 'visual', title: copy?.visuals?.[visualIndex++] ?? short(title || lesson.title, 100),
      takeaway: summary(caption || image.alt, 135), image, diagram: diagramFor(undefined, label), points: [],
    });
  });

  const example = blocks.find((b) => b.type === 'worked_example' && b.steps?.length);
  const steps = example?.steps?.map((step) => ({ title: step.title, detail: step.body || step.description })) ??
    page?.example.steps ?? [];
  // Balance long examples across slides, keeping the conclusion and numbering.
  for (let start = 0; start < steps.length;) {
    const remaining = steps.length - start;
    const end = start + (remaining === 4 ? 2 : Math.min(3, remaining));
    slides.push({
      id: 'example-' + start, kind: 'example', start,
      title: summary(example?.heading || page?.example.title, 90),
      takeaway: end === steps.length ? summary(example?.takeaway) : undefined,
      points: steps.slice(start, end).map((step) => {
        const title = clean(step.title);
        return exampleStep(text(title), text(clean(step.detail)), !!copy, copy?.examples?.[title]);
      }),
    });
    start = end;
  }

  const glossary = blocks.find((b) => b.terms?.length);
  const extra = (glossary?.terms ?? []).map(({ term, definition }) => ({
    title: clean(term), detail: summary(definition, 120),
  }));
  const concepts = (extra.length ? extra : page?.headings ?? blocks.map((block) => ({
    title: clean(block.heading), detail: short(block.body || block.takeaway),
  }))).filter((p) => p.title && p.detail && !points.some((used) => used.title === p.title));
  if (concepts.length >= 2) {
    slides.push({ id: 'concepts', kind: 'concepts', title: summary(glossary?.heading, 85),
      points: concepts.slice(0, 3).map((p) => ({ ...p, title: copy?.term(p.title) ?? p.title })) });
  }

  if (page?.mistakes.length) {
    slides.push({ id: 'mistakes', kind: 'mistakes', title: text(page.mistakesTitle),
      points: copy?.mistakes ?? page.mistakes.map((p) => ({
        title: copy ? text(p.title) : short(p.title, 70), detail: summary(p.detail, 120),
      })) });
  }
  const checklist = blocks.find((block) => block.type === 'checklist' && block.items?.length);
  if (checklist?.items) {
    slides.push({
      id: 'practice', kind: 'practice', title: summary(checklist.heading, 90),
      items: checklist.items.slice(0, 4).map((item) => copy ? text(item) : short(item, 120)),
    });
  }
  const questions = blocks.flatMap((block) => block.questions ?? []);
  const fits = (q: typeof questions[number]) =>
    q.prompt.length <= 220 && q.options.length >= 2 && q.options.length <= 4 &&
    q.options[q.answer] && q.options.every((o) => o.length <= 135);
  const preferred = copy && questions[copy.questionIndex];
  const quiz = preferred && fits(preferred) ? preferred : questions.find(fits);
  if (quiz) {
    const prompt = text(quiz.prompt);
    slides.push({ id: 'quiz', kind: 'quiz', title: prompt,
      quiz: {
        ...quiz, prompt, options: quiz.options.map(text),
        explanation: copy?.feedback?.prompt === prompt ? copy.feedback.text : summary(quiz.explanation),
      },
    });
  }
  // Guide-written text lessons can have no structured blocks. Use their own
  // reflection prompts instead of inventing content or repeating the intro.
  if (slides.length === 1) {
    const { understand, apply, analyze } = lesson.questions;
    const prompts = [understand, apply, analyze].filter((q) => q && q !== takeaway);
    slides.push({ id: 'reflect', kind: 'practice', title: short(lesson.title, 90), items: prompts.map((q) => short(q)) });
  }
  return slides;
}
