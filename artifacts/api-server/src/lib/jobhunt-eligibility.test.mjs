import test from "node:test";
import assert from "node:assert/strict";
import { evaluateJobEligibility } from "./jobhunt-eligibility.ts";
import { categoriesForQualifications } from "./jobhunt-categories.ts";

const post = (overrides = {}) => ({
  requiredQualificationLevels: ["undergraduate"],
  requiredSubjects: [],
  qualificationSummary: "A recognised bachelor's degree",
  minimumPercentage: null,
  allowsPursuing: false,
  minimumAge: 18,
  maximumAge: 25,
  ageCutoffDate: "2026-12-01",
  ...overrides,
});

const notice = (overrides = {}) => ({
  lifecycle: "open",
  officialNoticeUrl: "https://recruitment.example.gov.in/notice",
  ...overrides,
});

const qualification = (overrides = {}) => ({
  level: "undergraduate",
  title: "Bachelor of Arts",
  status: "completed",
  recognized: true,
  percentage: 72,
  subjects: [],
  expectedCompletionDate: null,
  ...overrides,
});

test("marks an exact, completed, recognised match as eligible within the age range", () => {
  const result = evaluateJobEligibility(post(), notice(), {
    dateOfBirth: "2004-03-20",
    qualifications: [qualification()],
  });
  assert.equal(result.status, "eligible");
  assert.equal(result.reasons.every((reason) => reason.result === "met"), true);
  assert.match(result.disclaimer, /recruiting authority makes the final decision/i);
});

test("does not infer pass or fail from a higher degree without an exact credential record", () => {
  const result = evaluateJobEligibility(post(), notice(), {
    dateOfBirth: "2004-03-20",
    qualifications: [qualification({ level: "postgraduate", title: "Master of Arts" })],
  });
  assert.equal(result.status, "additional_information_required");
  assert.equal(result.reasons.find((reason) => reason.label === "Qualification").result, "unknown");
  assert.match(result.reasons.find((reason) => reason.label === "Qualification").detail, /not treated as equivalent/i);
});

test("asks for more information when qualifications or birth date are missing", () => {
  const result = evaluateJobEligibility(post(), notice(), { dateOfBirth: null, qualifications: [] });
  assert.equal(result.status, "additional_information_required");
  assert.equal(result.reasons.some((reason) => reason.result === "unknown"), true);
});

test("does not claim a final age failure when relaxation rules are not collected", () => {
  const result = evaluateJobEligibility(post({ maximumAge: 20 }), notice(), {
    dateOfBirth: "2000-01-01",
    qualifications: [qualification()],
  });
  assert.equal(result.status, "manual_verification_required");
  assert.match(result.reasons.find((reason) => reason.label === "Age").detail, /relaxations/i);
});

test("marks an in-progress exact qualification as a future path when the notice excludes it", () => {
  const result = evaluateJobEligibility(post(), notice(), {
    dateOfBirth: "2004-03-20",
    qualifications: [qualification({ status: "pursuing", expectedCompletionDate: "2027-05-01" })],
  });
  assert.equal(result.status, "future_eligibility");
});

test("does not mark every upcoming notice as a future fit for an empty profile", () => {
  const result = evaluateJobEligibility(post(), notice({ lifecycle: "upcoming" }), {
    dateOfBirth: null,
    qualifications: [],
  });
  assert.equal(result.status, "additional_information_required");
});

test("requires manual review when the catalogue has no structured qualification rule", () => {
  const result = evaluateJobEligibility(post({
    requiredQualificationLevels: [],
    qualificationSummary: "",
    minimumPercentage: null,
    minimumAge: null,
    maximumAge: null,
  }), notice(), { dateOfBirth: null, qualifications: [] });
  assert.equal(result.status, "manual_verification_required");
});

test("uses exact recorded qualification levels and does not infer a lower category from postgraduate study", () => {
  const [postgraduate] = categoriesForQualifications([{
    level: "postgraduate", status: "completed", recognized: null,
  }]);
  assert.equal(postgraduate.code, "C08");
  assert.equal(categoriesForQualifications([{
    level: "undergraduate", status: "pursuing", recognized: true,
  }]).length, 0);
  assert.deepEqual(categoriesForQualifications([{
    level: "engineering", status: "completed", recognized: true,
  }]).map((category) => category.code), ["C06", "C07"]);
});
