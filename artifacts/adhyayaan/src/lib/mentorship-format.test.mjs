import test from "node:test";
import assert from "node:assert/strict";
import { calendarUrl, isMeetUrl, meetingState, present, responsesByQuestion, UNREADABLE, upsertMentorshipMessage } from "./mentorship-format.ts";

const msg = (over = {}) => ({
  id: "m1", senderId: "s1", senderName: "Asha", kind: "text", body: "", ciphertext: "v1.k.iv.data", deletedAt: null, createdAt: "2026-12-01T10:00:00.000Z",
  meetingUrl: null, meetingStartsAt: null, meetingAgenda: "", question: null, replyToMessageId: null, reactions: [], readByCount: 0, editedAt: null,
  attachments: [{ id: "a1", fileName: "encrypted", contentType: "application/octet-stream", size: 99, isImage: false, encrypted: true }], ...over,
});

test("only plain Google Meet links pass", () => {
  assert.ok(isMeetUrl("https://meet.google.com/abc-defg-hij"));
  assert.ok(isMeetUrl("https://meet.google.com/abc-defg-hij?authuser=0"));
  for (const bad of ["http://meet.google.com/abc", "https://meet.google.com.evil.in/abc", "https://evil.in/meet.google.com/abc",
    "https://user@meet.google.com/abc", "https://meet.google.com/abc/def", "https://meet.google.com:8443/abc", "javascript:alert(1)", "https://meet.google.com/"]) {
    assert.equal(isMeetUrl(bad), false, bad);
  }
});

test("a decrypted message shows its payload; files keep only those the payload names", () => {
  const shown = present(msg(), { ciphertext: "v1.k.iv.data", payload: { v: 1, body: "hello", attachments: [{ id: "a1", name: "log.pdf", type: "application/pdf", size: 5 }] } });
  assert.equal(shown.body, "hello");
  assert.deepEqual(shown.attachments.map((a) => [a.fileName, a.contentType, a.isImage]), [["log.pdf", "application/pdf", false]]);
  assert.equal(present(msg(), { ciphertext: "v1.k.iv.data", payload: { v: 1, body: "x" } }).attachments.length, 0);
  assert.equal(present(msg(), { ciphertext: "v1.k.iv.data", payload: null }).body, UNREADABLE);
  assert.equal(present(msg(), { ciphertext: "older", payload: { v: 1, body: "stale" } }).body, "", "a stale decryption is not shown");
});

test("meeting state follows the clock", () => {
  const start = Date.parse("2026-12-01T10:00:00Z");
  assert.equal(meetingState(null), "unscheduled");
  assert.equal(meetingState("2026-12-01T10:00:00Z", start - 31 * 60_000), "upcoming");
  assert.equal(meetingState("2026-12-01T10:00:00Z", start - 5 * 60_000), "soon");
  assert.equal(meetingState("2026-12-01T10:00:00Z", start + 5 * 60_000), "live");
  assert.equal(meetingState("2026-12-01T10:00:00Z", start + 61 * 60_000), "ended");
});

test("calendar link only for a valid Meet link with a time", () => {
  const url = calendarUrl(msg({ meetingUrl: "https://meet.google.com/abc-defg-hij", meetingStartsAt: "2026-12-01T10:00:00Z", meetingAgenda: "Week 3 & plan" }), "Session · A");
  assert.match(url, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&/);
  assert.match(url, /dates=20261201T100000Z%2F20261201T110000Z/);
  assert.match(url, /Week%203%20%26%20plan/);
  assert.equal(calendarUrl(msg({ meetingUrl: "https://evil.in/x", meetingStartsAt: "2026-12-01T10:00:00Z" }), "t"), null);
});

test("responses group under their question; upsert keeps time order", () => {
  const q = msg({ id: "q", kind: "question" });
  const r2 = msg({ id: "r2", kind: "question_response", replyToMessageId: "q", createdAt: "2026-12-01T12:00:00Z" });
  const r1 = msg({ id: "r1", kind: "question_response", replyToMessageId: "q", createdAt: "2026-12-01T11:00:00Z" });
  assert.deepEqual(responsesByQuestion([q, r2, r1]).get("q").map((m) => m.id), ["r1", "r2"]);
  const list = upsertMentorshipMessage([r1, r2], msg({ id: "r0", createdAt: "2026-12-01T10:30:00Z" }));
  assert.deepEqual(list.map((m) => m.id), ["r0", "r1", "r2"]);
  assert.equal(upsertMentorshipMessage(list, { ...r1, body: "edited" }).filter((m) => m.id === "r1")[0].body, "edited");
});

test("earlier pages stay loaded across refreshes of the newest page, and never leave a gap", async () => {
  const { mergeNewestPage, prependEarlierPage } = await import("./mentorship-format.ts");
  const m = (n) => msg({ id: `m${String(n).padStart(3, "0")}`, createdAt: `2026-12-28T10:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}.000Z` });
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => m(a + i));
  const ids = (page) => page.messages.map((x) => x.id);

  const newest = { thread: {}, messages: range(51, 100), hasEarlier: true };
  const loaded = prependEarlierPage(newest, { messages: range(1, 50), hasEarlier: false });
  assert.equal(loaded.messages.length, 100);
  assert.equal(loaded.hasEarlier, false);
  assert.deepEqual(ids(prependEarlierPage(loaded, { messages: range(1, 50), hasEarlier: false })), ids(loaded), "a repeated page adds nothing");

  // Two new messages: the refreshed newest page overlaps, so the earlier 50 stay.
  const refreshed = mergeNewestPage(loaded, { thread: {}, messages: range(53, 102), hasEarlier: true });
  assert.deepEqual(ids(refreshed), ids({ messages: range(1, 102) }));
  assert.equal(refreshed.hasEarlier, false);

  // Sixty new messages: no overlap, so only the new page (with a way to load earlier) rather than a gap.
  const jumped = mergeNewestPage(loaded, { thread: {}, messages: range(111, 160), hasEarlier: true });
  assert.deepEqual(ids(jumped), ids({ messages: range(111, 160) }));
  assert.equal(jumped.hasEarlier, true);

  // A short conversation (whole history in one page) and a first load are taken as they come.
  assert.deepEqual(ids(mergeNewestPage(loaded, { thread: {}, messages: range(1, 30), hasEarlier: false })), ids({ messages: range(1, 30) }));
  assert.deepEqual(ids(mergeNewestPage(undefined, newest)), ids(newest));
});
