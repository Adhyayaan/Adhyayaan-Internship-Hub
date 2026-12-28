import { test } from "node:test";
import assert from "node:assert/strict";
import { NUDGES, nudgeDay, nudgeFor } from "./engagement-nudge-rules.ts";

test("nudges go out from 17:00 to 21:00 India time, dated by the India day", () => {
  assert.equal(nudgeDay(new Date("2026-12-28T11:29:00Z")), null); // 16:59 IST
  assert.equal(nudgeDay(new Date("2026-12-28T11:30:00Z")), "2026-12-28"); // 17:00 IST
  assert.equal(nudgeDay(new Date("2026-12-28T15:29:00Z")), "2026-12-28"); // 20:59 IST
  assert.equal(nudgeDay(new Date("2026-12-28T15:30:00Z")), null); // 21:00 IST
});

test("one message a day for everyone, in the student's first name, rotating through the list", () => {
  const a = nudgeFor("2026-12-28", "Riya Das");
  assert.equal(nudgeFor("2026-12-28", "Arjun Sen").href, a.href);
  const days = Array.from({ length: NUDGES.length }, (_, i) => nudgeFor(new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10), "Riya").title);
  assert.equal(new Set(days).size, NUDGES.length);
  for (const day of days) assert.ok(!day.includes("{name}"));
  assert.equal(nudgeFor("2026-12-28", "  ").title.includes("{name}"), false);
  assert.ok(days.some((title) => title.includes("Riya")));
  for (const n of NUDGES) assert.ok(n.title.length <= 120 && n.body.length <= 1000 && n.href.startsWith("/"));
});
