import assert from "node:assert/strict";
import test from "node:test";
import { setContentSnapshot } from "./content-store.ts";
import { seedDocuments } from "../content-seed/index.ts";

// The question bank comes from the content store; fill it from the seed copy before loading it.
setContentSnapshot(seedDocuments());
const { LANGS, parts, partsForSitting, itemById } = await import("../data/learning-profile-v1.ts");
const { adaptText, scaleText } = await import("../data/learning-profile-text.ts");
const {
  assessQuality, attemptOrder, scoreInterests, scoreReasoning, scoreScales, scoreScenarios, sittingComplete, validValue,
} = await import("./learning-profile-score.ts");
const { deriveAiProfile, deriveGuideSummary, firstLookScales } = await import("./learning-profile-derive.ts");

const items = (sitting) => partsForSitting(sitting).flatMap((p) => p.items);
/** Answer every item in a sitting with a function of the item. */
const answer = (sitting, pick, ms = 2500) => items(sitting).map((item) => ({ itemId: item.id, value: pick(item), ms }));
const honest = (item) => (item.kind === "check" ? item.expect : item.kind === "likert" ? (item.reverse ? 1 : 3) : item.kind === "reasoning" ? item.correct : item.kind === "scenario" ? 0 : 2);

test("item bank is complete in every language and ids are unique", () => {
  const ids = parts.flatMap((p) => p.items.map((i) => i.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(itemById.size, ids.length);
  for (const item of parts.flatMap((p) => p.items)) {
    for (const lang of LANGS) assert.ok(item.text[lang]?.trim(), `${item.id} ${lang}`);
    if (item.kind === "reasoning" || item.kind === "scenario") {
      assert.equal(item.options.length, 4, item.id);
      for (const o of item.options) for (const lang of LANGS) assert.ok(o[lang]?.trim(), `${item.id} option ${lang}`);
    }
    if (item.kind === "reasoning") assert.ok(item.correct >= 0 && item.correct < 4);
  }
  for (const bands of Object.values(scaleText)) for (const text of Object.values(bands)) for (const lang of LANGS) assert.ok(text[lang]);
  for (const text of Object.values(adaptText)) for (const lang of LANGS) assert.ok(text[lang]);
});

test("bank sizes match the plan", () => {
  const count = (kind) => parts.flatMap((p) => p.items).filter((i) => i.kind === kind).length;
  assert.equal(count("likert"), 58);
  assert.equal(count("check"), 2);
  assert.equal(count("reasoning"), 16);
  assert.equal(count("interest"), 36);
  assert.equal(count("scenario"), 6);
  const keys = parts.flatMap((p) => p.items).filter((i) => i.kind === "reasoning").map((i) => i.correct);
  for (const k of [0, 1, 2, 3]) assert.ok(keys.filter((x) => x === k).length >= 3, `answer position ${k} is used`);
});

test("reverse-keyed items flip, and scores map to bands", () => {
  const high = scoreScales(answer(1, (i) => (i.kind === "likert" ? (i.reverse ? 0 : 4) : 0)));
  assert.equal(high.conscientiousness.score, 100);
  assert.equal(high.conscientiousness.band, "higher");
  const low = scoreScales(answer(1, (i) => (i.kind === "likert" ? (i.reverse ? 4 : 0) : 0)));
  assert.equal(low.conscientiousness.score, 0);
  assert.equal(low.conscientiousness.band, "lower");
  const mid = scoreScales(answer(1, () => 2));
  assert.equal(mid.openness.score, 50);
  assert.equal(mid.openness.band, "typical");
  assert.equal(Object.keys(mid).length, 12);
});

test("reasoning counts correct answers, skills and time-outs", () => {
  const all = scoreReasoning(answer(2, (i) => (i.kind === "reasoning" ? i.correct : 0)));
  assert.equal(all.correct, 16);
  assert.equal(all.band, "strong");
  assert.equal(all.bySkill.logic.correct, 4);
  const half = scoreReasoning(answer(2, (i) => (i.kind === "reasoning" ? (i.id.endsWith("1") || i.id.endsWith("2") ? i.correct : null) : 0)));
  assert.equal(half.correct, 8);
  assert.equal(half.unanswered, 8);
  assert.equal(half.band, "solid");
});

test("interest code ranks types and detects a flat profile", () => {
  const social = scoreInterests(answer(2, (i) => (i.kind === "interest" ? (i.type === "S" ? 4 : i.type === "A" ? 3 : i.type === "I" ? 2 : 0) : 0)));
  assert.equal(social.code, "SAI");
  assert.equal(social.differentiated, true);
  const flat = scoreInterests(answer(2, (i) => (i.kind === "interest" ? 2 : 0)));
  assert.equal(flat.differentiated, false);
});

test("scenario choices become tags", () => {
  const result = scoreScenarios(answer(2, (i) => (i.kind === "scenario" ? 2 : 0)));
  assert.equal(result.length, 6);
  assert.equal(result.find((r) => r.itemId === "s-integrity").tag, "checks-rules");
});

test("quality: careful answers are good; straight-lining, speed and failed checks are flagged", () => {
  const order1 = attemptOrder(1, "attempt-a");
  assert.equal(assessQuality(1, answer(1, honest), order1).level, "good");
  const lazy = assessQuality(1, answer(1, () => 4, 300), order1);
  assert.equal(lazy.level, "retake");
  assert.ok(lazy.flags.includes("same-answer"));
  assert.ok(lazy.flags.includes("too-fast"));
  assert.ok(lazy.flags.includes("contradictory"));
  assert.ok(lazy.flags.includes("attention"));
  const oneSlip = answer(1, honest).map((r) => (r.itemId === "p-check" ? { ...r, value: 3 } : r));
  assert.equal(assessQuality(1, oneSlip, order1).level, "usable");
  const rushed = answer(2, (i) => (i.kind === "reasoning" ? 0 : honest(i)), 900);
  assert.ok(assessQuality(2, rushed, attemptOrder(2, "attempt-b")).flags.includes("rushed-puzzles"));
});

test("item order is stable per attempt, shuffled across attempts, and keeps checks inside", () => {
  const a = attemptOrder(1, "same");
  assert.deepEqual(a, attemptOrder(1, "same"));
  assert.notDeepEqual(a.work, attemptOrder(1, "other").work);
  assert.notEqual(a.work[0], "p-check");
  assert.notEqual(a.work.at(-1), "p-check");
  assert.equal(a.work.length, 31);
  assert.deepEqual(attemptOrder(2, "x").think, partsForSitting(2)[0].items.map((i) => i.id));
});

test("completion requires every item; reasoning may be left unanswered", () => {
  assert.equal(sittingComplete(1, answer(1, honest).slice(1)), false);
  assert.equal(sittingComplete(1, answer(1, honest)), true);
  assert.equal(sittingComplete(2, answer(2, (i) => (i.kind === "reasoning" ? null : honest(i)))), true);
  assert.equal(validValue(itemById.get("p-e1"), null), false);
  assert.equal(validValue(itemById.get("p-e1"), 5), false);
});

const context = { yearOfStudy: "3", goals: ["government"], weeklyHours: "lt3", device: "phone", learningLanguage: "bn", englishComfort: "some", workExperience: ["none"], helpWanted: ["exams"], connectivity: "patchy" };

test("AI profile turns lower planning, help-seeking and high exam stress into support", () => {
  const scales = scoreScales(answer(1, (i) => {
    if (i.kind !== "likert") return i.kind === "check" ? i.expect : 0;
    const supportive = ["planning", "helpSeeking", "steadiness", "persistence"].includes(i.scale) ? 0 : i.scale === "examStress" ? 4 : 3;
    return i.reverse ? 4 - supportive : supportive;
  }));
  const ai = deriveAiProfile({ scales, context });
  assert.equal(ai.tone, "reassuring");
  assert.equal(ai.structure, "checklists");
  assert.equal(ai.hints, "proactive");
  assert.equal(ai.pace, "short-chunks");
  assert.equal(ai.readingLevel, "simple");
  assert.equal(ai.language, "bn");
  assert.ok(ai.directives.some((d) => d.includes("government job")));
  assert.ok(ai.rules.some((r) => r.includes("Never mention")));
  for (const key of ai.adapt) assert.ok(adaptText[key], key);
  const guide = deriveGuideSummary({ scales, context });
  assert.ok(guide.support.some((s) => s.includes("Check in first")));
  assert.ok(guide.support.some((s) => s.includes("low-pressure")));
  assert.ok(!JSON.stringify(guide).match(/\d{2,}/), "guide summary has no raw scores");
});

test("strong reasoning with confidence earns challenge scaffolding; first look picks distinctive scales", () => {
  const scales = scoreScales(answer(1, (i) => (i.kind === "likert" ? (i.reverse ? 0 : 4) : i.kind === "check" ? i.expect : 0)));
  const reasoning = scoreReasoning(answer(2, (i) => (i.kind === "reasoning" ? i.correct : 0)));
  const ai = deriveAiProfile({ scales, context: { ...context, englishComfort: "easy", weeklyHours: "6to10" }, reasoning });
  assert.equal(ai.scaffolding, "challenge");
  assert.equal(ai.readingLevel, "standard");
  assert.equal(firstLookScales(scales).length, 4);
});

import { readFileSync } from "node:fs";
const { COURSE_WORK_TYPES, matchCourses } = await import("./course-match.ts");
const catalog = JSON.parse(readFileSync(new URL("../content-seed/courses.json", import.meta.url), "utf8"))
  .map(({ id, title, hours, disciplines }) => ({ id, title, hours, disciplines }));
const interestsFor = (scores) => {
  const ranked = ["R", "I", "A", "S", "E", "C"].sort((a, b) => scores[b] - scores[a]);
  return { scores, top: ranked.slice(0, 3), code: ranked.slice(0, 3).join(""), differentiated: true };
};
const ctx = (over = {}) => ({ yearOfStudy: "3", goals: ["unsure"], weeklyHours: "6to10", device: "both", learningLanguage: "en", englishComfort: "easy", workExperience: ["none"], helpWanted: ["concepts"], connectivity: "good", ...over });

test("every catalogue course has work types for matching", () => {
  for (const c of catalog) assert.ok(COURSE_WORK_TYPES[c.id]?.length, c.id);
});

test("course match: subject and interests lead, with plain reasons", () => {
  const commerce = matchCourses({ courses: catalog, discipline: "Commerce", context: ctx({ goals: ["business"] }), scales: {},
    interests: interestsFor({ R: 10, I: 30, A: 20, S: 30, E: 80, C: 90 }) });
  assert.equal(commerce.length, 4);
  assert.ok(["07", "30"].includes(commerce[0].courseId), commerce.map((m) => m.courseId).join());
  assert.equal(commerce[0].fit, "best");
  assert.ok(commerce[0].reasons.some((r) => r.includes("Commerce")));
  assert.ok(commerce[0].reasons.some((r) => r.includes("business")));

  const botany = matchCourses({ courses: catalog, discipline: "Botany", context: ctx(), scales: {},
    interests: interestsFor({ R: 85, I: 75, A: 20, S: 20, E: 10, C: 30 }) });
  assert.ok(["19", "20"].includes(botany[0].courseId), botany.map((m) => m.courseId).join());
  assert.ok(botany[0].reasons.some((r) => /hands-on|investigating/i.test(r)), botany[0].reasons.join(" | "));
});

test("course match: practical fit, exclusions and stable order", () => {
  const base = { courses: catalog, discipline: "Mathematics", scales: {}, interests: interestsFor({ R: 20, I: 80, A: 20, S: 20, E: 20, C: 70 }) };
  const roomy = matchCourses({ ...base, context: ctx() });
  const tight = matchCourses({ ...base, context: ctx({ weeklyHours: "lt3", device: "phone" }) });
  assert.ok(roomy.some((m) => m.courseId === "10"), "Python course fits a maths student with time and a computer");
  assert.ok(tight.findIndex((m) => m.courseId === "10") === -1 || tight.findIndex((m) => m.courseId === "10") > roomy.findIndex((m) => m.courseId === "10"));
  const without = matchCourses({ ...base, context: ctx(), exclude: [roomy[0].courseId] });
  assert.ok(!without.some((m) => m.courseId === roomy[0].courseId));
  assert.deepEqual(matchCourses({ ...base, context: ctx() }), roomy);
  // Before part 2 there are no interests; it still suggests something sensible from the subject.
  const early = matchCourses({ courses: catalog, discipline: "History", context: null, scales: {}, interests: null });
  assert.ok(catalog.find((c) => c.id === early[0].courseId).disciplines.includes("History"));
});
