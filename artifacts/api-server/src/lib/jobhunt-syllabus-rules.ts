/**
 * The syllabus of a JobHunt notice: what the AI is asked for, how its answer is checked, and how the
 * syllabi of a student's saved notices are merged into one study map. No database access here.
 */

export type SyllabusSource = "official_notice" | "ai_outline";
export type SyllabusSection = { title: string; topics: string[] };
export type SyllabusStage = { name: string; detail: string };
export type CheckedSyllabus = {
  source: SyllabusSource;
  examName: string | null;
  sections: SyllabusSection[];
  stages: SyllabusStage[];
  evidence: string[];
  note: string;
};

const MAX_SECTIONS = 14;
const MAX_TOPICS = 30;
const MAX_STAGES = 8;
const MAX_EVIDENCE = 6;

export const SYLLABUS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["printedInNotice", "examName", "sections", "stages", "evidence", "note"],
  properties: {
    printedInNotice: { type: "boolean", description: "True only when the document itself prints the syllabus or topic list." },
    examName: { type: ["string", "null"], description: "The examination or recruitment name, as the notice names it." },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "topics"],
        properties: { title: { type: "string" }, topics: { type: "array", items: { type: "string" } } },
      },
    },
    stages: {
      type: "array",
      description: "Selection stages and paper pattern: name, then questions, marks, duration and negative marking where known.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "detail"],
        properties: { name: { type: "string" }, detail: { type: "string" } },
      },
    },
    evidence: { type: "array", items: { type: "string" }, description: "Short exact quotes from the document that show its syllabus. Empty for an outline." },
    note: { type: "string", description: "One sentence for the student, such as where the full syllabus is published." },
  },
} as const;

export const SYLLABUS_INSTRUCTIONS = `You help Indian students prepare for government recruitment examinations.
You receive an official recruitment notice (its text, or a scanned PDF) and the posts it advertises.

Return the syllabus a student should study for this notice.
1. If the document prints a syllabus, scheme of examination or topic list, set printedInNotice to true and copy
   its sections and topics faithfully, in the notice's own words (shortened where very long). Put 1 to 6 short exact
   quotes from the document in evidence. A scheme that names the papers and their subjects counts as printed, even
   when the notice says a fuller syllabus is published elsewhere: copy what it prints and say where the rest is in
   the note. Add nothing the document does not say.
2. Otherwise set printedInNotice to false and prepare a study outline for these posts from the usual pattern of
   this examination or of comparable recruitments by this authority. Keep it to what is normally examined for the
   stated qualification. evidence must be empty. Use the note to tell the student to confirm the syllabus in the
   official notice or on the authority's website.
3. Group topics into sections with conventional names where they fit: "General Awareness", "Quantitative Aptitude",
   "Reasoning", "English Language", "Hindi Language", "Computer Knowledge", "General Science", or the post's subject
   (for example "Civil Engineering", "Nursing", "Accountancy"). Name a section by its subject, never only by its
   paper ("Paper I"): when one paper covers several subjects, give each subject its own section, and put the paper
   in the stages. When a paper is "the concerned subject" of a post, name that subject if the post says it.
4. stages lists the selection stages (written test, skill test, interview, document verification and so on) with
   the paper pattern when known: number of questions, marks, duration, negative marking.
5. Write topics as short noun phrases, at most ${MAX_TOPICS} per section and ${MAX_SECTIONS} sections. Do not invent
   dates, vacancies or eligibility. Answer in English.`;

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

function unique(values: string[]) {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = topicKey(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Checks and trims the model's answer. Throws when nothing usable came back. */
export function checkSyllabus(raw: unknown): CheckedSyllabus {
  if (!raw || typeof raw !== "object") throw new Error("The syllabus reply was not an object.");
  const value = raw as Record<string, unknown>;
  const sections = (Array.isArray(value.sections) ? value.sections : [])
    .map((section) => {
      const entry = (section ?? {}) as Record<string, unknown>;
      return {
        title: clean(entry.title, 80),
        topics: unique((Array.isArray(entry.topics) ? entry.topics : []).map((topic) => clean(topic, 160)).filter(Boolean)).slice(0, MAX_TOPICS),
      };
    })
    .filter((section) => section.title && section.topics.length)
    .slice(0, MAX_SECTIONS);
  if (!sections.length) throw new Error("The syllabus reply had no sections.");
  const evidence = (Array.isArray(value.evidence) ? value.evidence : []).map((quote) => clean(quote, 300)).filter(Boolean).slice(0, MAX_EVIDENCE);
  // A syllabus counts as printed in the notice only when quotes from the notice back it.
  const printed = value.printedInNotice === true && evidence.length > 0;
  return {
    source: printed ? "official_notice" : "ai_outline",
    examName: clean(value.examName, 160) || null,
    sections,
    stages: (Array.isArray(value.stages) ? value.stages : [])
      .map((stage) => {
        const entry = (stage ?? {}) as Record<string, unknown>;
        return { name: clean(entry.name, 80), detail: clean(entry.detail, 300) };
      })
      .filter((stage) => stage.name)
      .slice(0, MAX_STAGES),
    evidence: printed ? evidence : [],
    note: clean(value.note, 400),
  };
}

/* ------------------------------------------------------------------ */
/* One study map across saved notices                                   */
/* ------------------------------------------------------------------ */

/** Conventional section names, so "Numerical Ability" and "Quantitative Aptitude" are one area. */
const AREAS: Array<[RegExp, string]> = [
  // Before the languages: "Stenography Test (English)" is a skill test, not English Language.
  [/steno|shorthand|typing|skill test|transcription|dictation/i, "Skill Tests"],
  [/quant|numerical|arithmetic|mathemat|\bmaths?\b|data interpretation/i, "Quantitative Aptitude"],
  [/reason|intelligence|mental ability|logical|analytical/i, "Reasoning"],
  [/english/i, "English Language"],
  [/hindi/i, "Hindi Language"],
  [/general (awareness|knowledge|studies|intelligence and awareness)|current affairs|\bg\.?k\b|static gk/i, "General Awareness"],
  [/computer|information technology|\bict\b/i, "Computer Knowledge"],
  [/general science|science and technology/i, "General Science"],
  [/pedagog|teaching aptitude|child development/i, "Teaching and Pedagogy"],
];

/** The common study area a section or topic belongs to, if it is one of the areas most exams share. */
function commonArea(text: string) {
  for (const [pattern, area] of AREAS) if (pattern.test(text)) return area;
  return undefined;
}

/** Areas for topics of a section named only by its paper, or "the concerned subject". */
export const SUBJECT_AREA = "Post Subject";

/** The study area for a section title. An empty string means the title names no subject ("Paper I"). */
export function areaFor(title: string): string {
  const common = commonArea(title);
  if (common) return common;
  // Subject papers are named many ways ("Botany (post subject)", "Botany Subject", "Paper II: Botany"):
  // drop the qualifiers so the same subject lands in one area.
  const cleaned = title
    .replace(/\((?:post|main|core|optional|concerned)?\s*(?:subject|paper|syllabus|discipline)[^)]*\)/gi, " ")
    .replace(/^\s*(?:paper|part|section)\s*[-–:]?\s*(?:[ivx]+|\d+|[a-d])\b\s*[-–:]?\s*/i, "")
    .replace(/\s*[-–:]?\s*\b(?:subject|syllabus|paper)\s*$/i, "")
    .replace(/\s+/g, " ").trim();
  if (!cleaned || /^(?:the\s+)?(?:concerned|optional|main|core|post|relevant|respective)?\s*(?:subjects?|disciplines?)?$/i.test(cleaned)) return "";
  const words = cleaned.split(" ");
  return words.map((word, i) => i > 0 && /^(?:and|or|of|in|the|for|to|at)$/i.test(word)
    ? word.toLowerCase() : word.replace(/^\w/, (c) => c.toUpperCase())).join(" ");
}

/** Lowercase letters and digits only, so the same topic written differently is counted once. */
export function topicKey(topic: string) {
  return topic.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

export type SyllabusForMerge = { jobId: string; sections: SyllabusSection[] };
export type CombinedTopic = { topic: string; jobIds: string[] };
export type CombinedArea = { area: string; jobIds: string[]; topics: CombinedTopic[] };

/**
 * Merges the syllabi of saved notices into study areas. Each area and topic lists the saved posts that
 * include it, so the student sees which topics serve the most exams. Areas and topics are ordered by
 * how many posts share them, then by name.
 */
export function combineSyllabi(items: SyllabusForMerge[]): { areas: CombinedArea[]; topicCount: number; sharedTopicCount: number } {
  const areas = new Map<string, { jobIds: Set<string>; topics: Map<string, { topic: string; jobIds: Set<string> }> }>();
  for (const item of items) {
    for (const section of item.sections) {
      const sectionArea = areaFor(section.title);
      for (const topic of section.topics) {
        const key = topicKey(topic);
        if (!key) continue;
        // A section named only by its paper is split by topic: "General English" joins English Language.
        const name = sectionArea || commonArea(topic) || SUBJECT_AREA;
        const area = areas.get(name) ?? { jobIds: new Set(), topics: new Map() };
        area.jobIds.add(item.jobId);
        const entry = area.topics.get(key) ?? { topic, jobIds: new Set() };
        entry.jobIds.add(item.jobId);
        area.topics.set(key, entry);
        areas.set(name, area);
      }
    }
  }
  const byShare = <T extends { jobIds: string[] }>(name: (value: T) => string) => (a: T, b: T) =>
    b.jobIds.length - a.jobIds.length || name(a).localeCompare(name(b));
  const result = [...areas.entries()].map(([area, value]) => ({
    area,
    jobIds: [...value.jobIds],
    topics: [...value.topics.values()].map((topic) => ({ topic: topic.topic, jobIds: [...topic.jobIds] }))
      .sort(byShare<CombinedTopic>((topic) => topic.topic)),
  })).sort(byShare<CombinedArea>((area) => area.area));
  const topics = result.flatMap((area) => area.topics);
  return { areas: result, topicCount: topics.length, sharedTopicCount: topics.filter((topic) => topic.jobIds.length > 1).length };
}
