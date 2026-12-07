import test from "node:test";
import assert from "node:assert/strict";
import { matchScore } from "./jobhunt-match.ts";

const engineer = { qualifications: [
  { level: "class12", title: "Higher Secondary (Science)", status: "completed" },
  { level: "engineering", title: "B.Tech in Computer Science", specialisation: "Computer Science", status: "completed" },
], experienceAreas: [] };
const prefs = { governmentLevels: [], sectors: [], preferredStates: [], jobTypes: [], careerDomains: [] };
const unread = { status: "manual_verification_required", reasons: [{ label: "Eligibility rules", result: "manual_review" }] };
const input = (over = {}) => ({
  job: { title: "Assistant Programmer", text: "", sector: "Engineering and technical", governmentLevel: "State", state: "West Bengal", locations: [], employmentType: "Permanent", lifecycle: "open", closeDate: "2026-12-30" },
  eligibility: { status: "eligible", reasons: [{ label: "Qualification", result: "met" }, { label: "Age", result: "met" }] },
  candidate: engineer,
  preferences: { ...prefs, governmentLevels: ["State"], sectors: ["Engineering and technical"], preferredStates: ["West Bengal"], jobTypes: ["Permanent"] },
  home: { residenceState: "West Bengal", domicileState: "West Bengal" },
  today: "2026-12-07",
  ...over,
});
const job = (title, over = {}) => ({ ...input().job, title, ...over });

test("an eligible, open notice in the learner's field and preferences scores near 100", () => {
  const match = matchScore(input());
  assert.ok(match.score >= 95, String(match.score));
  assert.equal(match.label, "Excellent match");
  assert.ok(match.highlights.some((h) => /computers and IT/.test(h)));
});

test("a notice the learner cannot apply to stays low however well it fits", () => {
  const match = matchScore(input({ eligibility: { status: "not_eligible", reasons: [{ label: "Category", result: "not_met" }] } }));
  assert.ok(match.score <= 15);
  assert.equal(match.label, "Not eligible");
  assert.match(match.highlights[0], /category/);
});

test("unread notices get different scores from their titles, not one fixed number", () => {
  const scores = Object.fromEntries(["Assistant Programmer", "Junior Engineer (Civil)", "Staff Nurse", "Constable", "Admit card for written examination", "Result of interview"]
    .map((title) => [title, matchScore(input({ job: job(title), eligibility: unread }))]));
  const s = (t) => scores[t].score;
  assert.ok(s("Assistant Programmer") > s("Junior Engineer (Civil)"), JSON.stringify(scores));
  assert.ok(s("Junior Engineer (Civil)") > s("Staff Nurse"));
  assert.ok(s("Staff Nurse") > s("Admit card for written examination"));
  assert.ok(s("Admit card for written examination") < 30 && s("Result of interview") < 30);
  assert.equal(new Set(Object.values(scores).map((m) => m.score)).size >= 4, true);
  assert.equal(scores["Staff Nurse"].checked, false);
  assert.match(scores["Staff Nurse"].highlights[0], /Estimated/);
});

test("read notices are scored rule by rule, so partial matches fall in between", () => {
  const all = matchScore(input()).score;
  const oneUnknown = matchScore(input({ eligibility: { status: "additional_information_required", reasons: [{ label: "Qualification", result: "met" }, { label: "Age", result: "unknown" }] } })).score;
  const twoUnknown = matchScore(input({ eligibility: { status: "additional_information_required", reasons: [{ label: "Qualification", result: "unknown" }, { label: "Age", result: "unknown" }] } })).score;
  assert.ok(all > oneUnknown && oneUnknown > twoUnknown, `${all} ${oneUnknown} ${twoUnknown}`);
});

test("fewer days left and closed notices score lower", () => {
  const plenty = matchScore(input()).score;
  const lastDays = matchScore(input({ job: job("Assistant Programmer", { closeDate: "2026-12-08" }) })).score;
  const closed = matchScore(input({ job: job("Assistant Programmer", { lifecycle: "closed" }) }));
  assert.ok(plenty > lastDays && lastDays > closed.score);
  assert.ok(closed.highlights.includes("Applications closed"));
});

test("an empty profile still gets graded scores, not zero", () => {
  const match = matchScore(input({ candidate: { qualifications: [], experienceAreas: [] }, preferences: prefs, home: { residenceState: null, domicileState: null }, eligibility: unread }));
  assert.ok(match.score > 20 && match.score < 60, String(match.score));
});

test("field words do not mistake Computer Science or a college name for the natural sciences", () => {
  const librarian = matchScore(input({ job: job("College Librarian in Government Arts and Science Colleges"), eligibility: unread }));
  const programmer = matchScore(input({ job: job("Assistant Programmer"), eligibility: unread }));
  assert.ok(librarian.score < programmer.score - 20, `${librarian.score} vs ${programmer.score}`);
  assert.ok(!librarian.highlights.some((h) => /Fits your field/.test(h)));
  assert.match(matchScore(input({ job: job("Notification regarding Documents Verification, Assistant Accountant"), eligibility: unread })).highlights.join(" "), /not a vacancy/);
});

test("a post that uses the learner's degree ranks above one far below it", () => {
  const programmer = matchScore(input({ job: job("Assistant Programmer"), eligibility: unread })).score;
  const constable = matchScore(input({ job: job("Constable (General Duty)"), eligibility: unread })).score;
  const clerk = matchScore(input({ job: job("Lower Division Clerk"), eligibility: unread })).score;
  assert.ok(programmer > constable && programmer > clerk, `${programmer} ${constable} ${clerk}`);
});
