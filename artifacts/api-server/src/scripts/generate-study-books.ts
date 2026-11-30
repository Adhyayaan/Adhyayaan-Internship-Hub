import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { openai } from "@workspace/integrations-openai-ai-server";
import { batchProcess } from "@workspace/integrations-openai-ai-server/batch";
import {
  db,
  studyBookEditions,
  studyBookLocales,
  type StudyBookBlock,
  type StudyBookLocaleContent,
  type StudyBookModuleContent,
  type StudyBookPresentation,
} from "@workspace/db";
import { communityBook } from "../lib/study-content";

type CourseModule = {
  id: string;
  title: string;
  type: string;
  hours60: number;
  hours120: number;
};
type Course = {
  id: string;
  title: string;
  category: string;
  description: string;
  hours: number;
  mode: string;
  disciplines: string[];
  deliverable: string;
  modules: CourseModule[];
  visualAssets?: { title: string; kind: string; productionRoute: string }[];
  videoPlans?: { topic: string; length: string; scriptPlan: string; renderingTool: string }[];
};
type GeneratedLesson = {
  id?: string;
  title: string;
  minutes: number;
  blocks: StudyBookBlock[];
  questions: { understand: string; apply: string; analyze: string };
};
type GeneratedModule = {
  id?: string;
  title: string;
  objectives: string[];
  lessons: GeneratedLesson[];
};
type GeneratedLocale = {
  title: string;
  introduction: string;
  editorialNote: string;
  modules: GeneratedModule[];
};

const localeSchema = z.object({
  title: z.string().min(2),
  introduction: z.string().min(40),
  editorialNote: z.string().min(20),
  modules: z.array(z.object({
    id: z.string().optional(),
    title: z.string().min(2),
    objectives: z.array(z.string().min(4)).min(2).max(5),
    lessons: z.array(z.object({
      id: z.string().optional(),
      title: z.string().min(2),
      minutes: z.number().int().min(5).max(240),
      blocks: z.array(z.record(z.string(), z.unknown())).min(4),
      questions: z.object({
        understand: z.string().min(8),
        apply: z.string().min(8),
        analyze: z.string().min(8),
      }),
    })).min(1).max(4),
  })).min(1),
});

const allowedBlockTypes = new Set([
  "paragraph", "callout", "list", "steps", "table", "worked_example",
  "activity", "visual", "animation", "video", "reflection", "code",
]);
const supportedLanguages = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "bn", label: "native Indian Bengali used in West Bengal" },
];
const layoutByCourse: Record<string, string> = {
  "01": "field-notebook", "02": "editorial-studio", "03": "research-ledger", "04": "campaign-board",
  "05": "learning-studio", "06": "editorial-studio", "07": "business-ledger", "08": "business-ledger",
  "09": "map-atlas", "10": "data-workbench", "11": "data-workbench", "12": "editorial-studio",
  "13": "editorial-studio", "14": "campaign-board", "15": "research-ledger", "16": "research-ledger",
  "17": "learning-studio", "18": "research-ledger", "19": "map-atlas", "20": "field-notebook",
  "21": "lab-manual", "22": "lab-manual", "23": "field-notebook", "24": "campaign-board",
  "25": "field-notebook", "26": "data-workbench", "27": "lab-manual", "28": "lab-manual",
  "29": "map-atlas", "30": "business-ledger",
};
const palettes = [
  ["#C34D32", "#E5AA35"], ["#2D7180", "#CB7847"], ["#6C558F", "#D99B46"],
  ["#2E735B", "#D26B4F"], ["#385A9A", "#D49B35"], ["#8D4E62", "#D9A83C"],
  ["#49745F", "#C75E46"], ["#506E9A", "#C8823F"], ["#755D43", "#C46B4D"],
  ["#3D7B7C", "#C58C37"], ["#5C6490", "#D87950"], ["#6B7C47", "#CB6C4C"],
  ["#8A5C3D", "#D19D38"], ["#3E6E86", "#C97155"], ["#805A85", "#D19B44"],
];
const layoutByCategory: Record<string, string> = {
  "Social Sciences": "research-ledger",
  "Languages & Communication": "editorial-studio",
  "Arts & Heritage": "research-ledger",
  "Education": "learning-studio",
  "Business & Finance": "business-ledger",
  "Environment & Geography": "map-atlas",
  "Technology & Data": "data-workbench",
  "Science & Laboratory": "lab-manual",
  "Health & Wellbeing": "field-notebook",
};

function buildPresentation(course: Course): StudyBookPresentation {
  const [accent, secondary] = palettes[(Number(course.id) - 1) % palettes.length]!;
  const layoutId = layoutByCourse[course.id] ?? layoutByCategory[course.category] ?? "learning-studio";
  return {
    layoutId,
    coverStyle: layoutId,
    navigationStyle: layoutId,
    theme: {
      background: "#F6F3EB",
      surface: "#FFFEFA",
      ink: "#20264D",
      accent,
      secondary,
      display: ["lab-manual", "data-workbench", "business-ledger"].includes(layoutId) ? "technical" : "editorial",
    },
  };
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function sanitizeBlocks(input: unknown, courseId: string, moduleId: string, languageCode: string): StudyBookBlock[] {
  if (!Array.isArray(input)) return [];
  const result: StudyBookBlock[] = [];
  for (const candidate of input) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const block = candidate as Record<string, unknown>;
    if (typeof block.type !== "string" || !allowedBlockTypes.has(block.type)) continue;
    const heading = asString(block.heading);
    const body = asString(block.body);
    switch (block.type) {
      case "paragraph":
        if (body) result.push({ type: "paragraph", ...(heading ? { heading } : {}), body });
        break;
      case "callout": {
        const tone = ["note", "safety", "ethics", "source"].includes(String(block.tone))
          ? block.tone as "note" | "safety" | "ethics" | "source"
          : "note";
        if (heading && body) result.push({ type: "callout", tone, heading, body });
        break;
      }
      case "list":
        if (Array.isArray(block.items)) {
          const items = block.items.filter((item): item is string => typeof item === "string").slice(0, 20);
          if (items.length) result.push({ type: "list", ...(heading ? { heading } : {}), items });
        }
        break;
      case "steps":
      case "animation": {
        const rawSteps = Array.isArray(block.steps) ? block.steps : Array.isArray(block.items) ? block.items : [];
        const steps = rawSteps.flatMap((step): { title: string; body: string }[] => {
          if (!step || typeof step !== "object") return [];
          const item = step as Record<string, unknown>;
          const title = asString(item.title);
          const text = asString(item.body, asString(item.description));
          return title && text ? [{ title, body: text }] : [];
        }).slice(0, 12);
        if (heading && steps.length) {
          if (block.type === "steps") result.push({ type: "steps", heading, steps });
          else result.push({
            type: "animation", heading, steps: steps.map(({ title, body }) => ({ title, description: body })),
            reducedMotionSummary: asString(block.reducedMotionSummary, steps.map((step) => step.title).join(" → ")),
          });
        }
        break;
      }
      case "table": {
        const columns = Array.isArray(block.columns) ? block.columns.filter((v): v is string => typeof v === "string").slice(0, 8) : [];
        const rows = Array.isArray(block.rows) ? block.rows.slice(0, 40).map((row) =>
          Array.isArray(row) ? row.filter((v): v is string => typeof v === "string").slice(0, 8) : []) : [];
        if (columns.length && rows.length) result.push({ type: "table", ...(heading ? { heading } : {}), columns, rows });
        break;
      }
      case "worked_example": {
        const steps = Array.isArray(block.steps) ? block.steps.flatMap((step): { title: string; body: string }[] => {
          if (!step || typeof step !== "object") return [];
          const item = step as Record<string, unknown>;
          const title = asString(item.title);
          const text = asString(item.body);
          return title && text ? [{ title, body: text }] : [];
        }).slice(0, 8) : [];
        const context = asString(block.context, body);
        const takeaway = asString(block.takeaway, "Check the evidence and explain the limits of the example.");
        if (heading && context) result.push({ type: "worked_example", heading, context, steps, takeaway });
        break;
      }
      case "activity":
        if (heading && asString(block.prompt, body)) result.push({
          type: "activity", heading, prompt: asString(block.prompt, body),
          ...(asString(block.deliverable) ? { deliverable: asString(block.deliverable) } : {}),
          ...(typeof block.minutes === "number" ? { minutes: Math.max(1, Math.min(600, Math.round(block.minutes))) } : {}),
        });
        break;
      case "visual": {
        const visualKind = ["flow", "comparison", "map", "chart", "process"].includes(String(block.visualKind))
          ? block.visualKind as "flow" | "comparison" | "map" | "chart" | "process"
          : "process";
        const labels = Array.isArray(block.labels) ? block.labels.filter((v): v is string => typeof v === "string").slice(0, 8) : [];
        if (heading && labels.length) result.push({
          type: "visual", visualKind, heading, description: asString(block.description, body),
          altText: asString(block.altText, heading), labels,
          ...(typeof block.imageUrl === "string" && /^\/api\/study-media\/01\/01-\d{1,2}\.svg$/.test(block.imageUrl)
            ? { imageUrl: block.imageUrl }
            : {}),
        });
        break;
      }
      case "video":
        if (heading && asString(block.transcript, body)) result.push({
          type: "video", heading, transcript: asString(block.transcript, body),
          durationMinutes: typeof block.durationMinutes === "number" ? Math.max(1, Math.min(30, block.durationMinutes)) : 2,
        });
        break;
      case "reflection":
        if (heading && asString(block.prompt, body)) result.push({ type: "reflection", heading, prompt: asString(block.prompt, body) });
        break;
      case "code":
        if (asString(block.code)) result.push({
          type: "code", language: asString(block.language, "text"), code: asString(block.code),
          explanation: asString(block.explanation),
        });
        break;
    }
  }
  // Do not accept arbitrary media URLs produced by a model. The API supplies our own
  // same-origin video route when it serves a book.
  return result.map((block) => {
    if (block.type === "video") return { ...block, videoUrl: `/api/study-media/${courseId}/${moduleId}.mp4?language=${encodeURIComponent(languageCode)}` };
    return block;
  });
}

function normalizeLocale(raw: unknown, course: Course, languageCode: string): StudyBookLocaleContent {
  const parsed = localeSchema.parse(raw) as GeneratedLocale;
  if (parsed.modules.length !== course.modules.length) throw new Error(`Expected ${course.modules.length} modules for ${course.id}/${languageCode}.`);
  const modules: StudyBookModuleContent[] = course.modules.map((source, index) => {
    const generated = parsed.modules[index]!;
    if (generated.id && generated.id !== source.id) throw new Error(`Module order changed in ${course.id}/${languageCode}.`);
    const lessons = generated.lessons.map((lesson, lessonIndex) => {
      const id = lesson.id || `${source.id}-l${lessonIndex + 1}`;
      const blocks = sanitizeBlocks(lesson.blocks, course.id, source.id, languageCode);
      if (blocks.length < 4) throw new Error(`Not enough valid teaching blocks for ${source.id}/${languageCode}.`);
      return {
        id,
        title: lesson.title,
        minutes: lesson.minutes,
        blocks,
        questions: lesson.questions,
      };
    });
    return {
      id: source.id,
      title: generated.title,
      extended: source.type.toLowerCase().includes("extended") || (source.hours60 <= 0 && source.hours120 > 0),
      hours60: source.hours60,
      hours120: source.hours120,
      objectives: generated.objectives,
      lessons,
    };
  });
  return {
    title: parsed.title,
    introduction: parsed.introduction,
    editorialNote: parsed.editorialNote,
    modules,
  };
}

function existingCommunityEnglish(course: Course): StudyBookLocaleContent {
  const source = communityBook;
  const modules = source.modules.map((module, index): StudyBookModuleContent => {
    const blueprint = course.modules[index]!;
    return {
      id: blueprint.id,
      title: module.title,
      extended: module.extended,
      hours60: blueprint.hours60,
      hours120: blueprint.hours120,
      objectives: module.objectives,
      lessons: module.lessons.map((lesson, lessonIndex) => {
        const blocks: StudyBookBlock[] = lesson.sections.map((section) => ({ type: "paragraph", heading: section.heading, body: section.body }));
        if (lesson.example) blocks.push({
          type: "worked_example", heading: "Worked example", context: lesson.example, steps: [],
          takeaway: "Explain why each step fits the question and note what more evidence would be needed.",
        });
        if (lesson.activity) blocks.push({ type: "activity", heading: "Try it", prompt: lesson.activity, minutes: 20 });
        if (lessonIndex === 0) {
          blocks.unshift({
            type: "visual", visualKind: "process", heading: module.title,
            description: module.imageAlt, altText: module.imageAlt, labels: module.steps.map((step) => step.heading),
            imageUrl: module.imageUrl,
          } as StudyBookBlock);
        }
        if (lessonIndex === module.lessons.length - 1) {
          blocks.push({
            type: "animation", heading: "Step through the process",
            reducedMotionSummary: module.steps.map((step) => step.heading).join(" → "),
            steps: module.steps.map((step) => ({ title: step.heading, description: step.body })),
          });
          blocks.push({
            type: "video", heading: `Adhya explains: ${module.title}`,
            transcript: module.transcript, durationMinutes: 2,
            videoUrl: module.videoUrl,
          });
        }
        return {
          id: lesson.id,
          title: lesson.title,
          minutes: lesson.minutes,
          blocks,
          questions: module.questions,
        };
      }),
    };
  });
  return {
    title: source.title,
    introduction: source.introduction,
    editorialNote: source.editorialNote,
    modules,
  };
}

async function generateJson(prompt: string, name: string) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await openai.chat.completions.create({
        model: "gpt-5.6-terra",
        max_completion_tokens: 8192,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Return valid JSON only. Do not use markdown fences. Do not invent accreditation, field data, institutional approval, legal advice, diagnoses, or guarantees. Follow the output shape exactly." },
          { role: "user", content: prompt },
        ],
      }, { timeout: 120_000 });
      const content = response.choices[0]?.message.content;
      if (!content) throw new Error(`${name}: empty model response`);
      return JSON.parse(content) as unknown;
    } catch (error) {
      lastError = error;
      if (attempt === 3) break;
    }
  }
  throw new Error(`${name}: could not produce valid course content (${String(lastError)})`);
}

function languageInstructions(languageCode: string) {
  if (languageCode === "hi") return "Write in clear, natural Indian Hindi for undergraduate students. Keep common technical English terms where students normally use them. Avoid literal translations, ornamental language, and overly Sanskritised wording.";
  if (languageCode === "bn") return "Write in natural Indian Bengali used in West Bengal for undergraduate students. This must read like original Bengali teaching material, not a word-for-word translation. Use familiar West Bengal phrasing and keep common technical English terms where students normally use them. Avoid Bangladeshi-specific forms, archaic wording, and overly formal prose.";
  return "Write in simple, direct English for Indian undergraduate students, inspired by ASD-STE100: short sentences, clear verbs, one idea at a time, and familiar examples.";
}

function safetyInstructions(course: Course) {
  const category = `${course.category} ${course.title} ${course.deliverable}`.toLowerCase();
  const notes: string[] = [];
  if (/health|nutrition|fitness|microbiology|biotechnology|chemistry|water quality/.test(category)) {
    notes.push("Do not diagnose, prescribe, certify water or food safety, or advise treatment. State that practical work needs a qualified supervisor and approved facilities.");
  }
  if (/chemistry|microbiology|biotechnology|lab|sensor|electronics|physics measurement/.test(category)) {
    notes.push("Do not give unsupervised hazardous lab instructions. Include a safety reminder and require approved equipment, a risk assessment, and a qualified supervisor.");
  }
  if (/survey|oral history|journalism|community|school assessment|children|health/.test(category)) {
    notes.push("Require consent, anonymisation, privacy protection, and no collection of unnecessary personal or sensitive data. Use fictional examples only.");
  }
  if (/accounting|gst|financial|business/.test(category)) {
    notes.push("Use fictional numbers. Do not present the book as tax, investment, legal, or financial advice.");
  }
  notes.push("All examples and datasets must be fictional or public and properly attributed. Do not claim this material is institutionally approved.");
  return notes.join(" ");
}

function outlineFor(course: Course) {
  return course.modules.map((module) => ({
    id: module.id,
    title: module.title,
    type: module.type,
    hours60: module.hours60,
    hours120: module.hours120,
  }));
}

function newBookPrompt(course: Course, languageCode: string) {
  const lang = supportedLanguages.find((item) => item.code === languageCode)?.label ?? languageCode;
  return `Write the full digital textbook for this distinct internship course in ${lang}.
COURSE: ${course.title} (ID ${course.id})
CATEGORY: ${course.category}
DESCRIPTION: ${course.description}
DISCIPLINES: ${course.disciplines.join(", ")}
FINAL PRACTICAL DELIVERABLE: ${course.deliverable}
WORK MODE: ${course.mode}
MODULE PLAN: ${JSON.stringify(outlineFor(course))}
VISUAL ASSET PLAN: ${JSON.stringify(course.visualAssets ?? [])}
ANIMATED VIDEO PLAN: ${JSON.stringify(course.videoPlans ?? [])}

Make the book specific to this discipline. Do not reuse generic examples from a different course. Connect every chapter to its module title and final deliverable. Each module is one chapter with one lesson (about 30–60 minutes of guided study plus practice). Keep module IDs, order, titles, and 60/120-hour allocations exactly aligned to the supplied plan; mark modules with zero 60-hour allocation as extended. Include one lesson per module, with id "<module id>-l1".

Output JSON with exactly this top-level shape:
{"title":"...","introduction":"...","editorialNote":"...","modules":[{"id":"...","title":"...","objectives":["...","...","..."],"lessons":[{"id":"...","title":"...","minutes":45,"blocks":[...],"questions":{"understand":"...","apply":"...","analyze":"..."}}]}]}

Each lesson must have these distinct blocks in this order:
1. paragraph: heading and 140–180 word concept explanation. Teach the actual skill, not a generic summary.
2. worked_example: heading, fictional Indian/West Bengal context, 2–4 concrete steps, and a takeaway.
3. activity: clear instructions, a realistic deliverable, and time estimate. The student must create or analyse evidence, not just read.
4. visual: visualKind (flow/comparison/map/chart/process), heading, description, accessible altText, and 4–7 short labels. Make it a course-specific diagram specification.
5. animation: heading, reducedMotionSummary, and 3–5 steps, each with title and description. Make the sequence teach a real process in this subject.
6. video: heading, transcript (90–130 words for a friendly teacher-mentor), durationMinutes 2–4. It must ask a short pause-and-think question. Do not include a videoUrl.
7. reflection: heading and one question that helps the learner connect evidence, limits, or next steps.
If the discipline needs it, add a callout with tone safety or ethics. Use only these block types: paragraph, callout, list, steps, table, worked_example, activity, visual, animation, video, reflection, code. Do not return HTML, CSS, scripts, base64, or arbitrary media URLs.

Learning design: cognitive learning and adaptive learning are central. The three questions must move from explain → apply → analyse; they must not be simple recall only. Use a positive, respectful teacher voice. Write the learner activity in plain language. ${safetyInstructions(course)}
LANGUAGE STYLE: ${languageInstructions(languageCode)}
Keep the book useful, specific, and academically cautious.`;
}

function translationPrompt(course: Course, languageCode: string, english: StudyBookLocaleContent) {
  const lang = supportedLanguages.find((item) => item.code === languageCode)?.label ?? languageCode;
  return `Create a complete ${lang} edition of this course textbook. Translate and localize every heading, paragraph, example, activity, diagram label, animation step, video transcript, reflection, objective, and cognitive question. Keep IDs, module order, lesson order, block types, hours, minutes, and the number of objectives/questions unchanged. Preserve correct technical meaning, but do not translate technical terms literally when students normally use an English term.

For Bengali, use original-sounding Indian Bengali from West Bengal, not Bangladeshi Bengali and not a literal translation. For Hindi, use natural Indian classroom Hindi. Keep the same safety, privacy, ethics, and academic-review limits as the source. Preserve fictional examples as fictional.

Return only this JSON object: {"title":"...","introduction":"...","editorialNote":"...","modules":[{"id":"...","title":"...","objectives":["..."],"lessons":[{"id":"...","title":"...","minutes":45,"blocks":[{"type":"..."}],"questions":{"understand":"...","apply":"...","analyze":"..."}}]}]}

Course: ${course.title}. Course-specific source book: ${JSON.stringify(english)}`;
}

function communityModuleTranslationPrompt(languageCode: string, sourceModule: StudyBookModuleContent) {
  const lang = languageCode === "bn" ? "native Indian Bengali used in West Bengal" : "natural Indian Hindi";
  return `Rewrite this Community Survey & Data Analysis chapter in ${lang}. It must read like original, clear undergraduate teaching material, not a literal translation. Preserve all IDs, lesson timing, block types and the number/order of blocks. Translate the content of each text field, including questions and video scripts. Keep common English technical terms where students normally use them. Keep examples fictional. Maintain consent, privacy and academic-review caveats.
Return JSON only in this shape: {"title":"...","objectives":["..."],"lessons":[{"id":"...","title":"...","minutes":1,"blocks":[{"type":"..."}],"questions":{"understand":"...","apply":"...","analyze":"..."}}]}
Source chapter: ${JSON.stringify(sourceModule)}`;
}

function communityHeaderTranslationPrompt(languageCode: string) {
  const source = communityBook;
  const lang = languageCode === "bn" ? "native Indian Bengali used in West Bengal" : "natural Indian Hindi";
  return `Write a natural ${lang} localized edition header for this student textbook. Do not translate word for word. Keep the meaning, privacy and academic-review limits. Return JSON only: {"title":"...","introduction":"...","editorialNote":"..."}.
Source: ${JSON.stringify({ title: source.title, introduction: source.introduction, editorialNote: source.editorialNote })}`;
}

async function saveLocale(editionId: string, languageCode: string, locale: StudyBookLocaleContent) {
  await db.insert(studyBookLocales).values({
    editionId, languageCode, ...locale, updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: [studyBookLocales.editionId, studyBookLocales.languageCode],
    set: { ...locale, updatedAt: new Date() },
  });
}

async function ensureSharedDraft(course: Course, presentation: StudyBookPresentation) {
  const [published] = await db.select().from(studyBookEditions)
    .where(and(eq(studyBookEditions.courseId, course.id), isNull(studyBookEditions.guideId), eq(studyBookEditions.status, "published")))
    .orderBy(desc(studyBookEditions.version)).limit(1);
  if (published) return published;
  const [draft] = await db.select().from(studyBookEditions)
    .where(and(eq(studyBookEditions.courseId, course.id), isNull(studyBookEditions.guideId), eq(studyBookEditions.status, "draft")))
    .orderBy(desc(studyBookEditions.version)).limit(1);
  if (draft) return draft;
  const id = randomUUID();
  const [created] = await db.insert(studyBookEditions).values({
    id, courseId: course.id, guideId: null, createdBy: null, version: 1,
    status: "draft", presentation,
  }).returning();
  if (!created) throw new Error(`Could not create shared draft for ${course.id}.`);
  return created;
}

async function localeExists(editionId: string, languageCode: string) {
  const [row] = await db.select({ languageCode: studyBookLocales.languageCode }).from(studyBookLocales)
    .where(and(eq(studyBookLocales.editionId, editionId), eq(studyBookLocales.languageCode, languageCode))).limit(1);
  return !!row;
}

async function buildCommunityEnglish(course: Course) {
  const base = existingCommunityEnglish(course);
  return {
    ...base,
    modules: base.modules.map((module) => ({
      ...module,
      lessons: module.lessons.map((lesson) => ({
        ...lesson,
        blocks: lesson.blocks.map((block) => {
          if (block.type === "visual" && block.imageUrl) return block;
          return block;
        }),
      })),
    })),
  };
}

async function generateCommunityTranslations(course: Course, english: StudyBookLocaleContent, languageCode: string) {
  const translatedHeader = await generateJson(communityHeaderTranslationPrompt(languageCode), `01 ${languageCode} book header`) as Record<string, unknown>;
  const moduleInputs = english.modules.map((module) => ({ languageCode, module }));
  const translatedModules = await batchProcess(moduleInputs, async ({ module }) => {
    const raw = await generateJson(communityModuleTranslationPrompt(languageCode, module), `01 ${languageCode} ${module.id}`);
    const parsed = z.object({
      title: z.string().min(2),
      objectives: z.array(z.string().min(3)).min(2).max(5),
      lessons: z.array(z.object({
        id: z.string(),
        title: z.string().min(2),
        minutes: z.number().int().min(1),
        blocks: z.array(z.record(z.string(), z.unknown())).min(4),
        questions: z.object({ understand: z.string(), apply: z.string(), analyze: z.string() }),
      })).min(1),
    }).parse(raw);
    if (parsed.lessons.length !== module.lessons.length) throw new Error(`Lesson count changed for ${module.id}/${languageCode}.`);
    const source = course.modules.find((item) => item.id === module.id)!;
    const lessons = parsed.lessons.map((lesson, index) => ({
      id: module.lessons[index]!.id,
      title: lesson.title,
      minutes: module.lessons[index]!.minutes,
      blocks: sanitizeBlocks(lesson.blocks, course.id, module.id, languageCode),
      questions: lesson.questions,
    }));
    if (lessons.some((lesson) => lesson.blocks.length < 4)) throw new Error(`Invalid lesson blocks in ${module.id}/${languageCode}.`);
    return {
      id: module.id,
      title: parsed.title,
      extended: module.extended,
      hours60: source.hours60,
      hours120: source.hours120,
      objectives: parsed.objectives,
      lessons,
    } satisfies StudyBookModuleContent;
  }, { concurrency: 2, retries: 5, minTimeout: 2000, maxTimeout: 30000, onProgress: (done, total) => {
    console.log(`Community Survey ${languageCode} chapters: ${done}/${total}`);
  } });
  return {
    title: asString(translatedHeader.title, english.title),
    introduction: asString(translatedHeader.introduction, english.introduction),
    editorialNote: asString(translatedHeader.editorialNote, english.editorialNote),
    modules: translatedModules,
  } satisfies StudyBookLocaleContent;
}

async function processCourse(course: Course) {
  const presentation = buildPresentation(course);
  const edition = await ensureSharedDraft(course, presentation);
  if (course.id === "01") {
    const english = await buildCommunityEnglish(course);
    if (!await localeExists(edition.id, "en")) await saveLocale(edition.id, "en", english);
    for (const languageCode of ["hi", "bn"]) {
      if (await localeExists(edition.id, languageCode)) continue;
      const translated = await generateCommunityTranslations(course, english, languageCode);
      await saveLocale(edition.id, languageCode, translated);
      console.log(`Saved Community Survey ${languageCode} edition.`);
    }
  } else {
    let english: StudyBookLocaleContent | undefined;
    const existingEnglish = await db.select().from(studyBookLocales)
      .where(and(eq(studyBookLocales.editionId, edition.id), eq(studyBookLocales.languageCode, "en"))).limit(1);
    english = existingEnglish[0] ?? undefined;
    if (!english) {
      const raw = await generateJson(newBookPrompt(course, "en"), `${course.id} English book`);
      english = normalizeLocale(raw, course, "en");
      await saveLocale(edition.id, "en", english);
    }
    for (const languageCode of ["hi", "bn"]) {
      if (await localeExists(edition.id, languageCode)) continue;
      const raw = await generateJson(translationPrompt(course, languageCode, english), `${course.id} ${languageCode} book`);
      const localized = normalizeLocale(raw, course, languageCode);
      if (localized.modules.some((module, index) => module.lessons.length !== english!.modules[index]!.lessons.length)) {
        throw new Error(`${course.id}/${languageCode}: translation changed lesson counts.`);
      }
      await saveLocale(edition.id, languageCode, localized);
    }
  }
  const locales = await db.select({ languageCode: studyBookLocales.languageCode }).from(studyBookLocales)
    .where(eq(studyBookLocales.editionId, edition.id));
  if (!["en", "hi", "bn"].every((code) => locales.some((locale) => locale.languageCode === code))) {
    throw new Error(`${course.id}: all three base languages must be present before publishing.`);
  }
  await db.update(studyBookEditions).set({
    status: "published", presentation, publishedAt: new Date(), updatedAt: new Date(),
  }).where(eq(studyBookEditions.id, edition.id));
  return course.id;
}

async function main() {
  if (process.env.CONFIRM_STUDY_BOOK_AI_GENERATION !== "yes") {
    throw new Error("Paid content generation is disabled. Set CONFIRM_STUDY_BOOK_AI_GENERATION=yes only after approving the credit use.");
  }
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const coursesPath = path.resolve(currentDir, "../data/courses.json");
  const raw = JSON.parse(await readFile(coursesPath, "utf8")) as Course[];
  if (raw.length !== 30 || raw.some((course) => !course.modules.length)) {
    throw new Error("Expected the 30 course plans and their module outlines before generating books.");
  }
  console.log("Generating database-backed English, Hindi and Bengali course books for 30 courses.");
  console.log("Course content remains an educational draft and requires academic and safety review.");
  await batchProcess(raw, processCourse, {
    concurrency: 2,
    retries: 5,
    minTimeout: 2000,
    maxTimeout: 30000,
    onProgress: (done, total, courseId) => console.log(`Published book: ${String(courseId)} (${done}/${total}).`),
  });
  console.log("All course books are stored and published in the development database.");
}

main().catch((error) => {
  console.error("Study book generation stopped:", error);
  process.exitCode = 1;
}).finally(async () => {
  await db.$client.end();
});
