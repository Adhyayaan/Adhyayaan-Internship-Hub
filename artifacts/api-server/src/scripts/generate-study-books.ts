import { appendFileSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { ai, BOOK_MODEL } from "../lib/openrouter";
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

const generationLogPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../generated-artifacts/study-book-generation.log",
);
mkdirSync(path.dirname(generationLogPath), { recursive: true });

const COURSE_GENERATION_CONCURRENCY = 3;

function logProgress(message: string, level = "INFO") {
  const line = `${new Date().toISOString()} [${level}] ${message}`;
  console.log(line);
  appendFileSync(generationLogPath, `${line}\n`, "utf8");
}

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
  questions?: Partial<{ understand: string; apply: string; analyze: string }>;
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
      blocks: z.array(z.unknown()).max(20),
      questions: z.object({
        understand: z.string().min(8),
        apply: z.string().min(8),
        analyze: z.string().min(8),
      }).partial().optional(),
    })).min(1).max(4),
  })).min(1),
});

const allowedBlockTypes = new Set([
  "paragraph", "callout", "list", "steps", "table", "worked_example",
  "activity", "visual", "animation", "video", "reflection", "code",
]);
const requiredTextbookBlockTypes = ["paragraph", "worked_example", "activity", "visual", "animation", "video", "reflection"] as const;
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

function reviewNote(languageCode: string) {
  if (languageCode === "hi") return "यह AI-सहायित अध्ययन सामग्री है। इसे आधिकारिक पाठ्यक्रम या मूल्यांकन निर्देश न मानें। सुरक्षा, स्थानीय नियम और अपने प्रोजेक्ट की अपेक्षाओं की पुष्टि अपने गाइड से करें।";
  if (languageCode === "bn") return "এটি AI-সহায়তায় তৈরি পড়ার উপকরণ। একে প্রতিষ্ঠানের চূড়ান্ত পাঠ্যক্রম বা মূল্যায়নের নিয়ম বলে ধরে নেবেন না। নিরাপত্তা, স্থানীয় নিয়ম এবং প্রজেক্টের শর্ত গাইডের সঙ্গে মিলিয়ে নিন।";
  return "AI-assisted learning draft. Do not treat this as an institution-approved syllabus or assessment rule. Confirm safety, local requirements, and project expectations with your guide.";
}

function sanitizeBlocks(input: unknown): StudyBookBlock[] {
  if (!Array.isArray(input)) return [];
  const result: StudyBookBlock[] = [];
  const aliases: Record<string, StudyBookBlock["type"]> = {
    text: "paragraph", explanation: "paragraph", prose: "paragraph",
    example: "worked_example", practice: "activity", exercise: "activity",
    reflection_prompt: "reflection", diagram: "visual", image: "visual",
    video_script: "video",
  };
  for (const candidate of input) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const block = candidate as Record<string, unknown>;
    if (typeof block.type !== "string") continue;
    const type = aliases[block.type] ?? block.type;
    if (!allowedBlockTypes.has(type)) continue;
    const heading = asString(block.heading, asString(block.title));
    const body = asString(block.body, asString(block.content, asString(block.text)));
    switch (type) {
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
          if (type === "steps") result.push({ type: "steps", heading, steps });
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
        if (heading && asString(block.prompt, asString(block.instructions, body))) result.push({
          type: "activity", heading, prompt: asString(block.prompt, asString(block.instructions, body)),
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
        if (heading && asString(block.prompt, asString(block.question, body))) result.push({ type: "reflection", heading, prompt: asString(block.prompt, asString(block.question, body)) });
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
  return result;
}

function normalizeLocale(raw: unknown, course: Course, languageCode: string, sourceModules: CourseModule[]): StudyBookLocaleContent {
  const parsed = localeSchema.parse(raw) as GeneratedLocale;
  if (parsed.modules.length !== sourceModules.length) throw new Error(`Expected ${sourceModules.length} modules for ${course.id}/${languageCode} chunk.`);
  const modules: StudyBookModuleContent[] = sourceModules.map((source, index) => {
    const generated = parsed.modules[index]!;
    if (generated.id && generated.id !== source.id) throw new Error(`Module order changed in ${course.id}/${languageCode}.`);
    const lessons = generated.lessons.map((lesson, lessonIndex) => {
      const id = lesson.id || `${source.id}-l${lessonIndex + 1}`;
      const sanitized = sanitizeBlocks(lesson.blocks);
      const originalTypes = new Set<string>(sanitized.map((block) => block.type));
      const blocks = completeTextbookBlocks(sanitized, course, source, languageCode);
      const addedTypes = requiredTextbookBlockTypes.filter((type) => !originalTypes.has(type));
      if (addedTypes.length) logProgress(`${course.id}/${source.id}/${id}: added course-specific fallback blocks for ${addedTypes.join(", ")}.`, "WARN");
      if (blocks.length < 4) throw new Error(`Not enough valid teaching blocks for ${source.id}/${languageCode}.`);
      const availableTypes = new Set<string>(blocks.map((block) => block.type));
      const missingTypes = requiredTextbookBlockTypes.filter((type) => !availableTypes.has(type));
      if (missingTypes.length) throw new Error(`${source.id}/${languageCode}: missing teaching blocks ${missingTypes.join(", ")}.`);
      return {
        id,
        title: lesson.title,
        minutes: lesson.minutes,
        blocks,
        questions: {
          understand: asString(lesson.questions?.understand, fallbackQuestion(course, source, languageCode, "understand")),
          apply: asString(lesson.questions?.apply, fallbackQuestion(course, source, languageCode, "apply")),
          analyze: asString(lesson.questions?.analyze, fallbackQuestion(course, source, languageCode, "analyze")),
        },
      };
    });
    return {
      id: source.id,
      title: generated.title,
      extended: source.type.toLowerCase().includes("extended"),
      hours60: source.hours60,
      hours120: source.hours120,
      objectives: generated.objectives,
      lessons,
    };
  });
  return {
    title: parsed.title,
    introduction: parsed.introduction,
    editorialNote: `${parsed.editorialNote}\n\n${reviewNote(languageCode)}`,
    modules,
  };
}

function fallbackQuestion(course: Course, module: CourseModule, languageCode: string, level: "understand" | "apply" | "analyze") {
  const prompt = {
    en: {
      understand: `Explain how ${module.title} supports the ${course.title} internship deliverable, ${course.deliverable}.`,
      apply: `How would you use ${module.title} in a practical step of this internship? Describe your method and the evidence you would create.`,
      analyze: `What limitation, risk, or alternative should you consider when using ${module.title} for ${course.deliverable}, and why?`,
    },
    hi: {
      understand: `अपने शब्दों में समझाइए कि ${module.title}, ${course.deliverable} तैयार करने में कैसे मदद करता है।`,
      apply: `इस इंटर्नशिप के किसी व्यावहारिक चरण में ${module.title} का उपयोग कैसे करेंगे? अपना तरीका और उससे मिलने वाला प्रमाण बताइए।`,
      analyze: `${course.deliverable} के लिए ${module.title} का उपयोग करते समय किस सीमा, जोखिम या दूसरे तरीके पर विचार करना चाहिए, और क्यों?`,
    },
    bn: {
      understand: `নিজের ভাষায় ব্যাখ্যা করুন, ${module.title} কীভাবে ${course.deliverable} তৈরি করতে সাহায্য করে।`,
      apply: `ইন্টার্নশিপের একটি বাস্তব ধাপে ${module.title} কীভাবে কাজে লাগাবেন? পদ্ধতি আর কী প্রমাণ তৈরি হবে, তা বলুন।`,
      analyze: `${course.deliverable} তৈরি করতে ${module.title} ব্যবহার করলে কোন সীমাবদ্ধতা, ঝুঁকি বা বিকল্পের কথা ভাববেন, এবং কেন?`,
    },
  };
  return (prompt[languageCode as keyof typeof prompt] ?? prompt.en)[level];
}

function completeTextbookBlocks(blocks: StudyBookBlock[], course: Course, module: CourseModule, languageCode: string): StudyBookBlock[] {
  const result = [...blocks];
  const has = (type: StudyBookBlock["type"]) => result.some((block) => block.type === type);
  const title = module.title;
  const common = {
    en: {
      concept: "Concept guide",
      conceptText: `This chapter develops your understanding of ${title}. Connect the ideas to the task you will complete during the internship. Use the objectives as a checklist: explain the method, apply it to a realistic situation, and keep a clear record of the evidence you create. Separate what you observed from what you infer. If the evidence is incomplete, state what is missing instead of guessing.`,
      example: "Worked example",
      activity: "Practice task",
      activityText: `Create a small, clearly labelled example of ${title}. Use the method from this chapter, record the steps you take, and note one source of uncertainty. Explain how this work supports the course deliverable.`,
      diagram: "Chapter map",
      animation: "Process walkthrough",
      video: "Teacher script",
      videoText: `Hi, I'm Adhya. In this lesson, we will work through ${title}. Start by naming the task. Use the chapter objectives to choose a method. Apply it to a small example, and keep the evidence that supports your decision. Before you finish, check what the method cannot show. If you need more information, plan a safe next step with your guide. Pause and think: ${fallbackQuestion(course, module, "en", "understand")}`,
      reflect: "Pause and reflect",
    },
    hi: {
      concept: "मुख्य विचार",
      conceptText: `इस अध्याय में ${title} को समझें और इसे इंटर्नशिप के काम से जोड़ें। उद्देश्यों को एक जाँच-सूची की तरह लें: तरीका समझाएँ, उसे एक वास्तविक स्थिति में आज़माएँ और अपने काम का साफ़ रिकॉर्ड रखें। आपने जो देखा है और उससे जो निष्कर्ष निकाला है, उन्हें अलग रखें। अगर प्रमाण पूरा नहीं है, तो अनुमान लगाने के बजाय बताइए कि कौन-सी जानकारी अभी नहीं है।`,
      example: "उदाहरण के साथ समझें",
      activity: "अभ्यास का काम",
      activityText: `${title} का एक छोटा, साफ़ लेबल वाला उदाहरण बनाएँ। इस अध्याय का तरीका अपनाएँ, अपने कदम लिखें और अनिश्चितता का एक कारण बताएँ। समझाएँ कि यह काम पाठ्यक्रम के अंतिम प्रोजेक्ट में कैसे मदद करेगा।`,
      diagram: "अध्याय का नक्शा",
      animation: "कदम-दर-कदम प्रक्रिया",
      video: "शिक्षक की स्क्रिप्ट",
      videoText: `नमस्ते, मैं अध्या हूँ। इस पाठ में हम ${title} पर काम करेंगे। पहले काम को साफ़ शब्दों में बताएँ। फिर अध्याय के उद्देश्यों से सही तरीका चुनें। एक छोटे उदाहरण पर उसे आज़माएँ और अपने निर्णय का प्रमाण रखें। अंत में देखें कि यह तरीका क्या नहीं बता सकता। अगर और जानकारी चाहिए, तो अपने गाइड के साथ एक सुरक्षित अगला कदम तय करें। सोचकर बताइए: ${fallbackQuestion(course, module, "hi", "understand")}`,
      reflect: "सोचकर देखें",
    },
    bn: {
      concept: "মূল ধারণা",
      conceptText: `এই অধ্যায়ে ${title} বুঝে সেটাকে ইন্টার্নশিপের কাজের সঙ্গে মিলিয়ে দেখুন। লক্ষ্যগুলোকে একটা চেকলিস্ট হিসেবে নিন: পদ্ধতিটা বুঝিয়ে বলুন, বাস্তবসম্মত উদাহরণে ব্যবহার করুন, আর কাজের প্রমাণ গুছিয়ে রাখুন। কী দেখেছেন আর কী সিদ্ধান্তে পৌঁছেছেন, দুটো আলাদা করে লিখুন। প্রমাণ অসম্পূর্ণ হলে আন্দাজ না করে কোন তথ্যটা নেই, সেটা বলুন।`,
      example: "উদাহরণ দিয়ে দেখি",
      activity: "নিজে করে দেখুন",
      activityText: `${title} নিয়ে ছোট একটি নমুনা তৈরি করুন, আর প্রতিটি অংশে স্পষ্ট লেবেল দিন। এই অধ্যায়ের পদ্ধতি ব্যবহার করে কাজের ধাপগুলো লিখুন এবং অনিশ্চয়তার একটি কারণ উল্লেখ করুন। কোর্সের চূড়ান্ত কাজের সঙ্গে এই নমুনার সম্পর্কও বুঝিয়ে বলুন।`,
      diagram: "অধ্যায়ের মানচিত্র",
      animation: "ধাপে ধাপে প্রক্রিয়া",
      video: "শিক্ষকের স্ক্রিপ্ট",
      videoText: `নমস্কার, আমি অধ্যা। এই পাঠে আমরা ${title} নিয়ে কাজ করব। প্রথমে কাজটা কী, সেটা পরিষ্কার করে বলুন। তারপর অধ্যায়ের লক্ষ্য দেখে পদ্ধতি বেছে নিন। ছোট একটি উদাহরণে পদ্ধতিটা কাজে লাগান এবং আপনার সিদ্ধান্তের প্রমাণ রেখে দিন। শেষে ভাবুন, এই পদ্ধতিতে কী জানা যাবে না। আরও তথ্য দরকার হলে গাইডের সঙ্গে নিরাপদ পরের পদক্ষেপ ঠিক করুন। একটু ভেবে বলুন: ${fallbackQuestion(course, module, "bn", "understand")}`,
      reflect: "একটু ভেবে দেখুন",
    },
  }[languageCode as "en" | "hi" | "bn"] ?? {
    concept: "Concept guide",
    conceptText: `This chapter develops your understanding of ${title}. Connect the ideas to your internship task. Keep a clear record of the evidence you create and state what information is missing instead of guessing.`,
    example: "Worked example",
    activity: "Practice task",
    activityText: `Create a small example of ${title}, record your method, and note one source of uncertainty.`,
    diagram: "Chapter map",
    animation: "Process walkthrough",
    video: "Teacher script",
    videoText: `Hi, I'm Adhya. Let's work through ${title}. Use the objectives to choose a method, apply it to a small example, and check the limits of your evidence.`,
    reflect: "Pause and reflect",
  };
  if (!has("paragraph")) result.unshift({ type: "paragraph", heading: common.concept, body: common.conceptText });
  if (!has("worked_example")) result.push({
    type: "worked_example", heading: common.example,
    context: `Use a fictional ${course.category.toLowerCase()} situation to practise ${title}. Do not use real personal or sensitive information.`,
    steps: [{ title: "Set the task", body: `State the question you need to answer about ${title}.` }, { title: "Check the evidence", body: "Use a small, fictional or approved example and record what supports your conclusion." }],
    takeaway: "State one limitation and what evidence you would need next.",
  });
  if (!has("activity")) result.push({
    type: "activity", heading: common.activity, prompt: common.activityText,
    deliverable: `A short, labelled ${title} practice artefact with a note about its limits.`, minutes: 30,
  });
  if (!has("visual")) result.push({
    type: "visual", visualKind: "process", heading: common.diagram,
    description: `A course-specific overview of ${title}, from the task to evidence and review.`,
    altText: `Process map for ${title}`,
    labels: [title, "Choose a method", "Create evidence", "Review limits"],
  });
  if (!has("animation")) result.push({
    type: "animation", heading: common.animation,
    reducedMotionSummary: `Name the task, apply a method, keep evidence, and review its limits.`,
    steps: [
      { title: "Name the task", description: `State what you need to learn or produce about ${title}.` },
      { title: "Choose a method", description: "Select a safe method that fits the question." },
      { title: "Record evidence", description: "Keep a clear note of what you observed or created." },
      { title: "Review limits", description: "Name what the evidence cannot show yet." },
    ],
  });
  if (!has("video")) result.push({ type: "video", heading: common.video, transcript: common.videoText, durationMinutes: 2 });
  if (!has("reflection")) result.push({
    type: "reflection", heading: common.reflect,
    prompt: fallbackQuestion(course, module, languageCode, "analyze"),
  });
  return result;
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
        blocks.push({ type: "reflection", heading: "Pause and reflect", prompt: module.questions.analyze });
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
    editorialNote: `${source.editorialNote}\n\n${reviewNote("en")}`,
    modules,
  };
}

async function generateJson(prompt: string, name: string) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await ai.chat.completions.create({
        model: BOOK_MODEL,
        max_completion_tokens: 8192,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Return valid JSON only. Do not use markdown fences. Do not invent accreditation, field data, institutional approval, legal advice, diagnoses, or guarantees. Follow the output shape exactly." },
          { role: "user", content: prompt },
        ],
      }, { timeout: 180_000, usage: { area: "study-book-generation", userId: null } });
      const content = response.choices[0]?.message.content;
      if (!content) {
        const choice = response.choices[0];
        throw new Error(`${name}: empty model response (finish=${choice?.finish_reason ?? "none"}, refusal=${Boolean(choice?.message.refusal)}, completionTokens=${response.usage?.completion_tokens ?? "unknown"})`);
      }
      return JSON.parse(content) as unknown;
    } catch (error) {
      lastError = error;
      if (attempt === 3) break;
      logProgress(`${name}: request attempt ${attempt}/3 failed (${error instanceof Error ? error.message : String(error)}); retrying.`, "WARN");
      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 5000, 15000)));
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

function newBookPrompt(course: Course, languageCode: string, sourceModules: CourseModule[]) {
  const lang = supportedLanguages.find((item) => item.code === languageCode)?.label ?? languageCode;
  return `Write the full digital textbook for this distinct internship course in ${lang}.
COURSE: ${course.title} (ID ${course.id})
CATEGORY: ${course.category}
DESCRIPTION: ${course.description}
DISCIPLINES: ${course.disciplines.join(", ")}
FINAL PRACTICAL DELIVERABLE: ${course.deliverable}
WORK MODE: ${course.mode}
MODULE PLAN FOR THIS REQUEST: ${JSON.stringify(outlineFor({ ...course, modules: sourceModules }))}
VISUAL ASSET PLAN: ${JSON.stringify(course.visualAssets ?? [])}
ANIMATED VIDEO PLAN: ${JSON.stringify(course.videoPlans ?? [])}

Make the book specific to this discipline. Do not reuse generic examples from a different course. Connect every chapter to its module title and final deliverable. Each module is one chapter with one lesson (about 30–60 minutes of guided study plus practice). Write only the modules in this request, in their supplied order. Keep module IDs, order, titles, and 60/120-hour allocations exactly aligned to this chunk. Set extended=true only when the source module type explicitly says "Extended"; do not infer this from zero hours because imported plans sometimes store estimates in only one pathway column. Include one lesson per module, with id "<module id>-l1".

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

function translationPrompt(course: Course, languageCode: string, english: StudyBookLocaleContent, firstChunk: boolean) {
  const lang = supportedLanguages.find((item) => item.code === languageCode)?.label ?? languageCode;
  return `Translate and localize this chunk of the ${course.title} textbook into ${lang}. Translate every heading, paragraph, example, activity, diagram label, animation step, video transcript, reflection, objective, and cognitive question. Keep IDs, module order, lesson order, block types, hours, minutes, and the number of objectives/questions unchanged. Preserve correct technical meaning, but do not translate technical terms literally when students normally use an English term.

For Bengali, use original-sounding Indian Bengali from West Bengal, not Bangladeshi Bengali and not a literal translation. For Hindi, use natural Indian classroom Hindi. Keep the same safety, privacy, ethics, and academic-review limits as the source. Preserve fictional examples as fictional.

Return only this JSON object: {"title":"...","introduction":"...","editorialNote":"...","modules":[{"id":"...","title":"...","objectives":["..."],"lessons":[{"id":"...","title":"...","minutes":45,"blocks":[{"type":"..."}],"questions":{"understand":"...","apply":"...","analyze":"..."}}]}]}

Course: ${course.title}. ${firstChunk ? "Localize the book title, introduction, and editorial note for this edition." : "Repeat the same localized book title, introduction, and editorial note as the other chunks."} Course-specific source chunk: ${JSON.stringify(english)}`;
}

async function generateLocaleInChunks(course: Course, languageCode: string, english?: StudyBookLocaleContent) {
  const chunkSize = 2;
  const chunks = Array.from({ length: Math.ceil(course.modules.length / chunkSize) }, (_, index) =>
    course.modules.slice(index * chunkSize, (index + 1) * chunkSize));
  const modules: StudyBookModuleContent[] = [];
  let header: Pick<StudyBookLocaleContent, "title" | "introduction" | "editorialNote"> | undefined;

  for (const [index, sourceModules] of chunks.entries()) {
    logProgress(`${course.id} ${languageCode}: generating modules ${index * chunkSize + 1}-${index * chunkSize + sourceModules.length} of ${course.modules.length}.`);
    const englishChunk = english ? {
      ...english,
      modules: english.modules.slice(index * chunkSize, index * chunkSize + sourceModules.length),
    } : undefined;
    const prompt = englishChunk
      ? translationPrompt(course, languageCode, englishChunk, index === 0)
      : newBookPrompt(course, languageCode, sourceModules);
    const chunkName = `${course.id} ${languageCode} book chunk ${index + 1}/${chunks.length}`;
    let normalized: StudyBookLocaleContent | undefined;
    let validationError: string | undefined;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const attemptPrompt = validationError
        ? `${prompt}\n\nCORRECTION: The previous response failed validation: ${validationError}. Return exactly ${sourceModules.length} module object(s), with the requested IDs and order. Do not add, omit, or merge modules. Return only the corrected JSON object.`
        : prompt;
      const raw = await generateJson(attemptPrompt, chunkName);
      try {
        normalized = normalizeLocale(raw, course, languageCode, sourceModules);
        break;
      } catch (error) {
        validationError = error instanceof Error ? error.message : String(error);
        if (attempt === 3) {
          throw new Error(`${chunkName}: response failed structural validation after 3 attempts (${validationError})`);
        }
        logProgress(`${chunkName}: output validation attempt ${attempt}/3 failed (${validationError}); retrying the chunk.`, "WARN");
        await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
      }
    }
    if (!normalized) throw new Error(`${chunkName}: no valid module content was produced.`);
    if (index === 0) {
      header = { title: normalized.title, introduction: normalized.introduction, editorialNote: normalized.editorialNote };
    }
    modules.push(...normalized.modules);
    logProgress(`${course.id} ${languageCode}: saved chunk ${index + 1}/${chunks.length} in memory.`);
  }
  if (!header || modules.length !== course.modules.length) throw new Error(`${course.id}/${languageCode}: generated book is incomplete.`);
  return { ...header, modules } satisfies StudyBookLocaleContent;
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
      blocks: sanitizeBlocks(lesson.blocks),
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
  }, { concurrency: 1, retries: 3, minTimeout: 2000, maxTimeout: 30000, onProgress: (done, total) => {
    logProgress(`Community Survey ${languageCode} chapters: ${done}/${total}`);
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
    if (!await localeExists(edition.id, "en") || edition.status === "draft") await saveLocale(edition.id, "en", english);
    for (const languageCode of ["hi", "bn"]) {
      if (await localeExists(edition.id, languageCode) && edition.status !== "draft") continue;
      const translated = await generateCommunityTranslations(course, english, languageCode);
      await saveLocale(edition.id, languageCode, translated);
      logProgress(`Saved Community Survey ${languageCode} edition.`);
    }
  } else {
    let english: StudyBookLocaleContent | undefined;
    const existingEnglish = await db.select().from(studyBookLocales)
      .where(and(eq(studyBookLocales.editionId, edition.id), eq(studyBookLocales.languageCode, "en"))).limit(1);
    english = existingEnglish[0] ?? undefined;
    if (!english) {
      english = await generateLocaleInChunks(course, "en");
      await saveLocale(edition.id, "en", english);
    }
    for (const languageCode of ["hi", "bn"]) {
      if (await localeExists(edition.id, languageCode)) continue;
      const localized = await generateLocaleInChunks(course, languageCode, english);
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
  const coursesPath = path.resolve(currentDir, "../content-seed/courses.json");
  const raw = JSON.parse(await readFile(coursesPath, "utf8")) as Course[];
  if (raw.length !== 30 || raw.some((course) => !course.modules.length)) {
    throw new Error("Expected the 30 course plans and their module outlines before generating books.");
  }
  logProgress("Generating database-backed English, Hindi and Bengali course books for 30 courses.");
  logProgress(`Course-level parallelism: ${COURSE_GENERATION_CONCURRENCY} courses at a time.`);
  logProgress("Course content remains an educational draft and requires academic and safety review.");
  await batchProcess(raw, processCourse, {
    concurrency: COURSE_GENERATION_CONCURRENCY,
    retries: 2,
    minTimeout: 2000,
    maxTimeout: 30000,
    onProgress: (done, total) => logProgress(`Published course book ${done}/${total}.`),
  });
  logProgress("All course books are stored and published in the development database.");
}

main().catch((error) => {
  logProgress(`Study book generation stopped: ${error instanceof Error ? error.stack ?? error.message : String(error)}`, "ERROR");
  process.exitCode = 1;
}).finally(async () => {
  await db.$client.end();
});
