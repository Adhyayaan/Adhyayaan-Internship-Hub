import test from "node:test";
import assert from "node:assert/strict";
import { checkedDate, checkExtraction, checkRules, lifecycleFromDates } from "./jobhunt-notice-facts.ts";
import { pageTextAndPdfs } from "./jobhunt-source-parser.ts";

const post = (over = {}) => ({
  title: "Assistant Engineer", postCode: null, vacancies: 12, payRange: null, employmentType: "Permanent", locations: [],
  requiredQualificationLevels: ["engineering"], requiredSubjects: [], qualificationSummary: "B.E. in Civil Engineering",
  minimumPercentage: null, allowsPursuing: false, minimumAge: 21, maximumAge: 37, ageCutoffDate: "2026-01-01",
  selectionStages: ["Written examination"], description: "", ...over,
});
const reply = (over = {}) => ({
  kind: "recruitment", title: "Assistant Engineer recruitment 2026", officialNumber: "Advt. No. 7/2026", department: null,
  sector: "Engineering and technical", publishedAt: "2026-03-01", openDate: "2026-03-10", closeDate: "2026-04-09",
  applicationFee: 200, applicationUrl: "https://psc.wb.gov.in/apply", posts: [post()], evidence: [{ field: "closeDate", quote: "Last date 09.04.2026" }],
  confidence: "high", note: "", ...over,
});

test("accepts only real calendar dates in a sensible range", () => {
  assert.equal(checkedDate("2026-02-28"), "2026-02-28");
  assert.equal(checkedDate("2026-02-30"), null);
  assert.equal(checkedDate("09/04/2026"), null);
  assert.equal(checkedDate("1990-01-01"), null);
});

test("keeps a clean recruitment reply as it is", () => {
  const facts = checkExtraction(reply());
  assert.equal(facts.closeDate, "2026-04-09");
  assert.equal(facts.posts[0].maximumAge, 37);
  assert.deepEqual(facts.posts[0].requiredQualificationLevels, ["engineering"]);
});

test("drops impossible values instead of storing them", () => {
  const facts = checkExtraction(reply({
    openDate: "2026-05-01", closeDate: "2026-04-01", applicationFee: -5, applicationUrl: "http://insecure.example",
    sector: "Space travel", confidence: "certain",
    posts: [post({ minimumAge: 40, maximumAge: 30, vacancies: 2.5, requiredQualificationLevels: ["engineering", "wizardry"], employmentType: "Forever" })],
  }));
  assert.equal(facts.openDate, null, "a closing date before the opening date blanks both");
  assert.equal(facts.closeDate, null);
  assert.equal(facts.applicationFee, null);
  assert.equal(facts.applicationUrl, null);
  assert.equal(facts.sector, "Other");
  assert.equal(facts.confidence, "low");
  assert.equal(facts.posts[0].minimumAge, null);
  assert.equal(facts.posts[0].maximumAge, null);
  assert.equal(facts.posts[0].ageCutoffDate, null);
  assert.equal(facts.posts[0].vacancies, null);
  assert.deepEqual(facts.posts[0].requiredQualificationLevels, ["engineering"]);
  assert.equal(facts.posts[0].employmentType, "Not stated");
});

test("keeps no posts for results, schedules and other notices", () => {
  assert.equal(checkExtraction(reply({ kind: "result" })).posts.length, 0);
  assert.equal(checkExtraction(reply({ kind: "made_up" })).kind, "other");
  assert.equal(checkExtraction(null).kind, "other");
});

test("works out the stage from dates", () => {
  assert.equal(lifecycleFromDates("2026-03-01", "2026-03-31", "2026-04-01"), "closed");
  assert.equal(lifecycleFromDates("2026-05-01", "2026-05-31", "2026-04-01"), "upcoming");
  assert.equal(lifecycleFromDates("2026-03-01", "2026-04-30", "2026-04-01"), "open");
  assert.equal(lifecycleFromDates(null, "2026-04-01", "2026-04-01"), "open", "the last date itself is still open");
  assert.equal(lifecycleFromDates(null, null, "2026-04-01"), "unknown");
});

test("reads page text and prefers the notice PDF over site-wide documents", () => {
  const html = `<html><body><nav>Home | About</nav><main>
    <h1>Recruitment of Clerk 2026</h1><p>${"Applications are invited for the post of Clerk. ".repeat(40)}</p>
    <a href="/docs/rti.pdf">RTI handbook</a>
    <a href="/files/advt-clerk-2026.pdf">Detailed advertisement (English)</a>
    <a href="https://example.com/x.pdf">Mirror</a>
  </main><script>var x = 1;</script></body></html>`;
  const page = pageTextAndPdfs(html, "https://psc.wb.gov.in/notice/1");
  assert.match(page.text, /Recruitment of Clerk 2026/);
  assert.doesNotMatch(page.text, /Home \| About|var x/);
  assert.deepEqual(page.pdfs, ["https://psc.wb.gov.in/files/advt-clerk-2026.pdf"]);
});

test("follows a document embedded in a viewer page", () => {
  const page = pageTextAndPdfs(`<html><body><iframe src="/ViewPDF?id=9"></iframe></body></html>`, "https://uppsc.up.nic.in/Open.aspx");
  assert.deepEqual(page.pdfs, ["https://uppsc.up.nic.in/ViewPDF?id=9"]);
});

test("finds the document behind a PDF.js viewer and a 'Notification' sub-page link", () => {
  const viewer = pageTextAndPdfs(`<html><body><iframe src="/pdfjs/web/viewer.html?file=/recruitment/PST2025/RenderNotification"></iframe></body></html>`, "https://recruitment.py.gov.in/recruitment/PST2025/show-notification");
  assert.deepEqual(viewer.pdfs, ["https://recruitment.py.gov.in/recruitment/PST2025/RenderNotification"]);
  const steps = pageTextAndPdfs(`<html><body><nav><a href="/recruitment/PST2025/show-notification">Notification</a></nav><p>Steps to apply</p></body></html>`, "https://recruitment.py.gov.in/recruitment/pst2025/steps");
  assert.deepEqual(steps.pages, ["https://recruitment.py.gov.in/recruitment/PST2025/show-notification"]);
});

test("keeps post rules only where they make sense", () => {
  const rules = checkRules({
    vacanciesByCategory: { general: 3, ews: null, obc: 2, sc: 1, st: "x" },
    openToCategories: ["obc", "sc"],
    pwbd: "suitable", pwbdTypes: ["DW", "XYZ", "DW"],
    genders: ["female", "male", "transgender"],
    maximumAgeByCategory: { general: 40, ews: null, obc: 43, sc: 45, st: 12 },
    ageRelaxation: { pwbd: 10, exServiceman: 99, governmentEmployee: 5, women: null },
    feeExempt: ["female", "sc", "rich"],
    experienceYears: 3,
  }, 21);
  // General vacancies are open to everyone, so "only OBC and SC" cannot be right.
  assert.deepEqual(rules.openToCategories, []);
  assert.deepEqual(rules.pwbdTypes, ["DW"]);
  assert.deepEqual(rules.genders, []);
  assert.equal(rules.vacanciesByCategory.st, null);
  assert.equal(rules.maximumAgeByCategory.st, null);
  assert.equal(rules.ageRelaxation.exServiceman, null);
  assert.deepEqual(rules.feeExempt, ["female", "sc"]);
  assert.deepEqual(checkRules({ vacanciesByCategory: { obc: 1, sc: 1 }, openToCategories: ["obc", "sc"] }, null).openToCategories, ["obc", "sc"]);
  assert.deepEqual(checkRules({ pwbd: "not_suitable", pwbdTypes: ["B"] }, null).pwbdTypes, []);
});

test("moves category age limits out of the general minimum and maximum, and infers category-only posts", () => {
  const facts = checkExtraction(reply({ posts: [post({
    vacancies: 2, minimumAge: 48, maximumAge: 50, ageCutoffDate: "2026-12-18",
    rules: { vacanciesByCategory: { general: null, ews: null, obc: 1, sc: 1, st: null }, openToCategories: [], maximumAgeByCategory: { general: null, ews: null, obc: 48, sc: 50, st: null } },
  }), post({
    vacancies: 6, minimumAge: 40, maximumAge: 45,
    rules: { vacanciesByCategory: { general: 3, ews: null, obc: 2, sc: 1, st: null }, maximumAgeByCategory: { general: 40, ews: null, obc: 43, sc: 45, st: null } },
  })] }));
  const [radiology, microbiology] = facts.posts;
  assert.equal(radiology.minimumAge, null);
  assert.equal(radiology.maximumAge, null);
  assert.equal(radiology.ageCutoffDate, "2026-12-18");
  assert.deepEqual(radiology.rules.openToCategories, ["obc", "sc"]);
  assert.equal(microbiology.minimumAge, null);
  assert.equal(microbiology.maximumAge, 40);
  assert.deepEqual(microbiology.rules.openToCategories, []);
});
