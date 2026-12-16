import en from './study-slide-copy/en.json' with { type: 'json' };
import bn from './study-slide-copy/bn.json' with { type: 'json' };
import hi from './study-slide-copy/hi.json' with { type: 'json' };

type LessonCopy = {
  sourceTitle: string;
  title: string;
  takeaway: string;
  visuals?: string[];
  mistakes?: { title: string; detail: string }[];
  feedback?: { prompt: string; text: string };
  examples?: Record<string, string>;
};

type Edition = {
  lessons: Record<string, LessonCopy>;
  labels: Record<string, string>;
  phrases: Record<string, string>;
};

// These questions fit in all three editions. Selecting by translated length
// alone could change both the question and the right answer mid-review.
const questionIndexes: Record<string, number> = {
  '01-1-l2': 3, '01-4-l2': 1, '01-6-l1': 2, '01-6-l2': 1,
  '01-9-l1': 1, '01-9-l2': 1, '01-10-l1': 2, '01-12-l2': 1,
  '01-12-l3': 1, '01-14-l1': 1, '01-14-l2': 1, '01-15-l2': 1,
  '01-15-l3': 1, '01-16-l2': 2,
};

function prepare({ lessons, labels, phrases }: Edition) {
  // Match complete words including vowel signs. Match multiword expressions
  // first, in a single pass, so a shorter entry cannot rewrite their output.
  const keys = Object.keys(phrases).sort((a, b) => b.length - a.length);
  const alternatives = keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const words = new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:' + alternatives + ')(?![\\p{L}\\p{M}\\p{N}_])', 'gu');
  function text(value: string) {
    if (Object.hasOwn(labels, value)) return labels[value]!;
    return value.replace(words, (key) => phrases[key]!);
  }

  function term(value: string) {
    // Use the native label on the card. English-only product names, formula
    // names and abbreviations remain as written in the source.
    const native = value.replace(/\s+\([A-Za-z][A-Za-z -]+\)$/u, '');
    return text(Object.hasOwn(labels, value) || !/[\u0900-\u09ff]/u.test(native) ? value : native);
  }

  return (lessonId: string, heading?: string) => {
    if (!Object.hasOwn(lessons, lessonId)) return;
    const lesson = lessons[lessonId];
    if (!lesson || !heading || lesson.sourceTitle !== heading) return;
    return { ...lesson, text, term, questionIndex: questionIndexes[lessonId] ?? 0 };
  };
}

const editions: Record<string, ReturnType<typeof prepare>> = {
  en: prepare(en), bn: prepare(bn), hi: prepare(hi),
};

export function slideCopy(language: string, lessonId: string, heading?: string) {
  if (!Object.hasOwn(editions, language)) return;
  return editions[language]!(lessonId, heading);
}
