import assert from "node:assert/strict";
import test from "node:test";
import { deriveSignals, signalsForPurpose } from "./profile-signals.ts";

const now = new Date("2026-12-20T12:00:00Z");
const at = (iso, type = "study.progress_saved", payload = {}) => ({ type, occurredAt: new Date(iso), payload });

test("no activity gives empty signals, never guesses", () => {
  assert.deepEqual(deriveSignals([], now), {
    activeDays30: 0, lastActiveAt: null, preferredHours: [], weeklyLogHours: null, conceptAccuracy: [], reelsFinished30: 0,
  });
});

test("active days count India dates, so late-evening UTC events land on the next day", () => {
  const signals = deriveSignals([
    at("2026-12-19T17:00:00Z"), // 22:30 IST, 19 December
    at("2026-12-19T19:00:00Z"), // 00:30 IST, 20 December
    at("2026-12-19T20:00:00Z"), // 01:30 IST, 20 December
    at("2026-10-01T10:00:00Z"), // older than 30 days
  ], now);
  assert.equal(signals.activeDays30, 2);
  assert.equal(signals.lastActiveAt, "2026-12-19T20:00:00.000Z");
});

test("preferred hours need five events and rank by count", () => {
  const four = [1, 2, 3, 4].map((day) => at(`2026-12-1${day}T04:00:00Z`));
  assert.deepEqual(deriveSignals(four, now).preferredHours, []);
  const signals = deriveSignals([...four, at("2026-12-15T14:00:00Z"), at("2026-12-16T14:00:00Z")], now);
  assert.deepEqual(signals.preferredHours, [9, 19]); // 04:00Z is 09:30 IST, 14:00Z is 19:30 IST
});

test("weekly log hours average four weeks of logged hours", () => {
  const signals = deriveSignals([
    at("2026-12-18T10:00:00Z", "worklog.created", { hours: 3 }),
    at("2026-12-10T10:00:00Z", "worklog.created", { hours: 2.5 }),
    at("2026-11-01T10:00:00Z", "worklog.created", { hours: 40 }), // outside the window
  ], now);
  assert.equal(signals.weeklyLogHours, 1.4);
});

test("concept accuracy tallies practice answers and ignores malformed items", () => {
  const signals = deriveSignals([
    at("2026-12-18T10:00:00Z", "practice.submitted", { concepts: [{ concept: "Loops", correct: true }, { concept: "Loops", correct: false }, { concept: "Arrays", correct: true }, { concept: 7, correct: true }, null] }),
  ], now);
  assert.deepEqual(signals.conceptAccuracy, [{ concept: "Loops", correct: 1, total: 2 }, { concept: "Arrays", correct: 1, total: 1 }]);
});

test("a purpose sees only its own fields", () => {
  const signals = deriveSignals([at("2026-12-18T10:00:00Z", "reel.finished")], now);
  assert.deepEqual(Object.keys(signalsForPurpose(signals, "reels_feed")).sort(), ["preferredHours", "reelsFinished30"]);
  assert.deepEqual(Object.keys(signalsForPurpose(signals, "practice_level")), ["conceptAccuracy"]);
});
