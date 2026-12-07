/**
 * How well a notice fits a learner, out of 100. Four parts, each measured against the notice:
 *  - Can you apply (45): the eligibility rules, weighted rule by rule. For a notice whose rules
 *    have not been read yet, an estimate from the post title (e.g. "Junior Engineer" needs a
 *    diploma or engineering degree).
 *  - Relevance (30): the learner's field (qualification subjects, experience, interests) against
 *    the notice's field.
 *  - Preferences (15): sector, government level, state and kind of job.
 *  - Timing (10): days left to apply.
 * Notices that are updates rather than vacancies score low, and once applications have closed
 * the score is halved, so notices a learner can still act on come first.
 * Pure, so it can be unit-tested.
 */

export type MatchQualification = { level: string; title: string; stream?: string | null; specialisation?: string | null; subjects?: string[]; status: string };
export type MatchInput = {
  job: {
    title: string; text: string; sector: string; governmentLevel: string; state: string | null; locations: string[];
    employmentType: string; lifecycle: string; closeDate: string | null;
  };
  eligibility: { status: string; reasons: Array<{ label: string; result: string }> };
  candidate: { qualifications: MatchQualification[]; experienceAreas: string[] };
  preferences: { governmentLevels: string[]; sectors: string[]; preferredStates: string[]; jobTypes: string[]; careerDomains: string[] };
  home: { residenceState: string | null; domicileState: string | null };
  /** YYYY-MM-DD in India, for days left to apply. */
  today: string;
};
export type Match = {
  score: number;
  label: "Excellent match" | "Good match" | "Fair match" | "Low match" | "Not eligible";
  highlights: string[];
  /** False when the notice's rules have not been read, so the score is an estimate. */
  checked: boolean;
};

const lower = (s: string) => s.toLocaleLowerCase("en-IN");
const same = (a: string, b: string) => lower(a.trim()) === lower(b.trim());
const includes = (options: string[], value: string | null | undefined) => Boolean(value && options.some((option) => same(option, value)));

/** Fields of work, and words that show a qualification or a notice belongs to them. */
const FIELDS: Array<{ id: string; name: string; words: RegExp }> = [
  { id: "computer", name: "computers and IT", words: /\b(computer|software|programm|information technology|i\.t\.|data (entry|analyst|scien)|systems? (analyst|admin|manager)|network|developer|cyber|digital|mis|bca|mca|coding)/ },
  { id: "civil", name: "civil engineering", words: /\b(civil engineer|civil\)|construction|structural|surveyor|road|building|draughts?man|architect)/ },
  { id: "electrical", name: "electrical engineering", words: /\b(electrical|electrician|electricity|power|wireman|lineman)/ },
  { id: "mechanical", name: "mechanical engineering", words: /\b(mechanical|mechanic|machinist|fitter|automobile|workshop|turner|welder)/ },
  { id: "electronics", name: "electronics", words: /\b(electronic|telecom|communication engineering|instrumentation)/ },
  { id: "medicine", name: "medicine", words: /\b(medical officer|medicine|mbbs|md|m\.d\.|doctor|physician|surgeon|specialist|microbiolog|bacteriolog|patholog|radio|anaesthe|paediatric|gynae|dental|bds|ayush|homoeopath|ayurved)/ },
  { id: "nursing", name: "nursing", words: /\b(nurs|gnm|anm|midwife)/ },
  { id: "pharmacy", name: "pharmacy", words: /\b(pharmac)/ },
  { id: "health", name: "health services", words: /\b(health|laboratory technician|lab technician|radiographer|physiotherap|paramedic|sanitary|ophthalmic)/ },
  { id: "teaching", name: "teaching", words: /\b(teacher|teaching|lecturer|professor|faculty|b\.?ed|d\.?el\.?ed|tet|pgt|tgt|prt|school|education)/ },
  { id: "law", name: "law", words: /\b(law|legal|judicial|judge|advocate|prosecutor|llb|ll\.b)/ },
  { id: "accounts", name: "accounts and finance", words: /\b(account|audit|finance|financial|commerce|b\.?com|m\.?com|tax|treasury|chartered|bank)/ },
  { id: "agriculture", name: "agriculture", words: /\b(agricultur|horticultur|veterinar|fisher|forest|animal husbandry|soil|agronom|dairy)/ },
  // "Computer Science", "Political Science" and "Arts and Science College" are not the natural sciences.
  { id: "science", name: "science and research", words: /\b((?<!(computer|political|social|library|arts and|arts &|data) )scien|chemist|physic(?!al)|biolog|botan|zoolog|research|laborator|geolog|biotech)/ },
  { id: "statistics", name: "statistics and economics", words: /\b(statistic|mathemat|economi|actuar)/ },
  { id: "police", name: "police and security", words: /\b(police|constable|sub.?inspector|security|guard|armed|army|navy|air force|defence|fireman|fire service|warder|jail)/ },
  { id: "library", name: "library science", words: /\b(librar)/ },
  { id: "language", name: "languages and media", words: /\b(translat|interpret|hindi officer|rajbhasha|journalis|media|editor|english|bengali|literature)/ },
];
/** Fields that need no particular subject of study: anyone with the level may apply. */
const OPEN_FIELDS = new Set(["police", "language"]);
/** Posts open to any graduate or school leaver: clerical and general administration. */
const GENERAL_WORK = /\b(clerk|assistant|ldc|udc|lower division|upper division|data entry|typist|steno|office|administrat|civil service|officer|multi.?tasking|mts|peon|attendant|group [cd]|section officer|inspector)\b/;

/** Words in a title that show it is an update about an earlier recruitment, not a vacancy. */
const NOT_A_VACANCY = /\b(admit card|e-?admit|results?|answer keys?|merit list|select(ed|ion) list|interview (schedule|list|date|programme)|schedule of|exam(ination)? (date|schedule|programme|city)|syllabus|corrigendum|addendum|call letter|documents? verification|(tentative )?programme (of|for)|speed test|skill test|typing test|physical (efficiency|standard|measurement) test|cut.?off|provisional list|rejected|shortlist(ed)?|marks of|score ?card|venue|postpone(d|ment)?|cancell?ation|tender|quotation)\b/;

/** Qualification levels a post title usually needs, for notices not yet read. Most specific first. */
const TITLE_LEVELS: Array<[RegExp, string[]]> = [
  [/\b(assistant professor|associate professor|professor|lecturer|pgt|post graduate teacher|scientist|research (officer|associate|fellow)|scientific officer|librarian)/, ["postgraduate"]],
  [/\b(medical officer|specialist|surgeon|physician)/, ["professional", "postgraduate"]],
  [/\b(judge|judicial|law officer|legal (officer|assistant)|prosecutor)/, ["professional"]],
  [/\b(assistant engineer|executive engineer|ae)\b/, ["engineering"]],
  [/\b(programmer|system(s)? analyst|software|it (officer|assistant)|data (analyst|scientist)|network (engineer|administrator))/, ["engineering", "undergraduate", "postgraduate", "diploma"]],
  [/\b(junior engineer|je|sub.?engineer)\b/, ["diploma", "engineering"]],
  [/\b(staff nurse|nursing officer|nurse|gnm|anm)\b/, ["professional", "diploma"]],
  [/\b(pharmacist)/, ["diploma", "professional"]],
  [/\b(tgt|graduate teacher|assistant teacher|teacher)/, ["undergraduate", "teaching"]],
  [/\b(apprentice)/, ["iti", "diploma", "engineering", "undergraduate"]],
  [/\b(technician|electrician|fitter|wireman|operator|mechanic|welder)/, ["iti", "diploma"]],
  [/\b(constable|home guard|multi.?tasking|mts|peon|group d|attendant|helper|chowkidar|sweeper|cook|driver)\b/, ["class10", "class12"]],
  [/\b(clerk|ldc|lower division|data entry|typist|stenographer)\b/, ["class12"]],
  [/\b(udc|upper division|assistant section officer|accountant|auditor|inspector|officer|probationary)\b/, ["undergraduate", "engineering", "postgraduate"]],
];
/** Rough height of each level, to spot posts far below what a learner has studied. */
const LEVEL_RANK: Record<string, number> = { below_class10: 0, class10: 1, class12: 2, iti: 2, vocational: 2, diploma: 3, undergraduate: 4, engineering: 4, teaching: 4, professional: 4, postgraduate: 5 };
const IMPLIES: Record<string, string[]> = {
  class12: ["class10"], iti: ["class10"], vocational: ["class10"], diploma: ["class10"],
  undergraduate: ["class12", "class10"], engineering: ["undergraduate", "class12", "class10"],
  postgraduate: ["undergraduate", "class12", "class10"], teaching: ["class12", "class10"], professional: ["class12", "class10"],
};

/** Levels a learner holds (completed, or shown by a higher completed one), and levels still in progress. */
function levelsHeld(qualifications: MatchQualification[]) {
  const held = new Set<string>();
  const studying = new Set<string>();
  for (const q of qualifications) {
    if (q.status === "completed") { held.add(q.level); for (const l of IMPLIES[q.level] ?? []) held.add(l); }
    else if (q.status === "pursuing" || q.status === "awaiting_results") studying.add(q.level);
  }
  return { held, studying };
}

const fieldsIn = (text: string) => new Set(FIELDS.filter((f) => f.words.test(text)).map((f) => f.id));

/** Weight of each eligibility rule in "can you apply"; rules that decide who may apply carry more. */
const RULE_WEIGHT: Record<string, number> = { Qualification: 4, Category: 3, "Disability (PwBD)": 3, Gender: 3, Domicile: 3, Age: 2, Experience: 2, Language: 1, "Marital status": 1 };
const RESULT_VALUE: Record<string, number> = { met: 1, unknown: 0.55, manual_review: 0.45, not_met: 0 };

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function matchScore({ job, eligibility, candidate, preferences, home, today }: MatchInput): Match {
  const highlights: string[] = [];
  const unchecked = eligibility.reasons.length === 1 && eligibility.reasons[0]!.label === "Eligibility rules";
  const title = lower(job.title);
  const text = lower(`${job.title} ${job.text}`);
  const { held, studying } = levelsHeld(candidate.qualifications);
  const hasProfile = candidate.qualifications.length > 0;

  // ---- Can you apply (45) ----
  let apply: number;
  let notVacancy = false;
  if (!unchecked) {
    let total = 0, got = 0;
    for (const r of eligibility.reasons) {
      const w = RULE_WEIGHT[r.label] ?? 1;
      total += w; got += w * (RESULT_VALUE[r.result] ?? 0.45);
    }
    apply = total ? 45 * (got / total) : 20;
    const unknowns = eligibility.reasons.filter((r) => r.result === "unknown").length;
    if (eligibility.status === "eligible") highlights.push("You meet the checked rules");
    else if (eligibility.status === "additional_information_required") highlights.push(`Add ${unknowns} ${unknowns === 1 ? "detail" : "details"} to your profile to confirm`);
    else if (eligibility.status === "future_eligibility") highlights.push("Eligible once your course is complete");
    else if (eligibility.status !== "not_eligible") highlights.push("Check some rules in the notice");
  } else if (NOT_A_VACANCY.test(title)) {
    notVacancy = true;
    apply = 4;
    highlights.push("Looks like an update, not a vacancy");
  } else {
    const levels = TITLE_LEVELS.find(([pattern]) => pattern.test(title))?.[1] ?? null;
    if (!levels || !hasProfile) apply = 16;
    else if (levels.some((l) => held.has(l))) {
      // Eligible, but a post two or more levels below what the learner studied is a weaker match.
      const highest = Math.max(...[...held].map((l) => LEVEL_RANK[l] ?? 0));
      const needs = Math.max(...levels.map((l) => LEVEL_RANK[l] ?? 0));
      apply = highest - needs >= 2 ? 22 : 30;
      highlights.push(highest - needs >= 2 ? "You meet the usual qualification, with room to spare" : "Your qualification likely fits this post");
    }
    else if (levels.some((l) => studying.has(l))) { apply = 18; highlights.push("May fit once your course is complete"); }
    else { apply = 6; highlights.push("Usually needs a qualification you have not added"); }
  }

  // ---- Relevance to your background (30) ----
  const mine = fieldsIn(lower([
    ...candidate.qualifications.flatMap((q) => [q.title, q.stream ?? "", q.specialisation ?? "", ...(q.subjects ?? [])]),
    ...candidate.experienceAreas, ...preferences.careerDomains,
  ].join(" ")));
  const theirs = fieldsIn(text);
  const shared = [...theirs].filter((id) => mine.has(id));
  let relevance: number;
  if (shared.length) {
    relevance = Math.min(30, 24 + 3 * shared.length);
    highlights.push(`Fits your field: ${FIELDS.find((f) => f.id === shared[0])!.name}`);
  } else if (![...theirs].some((id) => !OPEN_FIELDS.has(id)) || (!theirs.size && GENERAL_WORK.test(title))) relevance = 15;
  else if (!mine.size) relevance = 12;
  else relevance = 4;
  if (notVacancy) relevance = Math.min(relevance, 8);

  // ---- Preferences (15) ----
  let fit = 0;
  if (!preferences.sectors.length) fit += 2.5;
  else if (includes(preferences.sectors, job.sector)) { fit += 5; highlights.push(`In your sector: ${job.sector}`); }
  if (!preferences.governmentLevels.length) fit += 1.5;
  else if (includes(preferences.governmentLevels, job.governmentLevel)) fit += 3;
  const central = job.governmentLevel === "Central" || !job.state;
  const places = [job.state, ...job.locations].filter((p): p is string => Boolean(p));
  const homes = [home.residenceState, home.domicileState].filter((s): s is string => Boolean(s));
  if (!central) {
    if (preferences.preferredStates.length ? includes(preferences.preferredStates, job.state) : includes(homes, job.state)) { fit += 5; highlights.push(`In ${job.state}`); }
    else if (!preferences.preferredStates.length && !homes.length) fit += 2.5;
  } else if (preferences.preferredStates.length && places.some((p) => includes(preferences.preferredStates, p))) {
    fit += 5; highlights.push("Central post with a posting in your state");
  } else fit += 3;
  if (preferences.jobTypes.some((t) => same(t, "Any")) || includes(preferences.jobTypes, job.employmentType)) fit += 2;
  else if (!preferences.jobTypes.length || same(job.employmentType, "Not stated")) fit += 1;

  // ---- Timing (10) ----
  let timing = 0;
  if (job.lifecycle === "open") {
    const left = job.closeDate ? daysBetween(today, job.closeDate) : null;
    timing = left == null ? 7 : left >= 14 ? 10 : left >= 7 ? 9 : left >= 3 ? 8 : 6;
    highlights.push(left == null ? "Applications open" : left <= 0 ? "Closes today" : `Open · ${left} ${left === 1 ? "day" : "days"} left`);
  } else if (job.lifecycle === "upcoming") { timing = 8; highlights.push("Opens soon"); }
  else if (job.lifecycle === "unknown") timing = 4;
  const actionable = ["open", "upcoming", "unknown"].includes(job.lifecycle);
  if (!actionable) highlights.unshift("Applications closed");

  if (eligibility.status === "not_eligible") {
    const failed = eligibility.reasons.filter((r) => r.result === "not_met").map((r) => lower(r.label));
    return { score: Math.round(((relevance + fit + timing) / 55) * 15), label: "Not eligible", highlights: [`Does not meet: ${failed.join(", ")}`], checked: true };
  }
  if (unchecked) highlights.unshift("Estimated: the notice has not been read yet");
  // An update (admit card, result) is not something to apply for: it never outranks a vacancy.
  const total = (apply + relevance + fit + timing) * (actionable ? 1 : 0.5);
  const score = Math.max(0, Math.min(notVacancy ? 20 : 100, Math.round(total)));
  const label = score >= 80 ? "Excellent match" : score >= 65 ? "Good match" : score >= 45 ? "Fair match" : "Low match";
  return { score, label, highlights: highlights.slice(0, 4), checked: !unchecked };
}
