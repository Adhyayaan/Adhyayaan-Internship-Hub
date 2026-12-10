import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cognitiveMix, createRepeatGuard, missingLevels, moduleUsage, planBatches, questionSimilarity, QUESTION_ANGLES, QUESTIONS_PER_BATCH, shuffle,
} from "./practice-variety.ts";

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const modules = Array.from({ length: 16 }, (_, i) => `Module ${i + 1} topic${i + 1}`);

test("a reworded repeat is caught, a different question is not", () => {
  const seen = "You are editing a 25-page Bengali booklet. The author uses three spellings for one loanword. What should you do?";
  const guard = createRepeatGuard([seen]);
  assert.equal(guard.repeats("You are editing a 25 page Bengali booklet; the author uses three spellings for one loanword. What should you do?"), true);
  assert.equal(guard.repeats("A survey team records household water sources. Which sampling method gives every household an equal chance?"), false);
});

test("the guard remembers questions added during the set", () => {
  const guard = createRepeatGuard();
  const q = "Which consent step must happen before a community interview starts?";
  assert.equal(guard.repeats(q), false);
  guard.add(q);
  assert.equal(guard.repeats(q), true);
});

test("similarity works for Bengali text", () => {
  const a = "একটি গ্রামে জলের উৎস নিয়ে সমীক্ষা করার আগে কী করতে হবে?";
  assert.equal(questionSimilarity(a, a), 1);
  assert.ok(questionSimilarity(a, "সম্পাদনার সময় বানানের সামঞ্জস্য কীভাবে রাখবেন?") < 0.5);
});

test("batches add up to the requested count and stay within the batch size", () => {
  for (const count of [2, 5, 10, 11, 23, 50]) {
    const plan = planBatches(count, modules, {}, seeded(count));
    assert.equal(plan.reduce((s, b) => s + b.count, 0), count);
    assert.ok(plan.every((b) => b.count <= QUESTIONS_PER_BATCH && b.count > 0));
    assert.ok(plan.every((b) => b.modules.length === b.count && b.angles.length === b.count && b.formats.length === b.count));
  }
});

test("a set uses a different module for each question until every module is used", () => {
  const five = planBatches(5, modules, {}, seeded(7)).flatMap((b) => b.modules);
  assert.equal(new Set(five).size, 5);
  const fifty = planBatches(50, modules, {}, seeded(7)).flatMap((b) => b.modules);
  assert.equal(new Set(fifty).size, modules.length);
});

test("least-practised modules are chosen first", () => {
  const use = Object.fromEntries(modules.map((m, i) => [m, i < 14 ? 5 : 0]));
  const [batch] = planBatches(4, modules, use, seeded(3));
  assert.deepEqual(batch.modules.slice(0, 2).sort(), [modules[14], modules[15]].sort());
});

test("repeated sets rotate modules and question styles", () => {
  const a = planBatches(5, modules, {}, seeded(11))[0];
  const b = planBatches(5, modules, {}, seeded(99))[0];
  assert.notDeepEqual(a.modules, b.modules);
  assert.notDeepEqual(a.angles, b.angles);
});

test("module usage counts recorded modules, and matches older questions by their concept", () => {
  const titles = ["Research ethics and consent", "Sampling methods"];
  const use = moduleUsage(titles, [
    { module: "Sampling methods", concept: "Anything" },
    { concept: "Informed consent before interviews" },
    { concept: "Consent forms" },
    { concept: "Random sampling" },
  ]);
  assert.equal(use["Research ethics and consent"], 2);
  assert.equal(use["Sampling methods"], 2);
});

test("three sets of five use fifteen different modules before any repeats", () => {
  const use = {};
  const seen = new Set();
  for (let set = 0; set < 3; set++) {
    const picked = planBatches(5, modules, use, seeded(set + 20)).flatMap((b) => b.modules);
    for (const m of picked) { use[m] = (use[m] ?? 0) + 1; seen.add(m); }
  }
  assert.equal(seen.size, 15);
});

test("shuffle keeps every item", () => {
  assert.deepEqual([...shuffle(QUESTION_ANGLES, seeded(5))].sort(), [...QUESTION_ANGLES].sort());
});

test("every batch of three or more covers all three cognitive levels, weighted by practice level", () => {
  for (const difficulty of [1, 2, 3]) for (const count of [3, 5, 10]) {
    const mix = cognitiveMix(count, difficulty);
    assert.equal(mix.length, count);
    assert.equal(new Set(mix).size, 3);
  }
  const advanced = cognitiveMix(10, 3);
  assert.ok(advanced.filter((l) => l === "analyze").length > advanced.filter((l) => l === "understand").length);
  const foundation = cognitiveMix(10, 1);
  assert.ok(foundation.filter((l) => l === "understand").length > foundation.filter((l) => l === "analyze").length);
  assert.deepEqual(cognitiveMix(2, 1), ["understand", "apply"]);
  assert.deepEqual(cognitiveMix(2, 3), ["apply", "analyze"]);
});

test("the next set avoids the modules of the most recent set, even little-practised ones", () => {
  const history = [
    ...modules.slice(0, 5).map((module) => ({ module, concept: "x", set: 0 })),
    ...modules.slice(5).flatMap((module) => [1, 2, 3].map((set) => ({ module, concept: "x", set }))),
  ];
  const next = planBatches(5, modules, moduleUsage(modules, history), seeded(4)).flatMap((b) => b.modules);
  assert.ok(next.every((m) => !modules.slice(0, 5).includes(m)));
});

test("an older question without a module counts once, against its closest module", () => {
  const titles = ["Headlines, captions and style-sheet building", "Final layout, style sheet and accuracy self-audit"];
  const use = moduleUsage(titles, [{ concept: "Style-sheet building for consistent word choice" }]);
  assert.equal(use[titles[0]] + use[titles[1]], 1);
  assert.equal(use[titles[0]], 1);
});

test("a set of five uses five different question formats", () => {
  const [batch] = planBatches(5, modules, {}, seeded(8));
  assert.equal(new Set(batch.formats).size, 5);
});

test("modules from two sets ago also wait, behind the most recent set's", () => {
  const twelve = modules.slice(0, 12);
  const history = [
    ...twelve.slice(0, 5).map((module) => ({ module, concept: "x", set: 0 })),
    ...twelve.slice(5, 10).map((module) => ({ module, concept: "x", set: 1 })),
  ];
  const next = planBatches(5, twelve, moduleUsage(twelve, history), seeded(2)).flatMap((b) => b.modules);
  assert.deepEqual(next.slice(0, 2).sort(), twelve.slice(10).sort());
  assert.ok(next.every((m) => !twelve.slice(0, 5).includes(m)));
});

test("reworded repeats seen in real sets are caught", () => {
  const a = "Reena is building a workflow-improvement memo after her team finished a Bengali booklet project. She wants to suggest a better order of steps for the next project. Which sequence is the correct editorial order?";
  const b = "Nikhil is an editorial intern writing a workflow-improvement memo after finishing a 19-page Bengali booklet on urban health. He wants to recommend the correct order of steps for the next project. Which order is correct?";
  assert.equal(createRepeatGuard([a]).repeats(b), true);
});

test("replacement questions keep the set's cognitive mix", () => {
  const target = ["understand", "apply", "analyze", "analyze", "apply"];
  assert.deepEqual(missingLevels(target, ["apply", "analyze", "analyze", "apply"], 1), ["understand"]);
  assert.deepEqual(missingLevels(target, ["analyze", "analyze", "analyze", "apply"], 1), ["understand"]);
  assert.deepEqual(missingLevels(target, ["analyze", "analyze", "analyze", "analyze"], 1), ["understand"]);
  assert.equal(missingLevels(target, [], 5).length, 5);
});
