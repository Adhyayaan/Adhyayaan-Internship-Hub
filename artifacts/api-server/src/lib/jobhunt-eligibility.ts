import type { CareerQualification, JobhuntNotice, JobhuntPost, PostRules, SocialCategory } from "@workspace/db";

/** What eligibility needs from a learner's career profile. Null means "not answered". */
export type Candidate = {
  dateOfBirth: string | null;
  qualifications: CareerQualification[];
  domicileState?: string | null;
  gender?: "female" | "male" | "transgender" | null;
  maritalStatus?: "unmarried" | "married" | "widowed" | "divorced" | null;
  socialCategory?: SocialCategory | null;
  pwbd?: boolean | null;
  disabilities?: string[];
  disabilityPercent?: number | null;
  exServiceman?: boolean | null;
  governmentEmployee?: "no" | "central" | "state" | null;
  languages?: string[];
  experienceYears?: number | null;
  experienceAreas?: string[];
};

type RuleResult = "met" | "not_met" | "unknown" | "manual_review";
export type EligibilityStatus =
  | "eligible"
  | "potentially_eligible"
  | "additional_information_required"
  | "not_eligible"
  | "future_eligibility"
  | "manual_verification_required";

export type EligibilityReason = {
  label: string;
  result: RuleResult;
  detail: string;
  sourceUrl: string | null;
  sourceExcerpt: string | null;
};

type Post = Pick<JobhuntPost, "requiredQualificationLevels" | "requiredSubjects" | "qualificationSummary" | "minimumPercentage" | "allowsPursuing" | "minimumAge" | "maximumAge" | "ageCutoffDate"> & {
  eligibilityRules?: PostRules | null;
};
type Notice = Pick<JobhuntNotice, "officialNoticeUrl" | "governmentLevel" | "state" | "closeDate">;

const disclaimer = "This is a guide based on your saved profile and the official notice as read. The recruiting authority makes the final decision. Check the full official notice before you apply.";
const normalize = (value: string) => value.trim().toLocaleLowerCase("en-IN");
const same = (a: string, b: string) => normalize(a) === normalize(b);

export const CATEGORY_NAMES: Record<SocialCategory, string> = { general: "General (UR)", ews: "EWS", obc: "OBC", sc: "SC", st: "ST" };
const LEVEL_NAMES: Record<string, string> = {
  below_class10: "below Class 10", class10: "Class 10", class12: "Class 12", iti: "ITI", vocational: "a vocational certificate",
  diploma: "a diploma", undergraduate: "a bachelor's degree", engineering: "an engineering degree", postgraduate: "a master's degree or higher",
  teaching: "a teaching qualification", professional: "a professional qualification", other: "another qualification",
};
/** Lower levels a qualification shows the learner also holds. */
const IMPLIES: Record<string, string[]> = {
  class12: ["class10"],
  iti: ["class10"],
  vocational: ["class10"],
  diploma: ["class10"],
  undergraduate: ["class12", "class10"],
  engineering: ["undergraduate", "class12", "class10"],
  postgraduate: ["undergraduate", "class12", "class10"],
  teaching: ["class12", "class10"],
  professional: ["class12", "class10"],
};
const list = (items: string[]) => items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;

function ageOn(dateOfBirth: string, cutoff: string): number | null {
  const birthDate = new Date(`${dateOfBirth}T00:00:00.000Z`);
  const cutoffDate = new Date(`${cutoff}T00:00:00.000Z`);
  if (Number.isNaN(birthDate.getTime()) || Number.isNaN(cutoffDate.getTime()) || birthDate > cutoffDate) return null;
  let age = cutoffDate.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday = cutoffDate.getUTCMonth() < birthDate.getUTCMonth()
    || (cutoffDate.getUTCMonth() === birthDate.getUTCMonth() && cutoffDate.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * The category a learner applies under for this notice. Reservation in a state's own jobs
 * goes by that state's certificate, so a learner domiciled elsewhere counts as General there.
 */
export function effectiveCategory(notice: Notice, candidate: Candidate): SocialCategory | null {
  const category = candidate.socialCategory ?? null;
  if (!category || category === "general") return category;
  if (notice.governmentLevel === "State" && notice.state && candidate.domicileState && !same(candidate.domicileState, notice.state)) return "general";
  return category;
}

/** True when a learner has a benchmark disability (40% or more, or percentage not given). */
const benchmarkPwbd = (c: Candidate) => c.pwbd === true && (c.disabilityPercent == null || c.disabilityPercent >= 40);

// ---------- Qualification ----------

/** Does a qualification record name one of the required subjects? null when the record is too vague to tell. */
function subjectMatch(q: CareerQualification, required: string[]): boolean | null {
  const text = normalize([q.title, q.stream ?? "", q.specialisation ?? "", ...q.subjects].join(" ")).replace(/[^\p{L}\p{N} ]+/gu, " ");
  const words = (s: string) => normalize(s).replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !["and", "the", "with", "any", "degree", "subject"].includes(w));
  const found = required.some((subject) => {
    const parts = words(subject);
    return parts.length > 0 && parts.every((part) => text.includes(part.length > 6 ? part.slice(0, -2) : part));
  });
  if (found) return true;
  const informative = Boolean(q.stream?.trim() || q.specialisation?.trim() || q.subjects.length || /\bin\b|\(|honours|hons/i.test(q.title));
  return informative ? false : null;
}

type QualificationOutcome = { reason: EligibilityReason; future: boolean };

function evaluateQualification(post: Post, notice: Notice, candidate: Candidate): QualificationOutcome | null {
  const reason = (result: RuleResult, detail: string, future = false): QualificationOutcome => ({
    reason: { label: "Qualification", result, detail, sourceUrl: notice.officialNoticeUrl, sourceExcerpt: post.qualificationSummary || null },
    future,
  });
  const required = post.requiredQualificationLevels;
  if (!required.length) {
    return post.qualificationSummary.trim() || post.minimumPercentage != null
      ? reason("manual_review", "The notice's qualification has not been matched to a level yet. Read the official wording.")
      : null;
  }
  const records = candidate.qualifications.filter((q) => q.status !== "discontinued");
  if (!records.length) return reason("unknown", "Add your qualifications to check this requirement.");
  const subjects = post.requiredSubjects.filter((s) => s.trim());
  const needs = list(required.map((level) => LEVEL_NAMES[level] ?? level));
  const subjectText = subjects.length ? ` in ${list(subjects)}` : "";

  // Best result across matching records: 3 met, 2 needs details, 1 still studying, 0 does not meet.
  const best = { rank: -1, outcome: null as QualificationOutcome | null };
  const consider = (rank: number, outcome: QualificationOutcome) => { if (rank > best.rank) Object.assign(best, { rank, outcome }); };

  for (const q of records.filter((record) => required.includes(record.level))) {
    const unfinished = q.status === "pursuing" || q.status === "awaiting_results";
    if (unfinished && !post.allowsPursuing) {
      consider(1, reason("unknown", `Your ${q.title} is not complete yet, and this notice does not accept applicants who are still studying.`, true));
      continue;
    }
    if (q.recognized === false) { consider(0, reason("not_met", `Your ${q.title} is marked as not recognised.`)); continue; }
    if (subjects.length) {
      const match = subjectMatch(q, subjects);
      if (match === false) { consider(0, reason("not_met", `The notice asks for ${needs}${subjectText}. Your ${q.title} does not show that subject. If it does include it, add the subject to the qualification.`)); continue; }
      if (match === null) { consider(2, reason("unknown", `Add the subject or specialisation of your ${q.title}: the notice asks for ${subjectText.trim()}.`)); continue; }
    }
    if (post.minimumPercentage != null) {
      if (q.percentage == null) { consider(2, reason("unknown", `Add your marks for ${q.title}: the notice asks for at least ${post.minimumPercentage}%.`)); continue; }
      if (q.percentage < post.minimumPercentage) { consider(0, reason("not_met", `The notice asks for at least ${post.minimumPercentage}% marks; your ${q.title} has ${q.percentage}%.`)); continue; }
    }
    if (q.recognized == null) { consider(2, reason("unknown", `Confirm that your ${q.title} is from a recognised board or university.`)); continue; }
    consider(3, reason("met", unfinished
      ? `Your ${q.title} is in progress, and this notice accepts applicants who are still studying.`
      : `Your ${q.title} matches the qualification the notice asks for.`));
  }
  if (best.outcome && best.rank >= 2) return best.outcome;

  // A higher qualification shows the lower one was passed (a degree means Class 12 was passed).
  const implied = records.find((q) => q.status === "completed" && (IMPLIES[q.level] ?? []).some((level) => required.includes(level)));
  if (implied && best.rank !== 0) {
    return subjects.length || post.minimumPercentage != null
      ? reason("unknown", `Your ${implied.title} shows you hold ${needs}. Add that qualification with its ${subjects.length ? "subjects" : "marks"} to check the full rule.`)
      : reason("met", `Your ${implied.title} shows you hold ${needs}, which the notice asks for.`);
  }
  if (best.outcome) return best.outcome;
  const studying = records.find((q) => (q.status === "pursuing" || q.status === "awaiting_results")
    && (IMPLIES[q.level] ?? []).concat(q.level).some((level) => required.includes(level)));
  if (studying) return reason("unknown", `You need ${needs}${subjectText}. Your ${studying.title} will count once it is complete.`, true);
  return reason("not_met", `The notice asks for ${needs}${subjectText}. Your profile does not list it; if you hold it, add it to your qualifications.`);
}

// ---------- Age ----------

function evaluateAge(post: Post, notice: Notice, candidate: Candidate, rules: PostRules, category: SocialCategory | null): EligibilityReason | null {
  const byCategory = rules.maximumAgeByCategory ?? {};
  const hasCategoryLimits = Object.values(byCategory).some((v) => v != null);
  if (post.minimumAge == null && post.maximumAge == null && !hasCategoryLimits) return null;
  const reason = (result: RuleResult, detail: string): EligibilityReason => ({ label: "Age", result, detail, sourceUrl: notice.officialNoticeUrl, sourceExcerpt: null });
  const cutoff = post.ageCutoffDate ?? notice.closeDate;
  const assumed = !post.ageCutoffDate;
  if (!cutoff) return reason("manual_review", "The date on which age is counted is not recorded. Check it in the official notice.");
  if (!candidate.dateOfBirth) return reason("unknown", "Add your date of birth to check the age limit.");
  const age = ageOn(candidate.dateOfBirth, cutoff);
  if (age === null) return reason("manual_review", "Your date of birth or the age cut-off date needs checking.");
  const on = assumed ? "on the closing date (check the notice's own cut-off date)" : "on the cut-off date";
  const definite = (result: RuleResult) => (assumed && result === "not_met" ? "manual_review" : result);

  if (post.minimumAge != null && age < post.minimumAge) {
    return reason(definite("not_met"), `You will be ${age} ${on}; the minimum age is ${post.minimumAge}.`);
  }
  const categoryLimit = category ? byCategory[category] ?? null : null;
  const base = categoryLimit ?? post.maximumAge ?? byCategory.general ?? null;
  if (base == null) {
    return hasCategoryLimits
      ? reason(category ? "manual_review" : "unknown", category ? "The notice sets age limits only for some categories. Check yours in the notice." : "Add your category: this notice sets age limits by category.")
      : reason("met", `You are ${age} ${on}, above the minimum age.`);
  }
  if (age <= base) return reason("met", `You are ${age} ${on}; the upper limit${categoryLimit != null && category !== "general" ? ` for ${CATEGORY_NAMES[category!]}` : ""} is ${base}.`);

  // Further relaxations the notice states and the learner qualifies for.
  const relax = rules.ageRelaxation ?? {};
  const extras: Array<[string, number]> = [];
  if (benchmarkPwbd(candidate) && relax.pwbd) extras.push(["PwBD", relax.pwbd]);
  const service = [
    candidate.exServiceman && relax.exServiceman ? ["ex-serviceman", relax.exServiceman] as [string, number] : null,
    candidate.governmentEmployee && candidate.governmentEmployee !== "no" && relax.governmentEmployee ? ["government employee", relax.governmentEmployee] as [string, number] : null,
    candidate.gender === "female" && relax.women ? ["women", relax.women] as [string, number] : null,
  ].filter((x): x is [string, number] => Boolean(x)).sort((a, b) => b[1] - a[1])[0];
  if (service) extras.push(service);
  const limit = base + extras.reduce((sum, [, years]) => sum + years, 0);
  if (extras.length && age <= limit) {
    return reason("met", `You are ${age} ${on}. With the ${extras.map(([name, years]) => `${name} relaxation (${years} years)`).join(" and ")} the limit is ${limit}. You will need the certificate for it.`);
  }
  const rulesRead = Object.keys(rules).length > 0;
  if (!rulesRead) return reason("manual_review", `You are ${age} ${on}, above the general limit of ${base}. Check the category and other age relaxations in the notice.`);
  if (!category) return reason("unknown", `You are ${age} ${on}, above the general limit of ${base}. Add your category: a relaxation may apply.`);
  if (category !== "general" && categoryLimit == null) {
    return reason("manual_review", `You are ${age} ${on}, above the general limit of ${base}. The notice's relaxation for ${CATEGORY_NAMES[category]} was not recorded; check it in the notice.`);
  }
  return reason(definite("not_met"), `You are ${age} ${on}; the upper limit for you${extras.length ? " with relaxations" : ""} is ${limit}.`);
}

// ---------- Who may apply ----------

function evaluateRules(notice: Notice, candidate: Candidate, rules: PostRules, category: SocialCategory | null): EligibilityReason[] {
  const out: EligibilityReason[] = [];
  const push = (label: string, result: RuleResult, detail: string) => out.push({ label, result, detail, sourceUrl: notice.officialNoticeUrl, sourceExcerpt: null });

  const open = rules.openToCategories ?? [];
  if (open.length) {
    const names = list(open.map((c) => CATEGORY_NAMES[c]));
    if (!candidate.socialCategory) push("Category", "unknown", `Only ${names} candidates may apply. Add your category to check.`);
    else if (category && open.includes(category)) {
      push("Category", "met", `This post is open to ${names}, which includes you.${category === "obc" && notice.governmentLevel === "Central" ? " For central posts your caste must be on the central OBC list and you must be outside the creamy layer." : ""}`);
    } else {
      const moved = category !== candidate.socialCategory;
      push("Category", "not_met", `This post is only for ${names} candidates.${moved ? ` Your ${CATEGORY_NAMES[candidate.socialCategory]} certificate is from ${candidate.domicileState}; ${notice.state} jobs treat candidates from other states as General.` : ""}`);
    }
  }

  const types = rules.pwbdTypes ?? [];
  const mine = candidate.disabilities ?? [];
  const suits = types.length > 0 && mine.some((code) => types.includes(code));
  if (rules.pwbd === "only") {
    if (candidate.pwbd == null) push("Disability (PwBD)", "unknown", "This recruitment is only for Persons with Benchmark Disabilities. Answer the disability question in your profile.");
    else if (!candidate.pwbd) push("Disability (PwBD)", "not_met", "This recruitment is only for Persons with Benchmark Disabilities.");
    else if (candidate.disabilityPercent != null && candidate.disabilityPercent < 40) push("Disability (PwBD)", "not_met", "It is for benchmark disabilities (40% or more); your profile records less.");
    else if (types.length && !mine.length) push("Disability (PwBD)", "unknown", `It is for the disability types ${types.join(", ")}. Add your disability type to check.`);
    else if (types.length && !suits) push("Disability (PwBD)", "not_met", `It is for the disability types ${types.join(", ")}, which do not include yours.`);
    else push("Disability (PwBD)", "met", "This recruitment is for Persons with Benchmark Disabilities, which includes you.");
  } else if (benchmarkPwbd(candidate)) {
    if (rules.pwbd === "suitable" && types.length) {
      if (suits) push("Disability (PwBD)", "met", `The post is identified as suitable for your disability (${mine.filter((code) => types.includes(code)).join(", ")}).`);
      else if (!mine.length) push("Disability (PwBD)", "unknown", `The post is identified as suitable for ${types.join(", ")}. Add your disability type to check.`);
      else push("Disability (PwBD)", "manual_review", `The post is identified as suitable only for ${types.join(", ")}, not for your disability. Check the notice before applying as a PwBD candidate.`);
    } else if (rules.pwbd === "not_suitable") {
      push("Disability (PwBD)", "manual_review", "The notice says this post is not identified as suitable for Persons with Benchmark Disabilities.");
    }
  }

  const genders = rules.genders ?? [];
  if (genders.length) {
    const names = list(genders.map((g) => (g === "female" ? "women" : g === "male" ? "men" : "transgender persons")));
    if (!candidate.gender) push("Gender", "unknown", `This post is only for ${names}. Add your gender to check.`);
    else push("Gender", genders.includes(candidate.gender) ? "met" : "not_met", `This post is only for ${names}.`);
  }
  if (rules.unmarriedOnly) {
    if (!candidate.maritalStatus) push("Marital status", "unknown", "Only unmarried candidates may apply. Add your marital status to check.");
    else push("Marital status", candidate.maritalStatus === "unmarried" ? "met" : "not_met", "Only unmarried candidates may apply.");
  }
  if (rules.domicileState) {
    if (!candidate.domicileState) push("Domicile", "unknown", `Only domiciles of ${rules.domicileState} may apply. Add your domicile state to check.`);
    else push("Domicile", same(candidate.domicileState, rules.domicileState) ? "met" : "not_met", `Only domiciles of ${rules.domicileState} may apply.`);
  }
  const languages = rules.languages ?? [];
  if (languages.length) {
    const known = candidate.languages ?? [];
    if (!known.length) push("Language", "unknown", `You must know ${list(languages)}. Add the languages you can read and write.`);
    else push("Language", languages.some((l) => known.some((k) => same(k, l))) ? "met" : "not_met", `You must know ${list(languages)}.`);
  }
  if (rules.experienceYears) {
    const need = rules.experienceYears;
    const what = rules.experienceSummary ? ` (${rules.experienceSummary.replace(/\.$/, "")})` : "";
    if (candidate.experienceYears == null) push("Experience", "unknown", `The notice asks for ${need} years of experience${what}. Add your work experience.`);
    else if (candidate.experienceYears < need) push("Experience", "not_met", `The notice asks for ${need} years of experience${what}; your profile has ${candidate.experienceYears}.`);
    else push("Experience", "met", `You have ${candidate.experienceYears} years of experience; it must be of the kind the notice asks for${what}.`);
  }
  return out;
}

export function evaluateJobEligibility(
  post: Post,
  notice: Notice,
  candidate: Candidate,
): { status: EligibilityStatus; reasons: EligibilityReason[]; evaluatedAt: string; disclaimer: string } {
  const rules = (post.eligibilityRules ?? {}) as PostRules;
  const category = effectiveCategory(notice, candidate);
  const qualification = evaluateQualification(post, notice, candidate);
  const age = evaluateAge(post, notice, candidate, rules, category);
  const reasons = [
    ...evaluateRules(notice, candidate, rules, category),
    ...(qualification ? [qualification.reason] : []),
    ...(age ? [age] : []),
  ];
  if (reasons.length === 0) {
    reasons.push({ label: "Eligibility rules", result: "manual_review", detail: "The official rules have not been read yet. Check the notice.", sourceUrl: notice.officialNoticeUrl, sourceExcerpt: null });
  }
  // Decisive reasons first.
  const order: Record<RuleResult, number> = { not_met: 0, unknown: 1, manual_review: 2, met: 3 };
  reasons.sort((a, b) => order[a.result] - order[b.result]);

  const has = (result: RuleResult) => reasons.some((reason) => reason.result === result);
  const status: EligibilityStatus = has("not_met")
    ? "not_eligible"
    : qualification?.future
      ? "future_eligibility"
      : has("manual_review")
        ? "manual_verification_required"
        : has("unknown")
          ? "additional_information_required"
          : "eligible";
  return { status, reasons, evaluatedAt: new Date().toISOString(), disclaimer };
}
