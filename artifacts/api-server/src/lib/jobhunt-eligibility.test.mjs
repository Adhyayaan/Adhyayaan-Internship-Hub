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

test("counts a master's degree as proof of the bachelor's degree it required", () => {
  const result = evaluateJobEligibility(post(), notice(), {
    dateOfBirth: "2004-03-20",
    qualifications: [qualification({ level: "postgraduate", title: "Master of Arts" })],
  });
  assert.equal(result.status, "eligible");
  assert.match(result.reasons.find((reason) => reason.label === "Qualification").detail, /shows you hold a bachelor's degree/i);
});

test("a lower qualification alone does not meet a higher requirement", () => {
  const result = evaluateJobEligibility(post({ requiredQualificationLevels: ["postgraduate"] }), notice(), {
    dateOfBirth: "2004-03-20",
    qualifications: [qualification()],
  });
  assert.equal(result.status, "not_eligible");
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

// ---------- Rules read from the notice (UPSC Advertisement 14/2026 as the model) ----------

const upscNotice = notice({ governmentLevel: "Central", state: null, closeDate: "2026-12-17" });
const specialist = (rules = {}, over = {}) => post({
  requiredQualificationLevels: ["postgraduate", "professional"],
  requiredSubjects: ["Microbiology", "Bacteriology"],
  qualificationSummary: "MD (Microbiology) or equivalent",
  minimumAge: null, maximumAge: 40, ageCutoffDate: null,
  eligibilityRules: {
    vacanciesByCategory: { general: 3, ews: null, obc: 2, sc: 1, st: null },
    openToCategories: [], pwbd: "suitable", pwbdTypes: ["DW"],
    experienceYears: 3, experienceSummary: "in the speciality after the first postgraduate degree",
    maximumAgeByCategory: { general: 40, ews: null, obc: 43, sc: 45, st: null },
    ageRelaxation: { pwbd: 10, exServiceman: 5, governmentEmployee: 5, women: null },
    ...rules,
  },
  ...over,
});
const doctor = (over = {}) => ({
  dateOfBirth: "1990-01-01", socialCategory: "general", pwbd: false, experienceYears: 5,
  qualifications: [qualification({ level: "postgraduate", title: "MD (Microbiology)", specialisation: "Microbiology" })],
  ...over,
});

test("a matching specialist meets the UPSC rules", () => {
  const result = evaluateJobEligibility(specialist(), upscNotice, doctor());
  assert.equal(result.status, "eligible", JSON.stringify(result.reasons));
});

test("a master's in another subject does not meet a subject-specific post", () => {
  const result = evaluateJobEligibility(specialist(), upscNotice, doctor({
    qualifications: [qualification({ level: "postgraduate", title: "M.A. in Bengali", specialisation: "Bengali" })],
  }));
  assert.equal(result.status, "not_eligible");
  assert.equal(result.reasons[0].label, "Qualification");
});

test("'only suitable for PwBD' does not shut out other candidates", () => {
  const result = evaluateJobEligibility(specialist(), upscNotice, doctor({ pwbd: false }));
  assert.equal(result.reasons.some((reason) => reason.label === "Disability (PwBD)"), false);
});

test("a PwBD-only drive excludes candidates without a benchmark disability", () => {
  const rules = { pwbd: "only", pwbdTypes: ["OL", "OA"] };
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ pwbd: false })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ pwbd: null })).status, "additional_information_required");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ pwbd: true, disabilities: ["OL"], disabilityPercent: 45 })).status, "eligible");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ pwbd: true, disabilities: ["OL"], disabilityPercent: 30 })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ pwbd: true, disabilities: ["B"] })).status, "not_eligible");
});

test("a post open only to some categories excludes the rest", () => {
  const rules = { vacanciesByCategory: { general: null, ews: null, obc: 1, sc: 1, st: null }, openToCategories: ["obc", "sc"] };
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor()).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ socialCategory: "sc" })).status, "eligible");
  assert.equal(evaluateJobEligibility(specialist(rules), upscNotice, doctor({ socialCategory: null })).status, "additional_information_required");
});

test("state jobs treat a reserved category from another state as General", () => {
  const stateNotice = notice({ governmentLevel: "State", state: "Odisha", closeDate: "2026-12-17" });
  const rules = { openToCategories: ["st"] };
  const result = evaluateJobEligibility(specialist(rules), stateNotice, doctor({ socialCategory: "st", domicileState: "West Bengal" }));
  assert.equal(result.status, "not_eligible");
  assert.match(result.reasons[0].detail, /treat candidates from other states as General/);
});

test("category and PwBD age relaxations apply, counted on the closing date when no cut-off is printed", () => {
  // Born 1983-06-01: 43 on 2026-12-17.
  const older = { dateOfBirth: "1983-06-01" };
  assert.equal(evaluateJobEligibility(specialist(), upscNotice, doctor({ ...older })).status, "manual_verification_required");
  const obc = evaluateJobEligibility(specialist(), upscNotice, doctor({ ...older, socialCategory: "obc" }));
  assert.equal(obc.reasons.find((r) => r.label === "Age").result, "met");
  const pwbd = evaluateJobEligibility(specialist(), upscNotice, doctor({ ...older, pwbd: true, disabilities: ["DW"] }));
  assert.equal(pwbd.reasons.find((r) => r.label === "Age").result, "met");
  assert.match(pwbd.reasons.find((r) => r.label === "Age").detail, /PwBD relaxation/);
  const withCutoff = evaluateJobEligibility(specialist({}, { ageCutoffDate: "2026-12-17" }), upscNotice, doctor({ ...older }));
  assert.equal(withCutoff.status, "not_eligible");
});

test("experience, gender, marital status, domicile and language rules", () => {
  assert.equal(evaluateJobEligibility(specialist(), upscNotice, doctor({ experienceYears: 1 })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist(), upscNotice, doctor({ experienceYears: null })).status, "additional_information_required");
  assert.equal(evaluateJobEligibility(specialist({ genders: ["female"] }), upscNotice, doctor({ gender: "male" })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist({ genders: ["female"] }), upscNotice, doctor({ gender: "female" })).status, "eligible");
  assert.equal(evaluateJobEligibility(specialist({ unmarriedOnly: true }), upscNotice, doctor({ maritalStatus: "married" })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist({ domicileState: "West Bengal" }), upscNotice, doctor({ domicileState: "Bihar" })).status, "not_eligible");
  assert.equal(evaluateJobEligibility(specialist({ languages: ["Bengali", "Nepali"] }), upscNotice, doctor({ languages: ["English", "Bengali"] })).status, "eligible");
  assert.equal(evaluateJobEligibility(specialist({ languages: ["Bengali"] }), upscNotice, doctor({ languages: ["Hindi"] })).status, "not_eligible");
});
