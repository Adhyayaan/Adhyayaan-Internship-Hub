import test from "node:test";
import assert from "node:assert/strict";
import { analyticsSince, cleanWatchSeconds, completionRate, ctaLabelFor, languageSummary, MAX_WATCH_SECONDS } from "./reel-learning.ts";

test("the next-step label falls back to a default for each link type", () => {
  assert.equal(ctaLabelFor("lesson", null), "Read the lesson");
  assert.equal(ctaLabelFor("practice", "   "), "Practise this");
  assert.equal(ctaLabelFor("practice", "  Try   5 questions "), "Try 5 questions");
  assert.equal(ctaLabelFor("lesson", "x".repeat(60)).length, 40);
});

test("the analytics window starts 7 or 30 days back, or never", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(analyticsSince("all", now), null);
  assert.equal(analyticsSince("7d", now).toISOString(), "2026-12-09T12:00:00.000Z");
  assert.equal(analyticsSince("30d", now).toISOString(), "2026-11-16T12:00:00.000Z");
});

test("completion rate is null without views and never above 1", () => {
  assert.equal(completionRate(0, 0), null);
  assert.equal(completionRate(4, 1), 0.25);
  assert.equal(completionRate(2, 5), 1);
});

test("watch seconds are whole, non-negative and capped", () => {
  assert.equal(cleanWatchSeconds(12.6), 13);
  assert.equal(cleanWatchSeconds(-5), 0);
  assert.equal(cleanWatchSeconds("10"), 0);
  assert.equal(cleanWatchSeconds(Number.NaN), 0);
  assert.equal(cleanWatchSeconds(99999), MAX_WATCH_SECONDS);
});

test("language totals average only reels that had views", () => {
  const rows = [
    { language: "en", views: 4, completions: 2, shares: 1, ready: true },
    { language: "en", views: 0, completions: 0, shares: 0, ready: true },
    { language: "en", views: 2, completions: 2, shares: 3, ready: false },
    { language: "bn", views: 0, completions: 0, shares: 0, ready: true },
  ];
  const [en, bn, hi] = languageSummary(rows, ["en", "bn", "hi"]);
  assert.deepEqual(en, { language: "en", totalReels: 2, views: 6, completions: 4, avgCompletionRate: 0.75, shares: 4 });
  assert.equal(bn.avgCompletionRate, null);
  assert.equal(bn.totalReels, 1);
  assert.deepEqual(hi, { language: "hi", totalReels: 0, views: 0, completions: 0, avgCompletionRate: null, shares: 0 });
});
