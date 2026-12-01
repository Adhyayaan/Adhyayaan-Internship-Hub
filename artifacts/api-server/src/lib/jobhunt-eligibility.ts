import type { CareerQualification, JobhuntNotice, JobhuntPost } from "@workspace/db";

type Candidate = {
  dateOfBirth: string | null;
  qualifications: CareerQualification[];
};

type RuleResult = "met" | "not_met" | "unknown" | "manual_review";
type EligibilityStatus =
  | "eligible"
  | "potentially_eligible"
  | "additional_information_required"
  | "not_eligible"
  | "future_eligibility"
  | "manual_verification_required";

type EligibilityReason = {
  label: string;
  result: RuleResult;
  detail: string;
  sourceUrl: string | null;
  sourceExcerpt: string | null;
};

const disclaimer = "This is a basic guide based on your saved profile and an official-source listing. The recruiting authority makes the final decision. Check the full official notice before you apply.";
const normalize = (value: string) => value.trim().toLocaleLowerCase("en-IN");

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

function ruleReason(
  label: string,
  result: RuleResult,
  detail: string,
  notice: JobhuntNotice,
  sourceExcerpt: string | null = null,
): EligibilityReason {
  return { label, result, detail, sourceUrl: notice.officialNoticeUrl, sourceExcerpt };
}

function evaluateQualification(post: JobhuntPost, notice: JobhuntNotice, candidate: Candidate): EligibilityReason | null {
  const requiredLevels = post.requiredQualificationLevels;
  if (!requiredLevels.length && !post.qualificationSummary.trim() && post.minimumPercentage == null) return null;
  if (!requiredLevels.length) {
    return ruleReason(
      "Qualification",
      "manual_review",
      "The notice has no structured qualification level. Check the official wording with a counsellor.",
      notice,
      post.qualificationSummary || null,
    );
  }

  const levelMatches = candidate.qualifications.filter((qualification) => requiredLevels.includes(qualification.level));
  if (!levelMatches.length) {
    const hasUnfinished = candidate.qualifications.some((qualification) =>
      qualification.status === "pursuing" || qualification.status === "awaiting_results");
    if (hasUnfinished) {
      return ruleReason(
        "Qualification",
        "unknown",
        post.allowsPursuing
          ? "Add the exact qualification level and result status. The notice may allow a qualification that is still in progress."
          : "Add every qualification you have completed. A higher or in-progress qualification is not treated as equivalent unless the notice says so.",
        notice,
        post.qualificationSummary || null,
      );
    }
    return ruleReason(
      "Qualification",
      "unknown",
      candidate.qualifications.length
        ? "No exact match is recorded. Add every qualification you have completed. A higher qualification is not treated as equivalent unless the notice says so."
        : "Add your qualification details to check this requirement.",
      notice,
      post.qualificationSummary || null,
    );
  }
  if (!post.allowsPursuing && levelMatches.every((qualification) =>
    qualification.status === "pursuing" || qualification.status === "awaiting_results")) {
    return ruleReason(
      "Qualification",
      "unknown",
      "This notice does not list applicants who are still studying. Check future notices after your result is available.",
      notice,
      post.qualificationSummary || null,
    );
  }

  let hasUnknown = false;
  let hasDisqualifyingRecord = true;
  for (const qualification of levelMatches) {
    if (qualification.status !== "completed" && !(post.allowsPursuing && qualification.status === "pursuing")) continue;
    if (qualification.recognized === false) continue;
    if (qualification.recognized !== true) { hasUnknown = true; continue; }
    if (post.minimumPercentage !== null) {
      if (qualification.percentage === null) { hasUnknown = true; continue; }
      if (qualification.percentage < post.minimumPercentage) continue;
    }
    const requiredSubjects = post.requiredSubjects.map(normalize);
    const candidateSubjects = qualification.subjects.map(normalize);
    if (requiredSubjects.length && !requiredSubjects.every((subject) => candidateSubjects.includes(subject))) {
      hasUnknown = true;
      continue;
    }
    hasDisqualifyingRecord = false;
    return ruleReason(
      "Qualification",
      "met",
      qualification.status === "pursuing"
        ? "Your in-progress qualification matches, and this notice allows applicants who are still studying."
        : "A completed, recognised qualification in your profile matches this listed level.",
      notice,
      post.qualificationSummary || null,
    );
  }
  if (hasUnknown) {
    return ruleReason(
      "Qualification",
      "unknown",
      "Confirm recognition, marks and required subjects against the official notice.",
      notice,
      post.qualificationSummary || null,
    );
  }
  if (hasDisqualifyingRecord) {
    return ruleReason(
      "Qualification",
      "not_met",
      post.allowsPursuing
        ? "The matching qualification is not complete or does not meet the recorded marks requirement."
        : "The notice requires a completed qualification and your matching record is not complete.",
      notice,
      post.qualificationSummary || null,
    );
  }
  return null;
}

export function evaluateJobEligibility(
  post: JobhuntPost,
  notice: JobhuntNotice,
  candidate: Candidate,
): { status: EligibilityStatus; reasons: EligibilityReason[]; evaluatedAt: string; disclaimer: string } {
  const reasons: EligibilityReason[] = [];

  const qualification = evaluateQualification(post, notice, candidate);

  let ageNeedsReview = false;
  if (post.minimumAge !== null || post.maximumAge !== null) {
    if (!post.ageCutoffDate) {
      ageNeedsReview = true;
      reasons.push(ruleReason("Age", "manual_review", "The age cut-off date is missing from the structured record. Confirm it in the official notice.", notice));
    } else if (!candidate.dateOfBirth) {
      reasons.push(ruleReason("Age", "unknown", "Add your date of birth to check the age rule. It is optional and is only used when a notice has an age limit.", notice));
    } else {
      const age = ageOn(candidate.dateOfBirth, post.ageCutoffDate);
      if (age === null) {
        reasons.push(ruleReason("Age", "manual_review", "The saved date of birth or age cut-off date needs review.", notice));
        ageNeedsReview = true;
      } else {
        const belowMinimum = post.minimumAge !== null && age < post.minimumAge;
        const aboveMaximum = post.maximumAge !== null && age > post.maximumAge;
        if (belowMinimum || aboveMaximum) {
          reasons.push(ruleReason("Age", "manual_review", `Your age is ${age} on the listed cut-off date. This basic check does not include reservation or other age relaxations.`, notice));
          ageNeedsReview = true;
        } else {
          reasons.push(ruleReason("Age", "met", `Your age is ${age} on the listed cut-off date.`, notice));
        }
      }
    }
  }

  if (!post.requiredQualificationLevels.length && !post.qualificationSummary.trim() && post.minimumPercentage === null) {
    reasons.push(ruleReason("Qualification", "manual_review", "This post has no structured qualification rule yet. Review the official notice.", notice));
  } else if (qualification) {
    reasons.push(qualification);
  }
  if (reasons.length === 0) {
    reasons.push(ruleReason("Eligibility rules", "manual_review", "The official rules need a structured review before this tool can check them.", notice));
  }

  const hasFailure = reasons.some((reason) => reason.result === "not_met");
  const hasManual = ageNeedsReview || reasons.some((reason) => reason.result === "manual_review");
  const hasUnknown = reasons.some((reason) => reason.result === "unknown");
  const hasFutureQualification = !post.allowsPursuing
    && post.requiredQualificationLevels.some((level) => candidate.qualifications.some((qualification) =>
      qualification.level === level
      && (qualification.status === "pursuing" || qualification.status === "awaiting_results")));
  const status: EligibilityStatus = hasFailure
    ? "not_eligible"
    : hasManual
      ? "manual_verification_required"
      : hasFutureQualification
        ? "future_eligibility"
      : hasUnknown
        ? "additional_information_required"
        : "eligible";
  return { status, reasons, evaluatedAt: new Date().toISOString(), disclaimer };
}
