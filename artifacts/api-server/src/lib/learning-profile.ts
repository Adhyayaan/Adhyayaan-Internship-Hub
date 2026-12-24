/**
 * Database-facing helpers for the learning profile: progress state, localised test views, the student report,
 * and the derived AI profile and guide summary that other features read.
 */
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { learningV1 } from "@workspace/contracts";
import {
  db, learningProfileAttempts, learningProfiles,
  type Learner, type LearningProfile, type LearningProfileAttempt,
} from "@workspace/db";
import {
  LANGS, bankVersion, interestTitles, itemById, parts, partsForSitting, reviewed, scaleLabels, scaleTitles, skillTitles,
  type InterestType, type Lang, type Part, type ReasoningSkill, type ScaleId,
} from "../data/learning-profile-v1";
import { adaptText, fitOptions, interestText, reasoningText, scaleText, type AdaptKey } from "../data/learning-profile-text";
import {
  deriveAiProfile, deriveGuideSummary, firstLookScales, aiProfilePrompt,
  type AiProfile, type GuideSummary, type Scales,
} from "./learning-profile-derive";
import type { InterestResult, ProfileContext, ProfileResponse, Quality, ReasoningResult, ScenarioResult } from "./learning-profile-score";
import { matchCourses } from "./course-match";
import { courses } from "./catalog";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

/** Whether the older assessment left a report (Learning's). Only decides whether a link shows: unknown shows none. */
async function hasLegacyReport(learnerId: string) {
  return rpc("profile", "learning", learningV1.LearnerRecordsService).hasAssessmentReport({ learnerId })
    .then((reply) => reply.hasReport)
    .catch((error: unknown) => { logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not ask Learning about the older report"); return false; });
}

export const CONSENT_VERSION = "2026-12";
/** Sitting 2 is due this long after sitting 1. */
export const SITTING_TWO_DUE_DAYS = 7;
/** A sitting with good-enough answers can be retaken after this long. */
export const RETAKE_AFTER_DAYS = 90;

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Reader = Db | Tx;

export const isLang = (value: unknown): value is Lang => typeof value === "string" && (LANGS as readonly string[]).includes(value);
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const qualityLevel = (q: unknown) => (q as Quality | null)?.level ?? null;

export async function loadProfile(reader: Reader, userId: string) {
  const [row] = await reader.select().from(learningProfiles).where(eq(learningProfiles.userId, userId)).limit(1);
  return row ?? null;
}

export async function openAttempt(reader: Reader, userId: string, sitting: 1 | 2) {
  const [row] = await reader.select().from(learningProfileAttempts)
    .where(and(eq(learningProfileAttempts.userId, userId), eq(learningProfileAttempts.sitting, sitting), isNull(learningProfileAttempts.completedAt)))
    .limit(1);
  return row ?? null;
}

export async function latestCompleted(reader: Reader, userId: string, sitting: 1 | 2) {
  const [row] = await reader.select().from(learningProfileAttempts)
    .where(and(eq(learningProfileAttempts.userId, userId), eq(learningProfileAttempts.sitting, sitting), isNotNull(learningProfileAttempts.completedAt)))
    .orderBy(desc(learningProfileAttempts.completedAt)).limit(1);
  return row ?? null;
}

/** May the student start this sitting again? Only when the last one needs a retake, or long enough has passed. */
export function canRetake(done: LearningProfileAttempt, now = Date.now()) {
  return qualityLevel(done.quality) === "retake" || now - done.completedAt!.getTime() >= RETAKE_AFTER_DAYS * 86_400_000;
}

const partSummary = (part: Part, lang: Lang) => ({ id: part.id, title: part.title[lang], minutes: part.minutes, itemCount: part.items.length, timeLimitSec: part.timeLimitSec ?? null });
const sittingTotal = (sitting: 1 | 2) => partsForSitting(sitting).reduce((n, p) => n + p.items.length, 0);

export async function profileState(learner: Learner) {
  const profile = await loadProfile(db, learner.id);
  const lang: Lang = isLang(profile?.language) ? profile.language : "en";
  const legacy = await hasLegacyReport(learner.id);
  const sittings = [];
  for (const sitting of [1, 2] as const) {
    const [open, done] = await Promise.all([openAttempt(db, learner.id, sitting), latestCompleted(db, learner.id, sitting)]);
    const total = sittingTotal(sitting);
    const locked = sitting === 2 && !profile?.coreCompletedAt;
    const status = open ? "inProgress" : done ? "done" : locked ? "locked" : "available";
    sittings.push({
      sitting, status, total,
      minutes: partsForSitting(sitting).reduce((n, p) => n + p.minutes, 0),
      parts: partsForSitting(sitting).map((p) => partSummary(p, lang)),
      attemptId: open?.id ?? null,
      answered: open ? open.responses.length : done ? total : 0,
      completedAt: iso(done?.completedAt),
      quality: qualityLevel(done?.quality),
    });
  }
  return {
    bankVersion, consentVersion: CONSENT_VERSION, language: lang,
    reviewedLanguages: LANGS.filter((l) => reviewed[l]),
    consentedAt: profile?.consentVersion === CONSENT_VERSION ? iso(profile.consentedAt) : null,
    context: (profile?.context && Object.keys(profile.context).length ? profile.context : null) as ProfileContext | null,
    prefill: { name: learner.name, college: learner.college, discipline: learner.discipline },
    sittings,
    coreCompletedAt: iso(profile?.coreCompletedAt), fullCompletedAt: iso(profile?.fullCompletedAt), dueAt: iso(profile?.dueAt),
    hasLegacyReport: legacy,
  };
}

/** The attempt as the student sees it: items in this attempt's order, in their language, with no answer keys. */
export function attemptView(attempt: LearningProfileAttempt, lang: Lang) {
  const order = attempt.itemOrder as unknown as Record<string, string[]>;
  const sitting = attempt.sitting as 1 | 2;
  return {
    id: attempt.id, sitting, language: lang, startedAt: attempt.startedAt.toISOString(), responses: attempt.responses,
    parts: partsForSitting(sitting).map((part) => ({
      id: part.id, title: part.title[lang], intro: part.intro[lang], responseScale: part.responseScale,
      labels: part.responseScale === "choice" ? [] : scaleLabels[part.responseScale].map((l) => l[lang]),
      minutes: part.minutes, timeLimitSec: part.timeLimitSec ?? null,
      items: (order[part.id] ?? part.items.map((i) => i.id)).map((id) => {
        const item = itemById.get(id)!;
        return {
          id: item.id, kind: item.kind, text: item.text[lang],
          options: item.kind === "reasoning" || item.kind === "scenario" ? item.options.map((o) => o[lang]) : [],
        };
      }),
    })),
  };
}

/** Merge a batch of answers into saved ones; later answers to the same item replace earlier ones. */
export function mergeResponses(saved: ProfileResponse[], batch: ProfileResponse[]) {
  const byId = new Map(saved.map((r) => [r.itemId, r]));
  for (const r of batch) byId.set(r.itemId, r);
  return [...byId.values()];
}

const personalityParts = new Set(parts.filter((p) => p.id === "work").flatMap((p) => p.items.map((i) => i.id)));
const scaleGroup = (id: ScaleId) => {
  const sample = [...itemById.values()].find((i) => i.kind === "likert" && i.scale === id);
  return sample && personalityParts.has(sample.id) ? "personality" as const : "learning" as const;
};

/** Recompute the AI profile and guide summary from what the profile row holds now. */
export function deriveFromProfile(profile: Pick<LearningProfile, "scales" | "context" | "reasoning" | "interests" | "scenarios">, skipPartTwo = false) {
  const inputs = {
    scales: profile.scales as Scales,
    context: (profile.context && Object.keys(profile.context).length ? profile.context : null) as ProfileContext | null,
    reasoning: skipPartTwo ? null : profile.reasoning as ReasoningResult | null,
    interests: skipPartTwo ? null : profile.interests as InterestResult | null,
    scenarios: skipPartTwo ? null : profile.scenarios as ScenarioResult | null,
  };
  return { aiProfile: deriveAiProfile(inputs), guideSummary: deriveGuideSummary(inputs) };
}

export async function profileReport(userId: string) {
  const profile = await loadProfile(db, userId);
  if (!profile?.coreCompletedAt) return null;
  const lang: Lang = isLang(profile.language) ? profile.language : "en";
  const [core, full] = await Promise.all([latestCompleted(db, userId, 1), latestCompleted(db, userId, 2)]);
  const scales = profile.scales as Scales;
  const feedback = (profile.feedback ?? {}) as Record<string, number>;
  const interests = profile.interests as InterestResult | null;
  const reasoning = profile.reasoning as ReasoningResult | null;
  const ai = profile.aiProfile as AiProfile | null;
  return {
    language: lang,
    coreCompletedAt: iso(profile.coreCompletedAt), fullCompletedAt: iso(profile.fullCompletedAt), dueAt: iso(profile.dueAt),
    quality: { core: qualityLevel(core?.quality), full: qualityLevel(full?.quality) },
    scales: (Object.keys(scaleTitles) as ScaleId[]).filter((id) => scales[id]).map((id) => ({
      id, group: scaleGroup(id), title: scaleTitles[id][lang], score: Math.round(scales[id]!.score), band: scales[id]!.band,
      text: scaleText[id][scales[id]!.band][lang], fit: typeof feedback[id] === "number" ? feedback[id]! : null,
    })),
    firstLook: firstLookScales(scales),
    interests: interests ? {
      code: interests.code, differentiated: interests.differentiated,
      types: (Object.keys(interests.scores) as InterestType[])
        .sort((a, b) => interests.scores[b] - interests.scores[a])
        .map((type) => ({ type, title: interestTitles[type][lang], score: Math.round(interests.scores[type]), text: interestText[type][lang] })),
    } : null,
    reasoning: reasoning ? {
      band: reasoning.band, text: reasoningText[reasoning.band][lang], correct: reasoning.correct, total: reasoning.total,
      skills: (Object.keys(reasoning.bySkill) as ReasoningSkill[]).map((skill) => ({ skill, title: skillTitles[skill][lang], ...reasoning.bySkill[skill] })),
    } : null,
    adapt: (ai?.adapt ?? []).map((key: AdaptKey) => ({ key, text: adaptText[key][lang] })),
    fitOptions: fitOptions.map((o) => o[lang]),
  };
}

/** Guide/admin view: how to support the learner, never raw trait scores. */
export async function learnerSummary(learnerId: string) {
  const profile = await loadProfile(db, learnerId);
  if (!profile?.coreCompletedAt || !profile.guideSummary) return null;
  const summary = profile.guideSummary as GuideSummary;
  return {
    learnerId, coreCompletedAt: iso(profile.coreCompletedAt), fullCompletedAt: iso(profile.fullCompletedAt), quality: profile.quality,
    ...summary,
  };
}

/**
 * The prompt block AI features add to their system prompt, or null when the learner has no usable profile
 * (callers then fall back to the older teaching signals).
 */
export async function learnerAiProfile(userId: string): Promise<AiProfile | null> {
  const [row] = await db.select({ aiProfile: learningProfiles.aiProfile, quality: learningProfiles.quality })
    .from(learningProfiles).where(eq(learningProfiles.userId, userId)).limit(1);
  if (!row?.aiProfile || row.quality === "retake") return null;
  return row.aiProfile as AiProfile;
}



/**
 * Internships that fit the student, best first, leaving out ones they joined. Works before the profile exists
 * (subject only) and gets sharper after part 1 and again after part 2. Rushed part 2 answers are not used.
 */
export async function profileCourseMatches(learner: Pick<Learner, "id" | "discipline">, joined: string[], limit = 4) {
  const profile = await loadProfile(db, learner.id);
  const full = profile?.fullCompletedAt ? await latestCompleted(db, learner.id, 2) : null;
  const useInterests = !!profile?.interests && qualityLevel(full?.quality) !== "retake";
  const matches = matchCourses({
    courses, exclude: joined, limit, discipline: learner.discipline,
    context: (profile?.context && Object.keys(profile.context).length ? profile.context : null) as ProfileContext | null,
    scales: (profile?.coreCompletedAt ? profile.scales : {}) as Scales,
    interests: useInterests ? profile!.interests as InterestResult : null,
  });
  return {
    basedOn: useInterests ? "full" as const : profile?.coreCompletedAt ? "partOne" as const : "subject" as const,
    items: matches.map((m) => ({ course: courses.find((c) => c.id === m.courseId)!, fit: m.fit, reasons: m.reasons })),
  };
}
