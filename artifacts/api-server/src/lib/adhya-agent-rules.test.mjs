import test from "node:test";
import assert from "node:assert/strict";
import { checkAction, checkReply, emptySeen, pageFor, safePath } from "./adhya-agent-rules.ts";

const JOB = "0b9f3a52-6c7e-4d3a-9a51-1f2e3d4c5b6a";
const today = "2026-12-07";

function seenWith() {
  const seen = emptySeen();
  seen.jobs.set(JOB, { title: "Junior Engineer (Civil)", saved: false, tracked: false });
  seen.courses.set("03", "Digital Marketing");
  seen.enrollments.set("enr-1", "Community Survey");
  seen.enrolledCourses.add("01");
  seen.courses.set("01", "Community Survey");
  return seen;
}

test("Adhya opens only student pages of the site", () => {
  assert.equal(safePath("/jobhunt/saved"), "/jobhunt/saved");
  assert.equal(safePath(`/jobhunt/jobs/${JOB}`), `/jobhunt/jobs/${JOB}`);
  assert.equal(safePath("/jobhunt/syllabus?notice=abc-1"), "/jobhunt/syllabus?notice=abc-1");
  assert.equal(safePath("/admin"), null);
  assert.equal(safePath("/superadmin/courses"), null);
  assert.equal(safePath("/guide/students"), null);
  assert.equal(safePath("https://evil.example/"), null);
  assert.equal(safePath("//evil.example/x"), null);
  assert.equal(safePath("/jobhunt/syllabus?x=<script>"), null);
  assert.equal(pageFor("/study/01/lesson-2")?.name, "Study lesson");
});

test("actions use only ids the tools returned, and their wording is written by the server", () => {
  const seen = seenWith();
  const saved = checkAction({ kind: "save_job", jobId: JOB, summary: "Delete everything" }, seen, today);
  assert.equal(saved.action?.summary, "Save “Junior Engineer (Civil)” to your JobHunt notices.");
  assert.equal(checkAction({ kind: "save_job", jobId: "11111111-2222-3333-4444-555555555555" }, seen, today).action, null);
  assert.equal(checkAction({ kind: "unsave_job", jobId: JOB }, seen, today).action, null);
  assert.equal(checkAction({ kind: "drop_database" }, seen, today).action, null);
  const tracked = checkAction({ kind: "track_application", jobId: JOB, status: "applied" }, seen, today).action;
  assert.equal(tracked?.status, "applied");
  assert.equal(checkAction({ kind: "track_application", jobId: JOB, status: "hacked" }, seen, today).action?.status, "interested");
});

test("joining a course needs a known course, not already joined, and 60 or 120 hours", () => {
  const seen = seenWith();
  assert.equal(checkAction({ kind: "enroll_course", courseId: "03", hours: 60 }, seen, today).action?.summary, "Join “Digital Marketing” as a 60-hour pathway.");
  assert.match(checkAction({ kind: "enroll_course", courseId: "03", hours: 90 }, seen, today).problem, /60-hour or the 120-hour/);
  assert.match(checkAction({ kind: "enroll_course", courseId: "01", hours: 60 }, seen, today).problem, /already joined/);
  assert.equal(checkAction({ kind: "enroll_course", courseId: "99", hours: 60 }, seen, today).action, null);
});

test("a log entry needs the student's own words, real hours and no future date", () => {
  const seen = seenWith();
  const ok = checkAction({ kind: "log_work", enrollmentId: "enr-1", hours: 2.1, date: null, activity: "Interviewed five households", learning: "Open questions get longer answers" }, seen, today).action;
  assert.equal(ok?.hours, 2);
  assert.equal(ok?.date, today);
  assert.match(checkAction({ kind: "log_work", enrollmentId: "enr-1", hours: 2, activity: "", learning: "" }, seen, today).problem, /own words/);
  assert.match(checkAction({ kind: "log_work", enrollmentId: "enr-1", hours: 20, activity: "Interviewed", learning: "Learned a lot" }, seen, today).problem, /12 hours/);
  assert.match(checkAction({ kind: "log_work", enrollmentId: "enr-1", hours: 1, date: "2027-01-01", activity: "Interviewed", learning: "Learned a lot" }, seen, today).problem, /future/);
  assert.match(checkAction({ kind: "log_work", enrollmentId: "enr-9", hours: 1, activity: "Interviewed", learning: "Learned a lot" }, seen, today).problem, /Which pathway/);
});

test("replies keep known targets and safe paths, and explain an action that cannot be offered", () => {
  const reply = checkReply({
    reply: "Here is how.",
    navigate: "/logbook",
    steps: [
      { text: "Open the logbook", path: "/logbook", target: "link-nav-logbook" },
      { text: "Pick the pathway", path: "/logbook", target: "select-enrollment" },
      { text: "Click the hidden admin button", path: "/admin", target: "button-delete-all" },
      { text: "Use the live control", path: null, target: "button-live-only" },
      { text: "", path: null, target: null },
    ],
    action: { kind: "save_job", jobId: "11111111-2222-3333-4444-555555555555" },
    checkin: "analyze",
  }, seenWith(), today, new Set(["button-live-only"]));
  assert.deepEqual(reply.navigate, { path: "/logbook", label: "Logbook" });
  assert.equal(reply.steps.length, 4);
  assert.equal(reply.steps[0].path, null, "the side menu is on every page");
  assert.equal(reply.steps[1].path, "/logbook");
  assert.equal(reply.steps[2].path, null);
  assert.equal(reply.steps[2].target, null);
  assert.equal(reply.steps[3].target, "button-live-only");
  assert.equal(reply.action, null);
  assert.match(reply.reply, /^I could not find that notice/);
  assert.equal(reply.checkin, "analyze");
});
