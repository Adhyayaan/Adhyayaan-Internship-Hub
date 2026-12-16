import test from "node:test";
import assert from "node:assert/strict";
import { addDays, digestItems, digestWeek, reminderDrafts } from "./jobhunt-reminder-rules.ts";

const row = (over) => ({ userId: "u1", postId: "p1", title: "Clerk", lifecycle: "open", openDate: null, closeDate: null, ...over });
const today = "2026-12-14";

test("closing reminders cover today to 3 days out, with a stable dedupe key per post and date", () => {
  const drafts = reminderDrafts([
    row({ postId: "today", closeDate: today }),
    row({ postId: "in3", closeDate: addDays(today, 3) }),
    row({ postId: "in4", closeDate: addDays(today, 4) }),
    row({ postId: "past", closeDate: addDays(today, -1) }),
  ], today);
  assert.deepEqual(drafts.map((d) => d.dedupeKey), [`jobhunt-close:u1:today:${today}`, "jobhunt-close:u1:in3:2026-12-17"]);
  assert.equal(drafts[0].title, "Applications close today");
  assert.equal(drafts[1].title, "An application deadline is close");
});

test("opening reminders fire only on the opening day", () => {
  const drafts = reminderDrafts([row({ postId: "a", openDate: today }), row({ postId: "b", openDate: addDays(today, 1) })], today);
  assert.deepEqual(drafts.map((d) => [d.type, d.dedupeKey]), [["jobhunt_opening", `jobhunt-open:u1:a:${today}`]]);
});

test("no reminder once applied, or for cancelled, archived or completed notices", () => {
  const drafts = reminderDrafts([
    row({ postId: "applied", closeDate: today }),
    row({ postId: "applied", closeDate: today, status: "applied" }),
    row({ postId: "cancelled", closeDate: today, lifecycle: "cancelled" }),
    row({ postId: "archived", openDate: today, lifecycle: "archived" }),
    row({ postId: "completed", closeDate: today, lifecycle: "completed" }),
    row({ postId: "interested", closeDate: today, status: "interested" }),
  ], today);
  assert.deepEqual(drafts.map((d) => d.dedupeKey), [`jobhunt-close:u1:interested:${today}`]);
});

test("a notice both saved and tracked gives one reminder", () => {
  assert.equal(reminderDrafts([row({ closeDate: today }), row({ closeDate: today, status: "interested" })], today).length, 1);
});

test("the digest groups each learner's next 7 days, soonest first, closing before opening", () => {
  const byUser = digestItems([
    row({ postId: "late", closeDate: addDays(today, 6) }),
    row({ postId: "soon", openDate: addDays(today, 1), closeDate: addDays(today, 20) }),
    row({ postId: "both", openDate: today, closeDate: addDays(today, 2) }),
    row({ postId: "out", closeDate: addDays(today, 7) }),
    row({ postId: "gone", closeDate: today, lifecycle: "cancelled" }),
    row({ userId: "u2", postId: "x", closeDate: today, status: "applied" }),
  ], today);
  assert.deepEqual([...byUser.keys()], ["u1"]);
  assert.deepEqual(byUser.get("u1").map((i) => [i.postId, i.kind, i.day]), [
    ["soon", "opens", "2026-12-15"],
    ["both", "closes", "2026-12-16"],
    ["late", "closes", "2026-12-20"],
  ]);
});

test("the digest week starts Monday 08:00 India time and names that Monday all week", () => {
  assert.equal(digestWeek(new Date("2026-12-14T02:29:00Z")), null); // Mon 07:59 IST
  assert.equal(digestWeek(new Date("2026-12-14T02:30:00Z")), "2026-12-14"); // Mon 08:00 IST
  assert.equal(digestWeek(new Date("2026-12-20T18:29:00Z")), "2026-12-14"); // Sun 23:59 IST
  assert.equal(digestWeek(new Date("2026-12-20T18:30:00Z")), null); // next Mon 00:00 IST
  assert.equal(digestWeek(new Date("2026-12-21T03:00:00Z")), "2026-12-21");
});

test("the Resend idempotency key is stable per learner and week, and within Resend's 256-character limit", async () => {
  const { digestIdempotencyKey, DIGEST_LEASE_MS } = await import("./jobhunt-reminder-rules.ts");
  const key = digestIdempotencyKey("65b37c4c-c9f5-45a5-9148-3f10a63ac3c2", "2026-12-14");
  assert.equal(key, digestIdempotencyKey("65b37c4c-c9f5-45a5-9148-3f10a63ac3c2", "2026-12-14"));
  assert.notEqual(key, digestIdempotencyKey("65b37c4c-c9f5-45a5-9148-3f10a63ac3c2", "2026-12-21"));
  assert.ok(key.length <= 256);
  assert.ok(DIGEST_LEASE_MS > 15_000 && DIGEST_LEASE_MS < 24 * 60 * 60_000); // longer than a send, shorter than Resend's key memory
});
