/**
 * Scoring for the learning profile. Pure functions only, so they can be unit tested without a database.
 *
 * Scales: the mean of 1–5 answers (reverse-keyed items flipped), shown as 0–100. Until platform norms exist,
 * bands use fixed cut points on that scale: below 37.5 is "lower", 62.5 and above is "higher". The raw mean
 * is stored so percentile norms can be applied later without re-scoring answers.
 */
import {
  bankVersion, itemById, partsForSitting, type InterestType, type Item, type Lang, type Part, type ReasoningSkill, type ScaleId,
} from "../data/learning-profile-v1.ts";
import type { Band } from "../data/learning-profile-text";

export type ProfileResponse = { itemId: string; value: number | null; ms: number };

export type ScaleScore = { mean: number; score: number; band: Band; answered: number; total: number };
export type QualityFlag = "attention" | "too-fast" | "same-answer" | "contradictory" | "rushed-puzzles" | "timed-out";
export type Quality = { level: "good" | "usable" | "retake"; flags: QualityFlag[]; attentionPassed: number; attentionTotal: number; medianMs: number };

export type ReasoningResult = {
  correct: number; total: number; unanswered: number; band: "building" | "solid" | "strong";
  bySkill: Record<ReasoningSkill, { correct: number; total: number }>;
};
export type InterestResult = { scores: Record<InterestType, number>; code: string; differentiated: boolean; top: InterestType[] };
export type ScenarioResult = { itemId: string; choice: number; tag: string }[];

export type ProfileContext = {
  yearOfStudy: "1" | "2" | "3" | "4" | "pg" | "graduated";
  goals: ("job" | "government" | "higherStudies" | "business" | "unsure")[];
  weeklyHours: "lt3" | "3to6" | "6to10" | "gt10";
  device: "phone" | "computer" | "both";
  learningLanguage: Lang;
  englishComfort: "easy" | "some" | "hard";
  workExperience: ("none" | "internship" | "partTime" | "family" | "volunteer")[];
  helpWanted: ("concepts" | "exams" | "projects" | "career" | "communication" | "time")[];
  connectivity: "good" | "patchy" | "poor";
};

const LIKERT_FAST_MS = 800;
const PUZZLE_FAST_MS = 3000;
const SAME_ANSWER_RUN = 10;

/** Deterministic shuffle so a resumed attempt keeps the same order. */
export function seededOrder(ids: string[], seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; };
  const out = [...ids];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Item order per part for one attempt. Attention checks never land first or last. */
export function attemptOrder(sitting: 1 | 2, attemptId: string): Record<string, string[]> {
  const order: Record<string, string[]> = {};
  for (const part of partsForSitting(sitting)) {
    const ids = part.items.map((i) => i.id);
    if (!part.shuffle) { order[part.id] = ids; continue; }
    const checks = part.items.filter((i) => i.kind === "check").map((i) => i.id);
    const rest = seededOrder(ids.filter((id) => !checks.includes(id)), `${attemptId}:${part.id}`);
    for (const [n, check] of checks.entries()) rest.splice(Math.floor(rest.length * (n + 1) / (checks.length + 1)), 0, check);
    order[part.id] = rest;
  }
  return order;
}

export function validValue(item: Item, value: number | null) {
  if (value === null) return item.kind === "reasoning";
  const max = item.kind === "reasoning" || item.kind === "scenario" ? item.options.length - 1 : 4;
  return Number.isInteger(value) && value >= 0 && value <= max;
}

const bandOf = (score: number): Band => (score < 37.5 ? "lower" : score >= 62.5 ? "higher" : "typical");
const round1 = (n: number) => Math.round(n * 10) / 10;
const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** 1–5 value for a 0–4 answer, with reverse keying applied. */
const keyed = (value: number, reverse?: boolean) => (reverse ? 4 - value : value) + 1;

export function scoreScales(responses: ProfileResponse[]): Partial<Record<ScaleId, ScaleScore>> {
  const sums = new Map<ScaleId, { sum: number; answered: number; total: number }>();
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  for (const part of partsForSitting(1)) for (const item of part.items) {
    if (item.kind !== "likert") continue;
    const entry = sums.get(item.scale) ?? { sum: 0, answered: 0, total: 0 };
    entry.total++;
    const value = byId.get(item.id)?.value;
    if (typeof value === "number") { entry.sum += keyed(value, item.reverse); entry.answered++; }
    sums.set(item.scale, entry);
  }
  const out: Partial<Record<ScaleId, ScaleScore>> = {};
  for (const [scale, { sum, answered, total }] of sums) {
    if (!answered) continue;
    const mean = sum / answered;
    const score = Math.round(((mean - 1) / 4) * 100);
    out[scale] = { mean: round1(mean), score, band: bandOf(score), answered, total };
  }
  return out;
}

export function scoreReasoning(responses: ProfileResponse[]): ReasoningResult {
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  const bySkill = { number: { correct: 0, total: 0 }, letter: { correct: 0, total: 0 }, verbal: { correct: 0, total: 0 }, logic: { correct: 0, total: 0 } };
  let correct = 0, total = 0, unanswered = 0;
  for (const part of partsForSitting(2)) for (const item of part.items) {
    if (item.kind !== "reasoning") continue;
    total++; bySkill[item.skill].total++;
    const value = byId.get(item.id)?.value;
    if (typeof value !== "number") { unanswered++; continue; }
    if (value === item.correct) { correct++; bySkill[item.skill].correct++; }
  }
  const share = total ? correct / total : 0;
  return { correct, total, unanswered, bySkill, band: share >= 0.75 ? "strong" : share >= 0.4 ? "solid" : "building" };
}

export function scoreInterests(responses: ProfileResponse[]): InterestResult {
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  const sums: Record<InterestType, { sum: number; n: number }> = { R: { sum: 0, n: 0 }, I: { sum: 0, n: 0 }, A: { sum: 0, n: 0 }, S: { sum: 0, n: 0 }, E: { sum: 0, n: 0 }, C: { sum: 0, n: 0 } };
  for (const part of partsForSitting(2)) for (const item of part.items) {
    if (item.kind !== "interest") continue;
    const value = byId.get(item.id)?.value;
    if (typeof value === "number") { sums[item.type].sum += value; sums[item.type].n++; }
  }
  const scores = Object.fromEntries((Object.keys(sums) as InterestType[]).map((k) => [k, sums[k].n ? Math.round((sums[k].sum / sums[k].n / 4) * 100) : 0])) as Record<InterestType, number>;
  // RIASEC order breaks ties so the code is stable.
  const ranked = (["R", "I", "A", "S", "E", "C"] as InterestType[]).sort((a, b) => scores[b] - scores[a]);
  const differentiated = scores[ranked[0]!] >= 50 && scores[ranked[0]!] - scores[ranked[5]!] >= 25;
  const top = ranked.slice(0, 3);
  return { scores, top, differentiated, code: top.join("") };
}

export function scoreScenarios(responses: ProfileResponse[]): ScenarioResult {
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  return partsForSitting(2).flatMap((p) => p.items).flatMap((item) => {
    if (item.kind !== "scenario") return [];
    const value = byId.get(item.id)?.value;
    return typeof value === "number" ? [{ itemId: item.id, choice: value, tag: item.tags[value]! }] : [];
  });
}

/** Longest run of the same answer, in the order the items were shown. */
function longestRun(order: string[], byId: Map<string, ProfileResponse>) {
  let best = 0, run = 0, prev: number | null = null;
  for (const id of order) {
    const value = byId.get(id)?.value ?? null;
    if (value !== null && value === prev) run++; else run = 1;
    prev = value;
    best = Math.max(best, run);
  }
  return best;
}

export function assessQuality(sitting: 1 | 2, responses: ProfileResponse[], order: Record<string, string[]>): Quality {
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  const parts: Part[] = partsForSitting(sitting);
  const flags = new Set<QualityFlag>();
  let attentionPassed = 0, attentionTotal = 0;
  const rated: ProfileResponse[] = [];
  for (const part of parts) {
    if (part.responseScale !== "choice" && longestRun(order[part.id] ?? [], byId) >= SAME_ANSWER_RUN) flags.add("same-answer");
    for (const item of part.items) {
      const r = byId.get(item.id);
      if (item.kind === "check") { attentionTotal++; if (r?.value === item.expect) attentionPassed++; }
      if ((item.kind === "likert" || item.kind === "interest") && r) rated.push(r);
    }
  }
  const medianMs = median(rated.map((r) => r.ms));
  if (rated.length && (medianMs < 1200 || rated.filter((r) => r.ms < LIKERT_FAST_MS).length / rated.length > 0.3)) flags.add("too-fast");
  if (sitting === 1) {
    // Agreeing strongly with both a statement and its opposite on several scales suggests careless answering.
    const scaleSides = new Map<ScaleId, { pos: number[]; neg: number[] }>();
    for (const part of parts) for (const item of part.items) {
      if (item.kind !== "likert") continue;
      const value = byId.get(item.id)?.value;
      if (typeof value !== "number") continue;
      const side = scaleSides.get(item.scale) ?? { pos: [], neg: [] };
      (item.reverse ? side.neg : side.pos).push(value);
      scaleSides.set(item.scale, side);
    }
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const contradictions = [...scaleSides.values()].filter((s) => s.pos.length && s.neg.length && avg(s.pos) >= 3 && avg(s.neg) >= 3).length;
    if (contradictions >= 3) flags.add("contradictory");
  } else {
    const puzzles = parts.flatMap((p) => p.items).filter((i) => i.kind === "reasoning");
    const answered = puzzles.map((i) => byId.get(i.id)).filter((r): r is ProfileResponse => typeof r?.value === "number");
    if (answered.length >= 4 && answered.filter((r) => r.ms < PUZZLE_FAST_MS).length / answered.length > 0.5) flags.add("rushed-puzzles");
    if (puzzles.length - answered.length > puzzles.length / 2) flags.add("timed-out");
  }
  if (attentionTotal && attentionPassed < attentionTotal) flags.add("attention");
  const failedChecks = attentionTotal - attentionPassed;
  const level = failedChecks >= 2 || flags.size >= 2 ? "retake" : flags.size === 1 ? "usable" : "good";
  return { level, flags: [...flags], attentionPassed, attentionTotal, medianMs: Math.round(medianMs) };
}

/** Every item in the sitting has a valid answer (reasoning may be left unanswered when time runs out). */
export function sittingComplete(sitting: 1 | 2, responses: ProfileResponse[]) {
  const byId = new Map(responses.map((r) => [r.itemId, r]));
  return partsForSitting(sitting).every((part) => part.items.every((item) => {
    const r = byId.get(item.id);
    return !!r && validValue(item, r.value);
  }));
}

export function knownItem(sitting: 1 | 2, itemId: string) {
  const item = itemById.get(itemId);
  return item && partsForSitting(sitting).some((p) => p.items.includes(item)) ? item : undefined;
}

export { bankVersion };
