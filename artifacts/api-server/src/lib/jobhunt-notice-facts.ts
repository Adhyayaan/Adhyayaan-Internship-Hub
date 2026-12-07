
/**
 * The pure parts of the AI notice reader (lib/jobhunt-notice-reader.ts): the extraction
 * schema and instructions, the checks applied to the model's reply, and page parsing.
 * No database or network here, so they can be unit-tested.
 */

/**
 * Sectors a notice can belong to. The AI notice reader picks one of these, and the career
 * profile offers the same list, so a learner's sector preference can match a notice.
 * Keep in step with SECTORS in artifacts/adhyayaan/src/lib/jobhunt-options.ts.
 */
export const JOBHUNT_SECTORS = [
  "Administration", "Banking and finance", "Defence and armed forces", "Education and teaching",
  "Engineering and technical", "Health and medical", "Judiciary and law", "Police and public safety",
  "Railways and transport", "Agriculture and rural development", "Research and science", "Other",
] as const;
export const QUALIFICATION_LEVELS = ["below_class10", "class10", "class12", "iti", "vocational", "diploma", "undergraduate", "engineering", "postgraduate", "teaching", "professional", "other"] as const;
export const EMPLOYMENT_TYPES = ["Permanent", "Contract", "Temporary", "Apprenticeship", "Not stated"] as const;
export const KINDS = ["recruitment", "corrigendum", "exam_update", "result", "other"] as const;
export const SOCIAL_CATEGORIES = ["general", "ews", "obc", "sc", "st"] as const;
export const GENDERS = ["female", "male", "transgender"] as const;
/**
 * Disability codes used in Indian recruitment notices (RPwD Act 2016 categories a to e).
 * Keep in step with DISABILITY_GROUPS in artifacts/adhyayaan/src/lib/jobhunt-options.ts.
 */
export const PWBD_CODES = ["B", "LV", "D", "HH", "OL", "OA", "BL", "BA", "BH", "BLA", "OLA", "BLOA", "CP", "LC", "DW", "AAV", "MDy", "SD", "SI", "ASD", "ID", "SLD", "MI", "MD"] as const;
const FEE_EXEMPT = ["female", "sc", "st", "pwbd", "ews", "obc", "exServiceman"] as const;

const nullable = (type: string) => ({ type: [type, "null"] });
const byCategory = {
  type: "object",
  additionalProperties: false,
  required: [...SOCIAL_CATEGORIES],
  properties: Object.fromEntries(SOCIAL_CATEGORIES.map((c) => [c, nullable("integer")])),
} as const;
const RULES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["vacanciesByCategory", "openToCategories", "pwbd", "pwbdTypes", "genders", "unmarriedOnly", "domicileState", "languages", "experienceYears", "experienceSummary", "physicalStandards", "maximumAgeByCategory", "ageRelaxation", "feeExempt"],
  properties: {
    vacanciesByCategory: byCategory,
    openToCategories: { type: "array", items: { type: "string", enum: SOCIAL_CATEGORIES } },
    pwbd: { type: ["string", "null"], enum: ["only", "suitable", "not_suitable", null] },
    pwbdTypes: { type: "array", items: { type: "string", enum: PWBD_CODES } },
    genders: { type: "array", items: { type: "string", enum: GENDERS } },
    unmarriedOnly: { type: "boolean" },
    domicileState: nullable("string"),
    languages: { type: "array", items: { type: "string" } },
    experienceYears: nullable("number"),
    experienceSummary: { type: "string" },
    physicalStandards: { type: "string" },
    maximumAgeByCategory: byCategory,
    ageRelaxation: {
      type: "object",
      additionalProperties: false,
      required: ["pwbd", "exServiceman", "governmentEmployee", "women"],
      properties: { pwbd: nullable("integer"), exServiceman: nullable("integer"), governmentEmployee: nullable("integer"), women: nullable("integer") },
    },
    feeExempt: { type: "array", items: { type: "string", enum: FEE_EXEMPT } },
  },
} as const;
const POST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "postCode", "vacancies", "payRange", "employmentType", "locations", "requiredQualificationLevels", "requiredSubjects", "qualificationSummary", "minimumPercentage", "allowsPursuing", "minimumAge", "maximumAge", "ageCutoffDate", "selectionStages", "description", "rules"],
  properties: {
    title: { type: "string" },
    postCode: nullable("string"),
    vacancies: nullable("integer"),
    payRange: nullable("string"),
    employmentType: { type: "string", enum: EMPLOYMENT_TYPES },
    locations: { type: "array", items: { type: "string" } },
    requiredQualificationLevels: { type: "array", items: { type: "string", enum: QUALIFICATION_LEVELS } },
    requiredSubjects: { type: "array", items: { type: "string" } },
    qualificationSummary: { type: "string" },
    minimumPercentage: nullable("number"),
    allowsPursuing: { type: "boolean" },
    minimumAge: nullable("integer"),
    maximumAge: nullable("integer"),
    ageCutoffDate: nullable("string"),
    selectionStages: { type: "array", items: { type: "string" } },
    description: { type: "string" },
    rules: RULES_SCHEMA,
  },
} as const;

export const EXTRACTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "title", "officialNumber", "department", "sector", "publishedAt", "openDate", "closeDate", "applicationFee", "applicationUrl", "posts", "evidence", "confidence", "note"],
  properties: {
    kind: { type: "string", enum: KINDS },
    title: { type: "string" },
    officialNumber: nullable("string"),
    department: nullable("string"),
    sector: { type: "string", enum: JOBHUNT_SECTORS },
    publishedAt: nullable("string"),
    openDate: nullable("string"),
    closeDate: nullable("string"),
    applicationFee: nullable("number"),
    applicationUrl: nullable("string"),
    posts: { type: "array", items: POST_SCHEMA },
    evidence: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["field", "quote"], properties: { field: { type: "string" }, quote: { type: "string" } } },
    },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    note: { type: "string" },
  },
} as const;

export const INSTRUCTIONS = `You read official Indian government recruitment notices and record their facts for students.
Use only what the document states. Never guess, infer from typical practice, or fill gaps from memory: use null, an empty list or "" when the document does not say.
The document may be in English, Hindi, Bengali or another Indian language, or a mix. Always answer in English.

kind:
- recruitment: it invites applications for posts (including contractual engagement, apprenticeship and walk-in interviews).
- corrigendum: it only changes an earlier notice (dates, vacancies, eligibility).
- exam_update: admit cards, exam schedules, interview or document-verification schedules, syllabus.
- result: results, merit lists, selected-candidate lists, answer keys.
- other: anything else (tenders, circulars, menus, notices unrelated to recruitment).
For anything other than recruitment, still fill title, officialNumber, dates and evidence where stated, and leave posts empty.

Fields:
- title: short and clear for a student, e.g. "Assistant Engineer (Civil) recruitment 2026" or "Clerkship Examination 2026". At most 120 characters. No advertisement number in the title.
- officialNumber: the advertisement or notification number exactly as printed, e.g. "Advt. No. 07/2026".
- Dates: YYYY-MM-DD. Indian notices write DD/MM/YYYY or DD.MM.YYYY. openDate is when online or offline applications start; closeDate is the last date to submit the application (not the fee-payment or printout date); publishedAt is the notice's own date.
- applicationFee: the fee for the General or Unreserved category in rupees. 0 if the notice says there is no fee.
- applicationUrl: the official HTTPS address where candidates apply, only if printed in the document.
- sector: the best fit from the list.
- posts: one entry per distinct post (up to 15; for more, keep the 15 with the most vacancies).
  - vacancies: the total for the post across categories.
  - requiredQualificationLevels: every minimum qualification the notice accepts. class10 = Madhyamik, SSC, matriculation; class12 = Higher Secondary, HSC, Intermediate, 10+2; iti = ITI or NCVT/SCVT trade certificate; diploma = polytechnic diploma; undergraduate = any bachelor's degree; engineering = B.E. or B.Tech; postgraduate = master's degree, M.Phil or Ph.D.; teaching = B.Ed., D.El.Ed., TET; professional = CA, CS, CMA, LLB, MBBS, nursing and other professional registrations. If any bachelor's degree is accepted, list both undergraduate and engineering.
  - requiredSubjects: the disciplines or subjects the qualification must be in, any one of which is accepted, in short plain words (e.g. ["Microbiology", "Bacteriology"], ["Civil Engineering"], ["Mathematics", "Statistics"]). Empty when a degree in any discipline is accepted.
  - qualificationSummary: the essential qualification in one or two plain sentences, close to the notice's wording.
  - minimumPercentage: only if the notice sets minimum marks for the General category.
  - allowsPursuing: true only if the notice clearly lets final-year, appearing or result-awaited candidates apply.
  - minimumAge: the lower age limit (e.g. 18 or 21); null if the notice gives none. Never put a category's upper limit here.
  - maximumAge: the upper age limit for the General or Unreserved category, before any relaxation; null if the notice gives none for General. ageCutoffDate: the date on which age is counted (often the closing date).
  - selectionStages: e.g. ["Written examination", "Interview"].
  - description: one or two plain sentences on the work, only if the notice describes it; otherwise "".
  - rules: who may apply, for this post. Fill only from the document (general instructions that apply to all posts count). Categories: general = UR/Unreserved, ews, obc, sc, st.
    - vacanciesByCategory: vacancies per category as printed; null for a category the notice does not list.
    - openToCategories: only when the post is open to some categories alone, e.g. it lists vacancies only for OBC and SC and none for UR or general, or says "reserved for ST". Unreserved (UR) vacancies are open to every category, so if there is any UR vacancy, or the breakdown is not given, use [].
    - pwbd: "only" when the vacancies are exclusively for Persons with Benchmark Disabilities (a special recruitment drive or PwBD backlog with no other vacancies). "suitable" when the notice says the post is identified suitable for PwBD, lists the disability types that may apply, or says "the post is not reserved but only suitable for PwBD candidates" (that wording means PwBD with the listed disabilities may also apply, NOT that only PwBD may apply). "not_suitable" when it says the post is not suitable for PwBD. null when the notice does not say.
    - pwbdTypes: codes of the disability types marked suitable (Yes) for the post: B blind, LV low vision, D deaf, HH hard of hearing, OL one leg, OA one arm, BL both legs, BA both arms, BH stiff back and hips, BLA both legs and arms, OLA one leg and one arm, BLOA both legs and one arm, CP cerebral palsy, LC leprosy cured, DW dwarfism, AAV acid attack victim, MDy muscular dystrophy, SD spinal deformity, SI spinal injury, ASD autism, ID intellectual disability, SLD specific learning disability, MI mental illness, MD multiple disabilities. Empty when not listed.
    - genders: only when the post is for one gender, e.g. ["female"] for women-only posts. [] when open to all.
    - unmarriedOnly: true only if the notice says candidates must be unmarried.
    - domicileState: the state, only if applicants must be domiciled in or permanent residents of it.
    - languages: languages the candidate must read, write or speak, only if required (e.g. ["Bengali", "Nepali"] when one of them is required).
    - experienceYears / experienceSummary: minimum essential experience in years and what kind, as in the notice. null and "" if none is essential (desirable experience does not count).
    - physicalStandards: height, chest, eyesight or fitness-test requirements in one short sentence; "" if none.
    - maximumAgeByCategory: the upper age limit for each category after its relaxation, as printed (e.g. "40 years for UR, 43 for OBC, 45 for SC" gives general 40, obc 43, sc 45), or computed from a stated relaxation ("relaxable by 5 years for SC/ST" with a limit of 30 gives sc 35, st 35). null for a category the notice does not cover.
    - ageRelaxation: further years added on top of the category limit for PwBD, ex-servicemen, government employees and women (or widows and divorced women), only if stated. These and feeExempt are often in a general instructions section near the end of the notice; read it.
    - feeExempt: who pays no fee (female, sc, st, pwbd, ews, obc, exServiceman), only if stated.
- evidence: short exact quotes (under 200 characters each) copied from the document that support closeDate, openDate, applicationFee and each post's vacancies, qualification, age limits and rules (reservation, PwBD, gender, domicile, experience). Use field names like "closeDate", "applicationFee", "posts[0].vacancies", "posts[0].qualification", "posts[0].age", "posts[0].reservation", "posts[0].pwbd", "posts[0].experience".
- confidence: high when the document was clearly readable and the key facts were found; medium when some facts are missing or unclear; low when the document was hard to read or only partly about recruitment.
- note: one plain sentence on anything a student must check in the notice itself (for example, category-wise relaxations or missing dates). "" if nothing.`;

export type Extraction = {
  kind: (typeof KINDS)[number];
  title: string;
  officialNumber: string | null;
  department: string | null;
  sector: string;
  publishedAt: string | null;
  openDate: string | null;
  closeDate: string | null;
  applicationFee: number | null;
  applicationUrl: string | null;
  posts: Array<{
    title: string; postCode: string | null; vacancies: number | null; payRange: string | null;
    employmentType: string; locations: string[]; requiredQualificationLevels: string[]; requiredSubjects: string[];
    qualificationSummary: string; minimumPercentage: number | null; allowsPursuing: boolean;
    minimumAge: number | null; maximumAge: number | null; ageCutoffDate: string | null;
    selectionStages: string[]; description: string;
    rules: CheckedRules;
  }>;
  evidence: Array<{ field: string; quote: string }>;
  confidence: "high" | "medium" | "low";
  note: string;
};

type Category = (typeof SOCIAL_CATEGORIES)[number];
export type CheckedRules = {
  vacanciesByCategory: Partial<Record<Category, number | null>>;
  openToCategories: Category[];
  pwbd: "only" | "suitable" | "not_suitable" | null;
  pwbdTypes: string[];
  genders: Array<(typeof GENDERS)[number]>;
  unmarriedOnly: boolean;
  domicileState: string | null;
  languages: string[];
  experienceYears: number | null;
  experienceSummary: string;
  physicalStandards: string;
  maximumAgeByCategory: Partial<Record<Category, number | null>>;
  ageRelaxation: { pwbd: number | null; exServiceman: number | null; governmentEmployee: number | null; women: number | null };
  feeExempt: string[];
};

// ---------- Checking what the model returned ----------

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const cleanOrNull = (value: unknown, max: number) => clean(value, max) || null;
const strings = (value: unknown, maxItems: number, maxLength: number) =>
  Array.isArray(value) ? [...new Set(value.map((item) => clean(item, maxLength)).filter(Boolean))].slice(0, maxItems) : [];

/** A real calendar date between 2000 and 2100, else null. */
export function checkedDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2100 ? value : null;
}

const numberIn = (value: unknown, min: number, max: number, integer = false) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)) ? value : null;

function checkedUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]) =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is T => allowed.includes(item as T)))] : [];

/** Post rules with only values that make sense. Exported for tests. */
export function checkRules(raw: unknown, minimumAge: number | null, vacancies: number | null = null): CheckedRules {
  const r = (raw ?? {}) as Record<string, unknown>;
  const counts = (value: unknown, min: number, max: number) => {
    const o = (value ?? {}) as Record<string, unknown>;
    return Object.fromEntries(SOCIAL_CATEGORIES.map((c) => [c, numberIn(o[c], min, max, true)])) as CheckedRules["vacanciesByCategory"];
  };
  const vacanciesByCategory = counts(r.vacanciesByCategory, 0, 500_000);
  let openToCategories = oneOf(r.openToCategories, SOCIAL_CATEGORIES);
  // Every category may apply against unreserved vacancies, so a restriction that leaves general out but
  // has general vacancies, or that names every category, is no restriction.
  if ((vacanciesByCategory.general ?? 0) > 0 || openToCategories.length === SOCIAL_CATEGORIES.length) openToCategories = [];
  // A complete breakdown with no general vacancy means only the listed categories may apply.
  const listed = SOCIAL_CATEGORIES.filter((c) => (vacanciesByCategory[c] ?? 0) > 0);
  const counted = listed.reduce((sum, c) => sum + (vacanciesByCategory[c] ?? 0), 0);
  if (!openToCategories.length && listed.length && !listed.includes("general") && vacancies != null && counted === vacancies) openToCategories = listed;
  const maximumAgeByCategory = counts(r.maximumAgeByCategory, 14, 70);
  if (minimumAge !== null) for (const c of SOCIAL_CATEGORIES) if ((maximumAgeByCategory[c] ?? 99) < minimumAge) maximumAgeByCategory[c] = null;
  const relax = (r.ageRelaxation ?? {}) as Record<string, unknown>;
  const pwbd = r.pwbd === "only" || r.pwbd === "suitable" || r.pwbd === "not_suitable" ? r.pwbd : null;
  const genders = oneOf(r.genders, GENDERS);
  return {
    vacanciesByCategory,
    openToCategories,
    pwbd,
    pwbdTypes: pwbd === "not_suitable" ? [] : oneOf(r.pwbdTypes, PWBD_CODES),
    genders: genders.length === GENDERS.length ? [] : genders,
    unmarriedOnly: r.unmarriedOnly === true,
    domicileState: cleanOrNull(r.domicileState, 80),
    languages: strings(r.languages, 8, 40),
    experienceYears: numberIn(r.experienceYears, 0, 40),
    experienceSummary: clean(r.experienceSummary, 400),
    physicalStandards: clean(r.physicalStandards, 400),
    maximumAgeByCategory,
    ageRelaxation: {
      pwbd: numberIn(relax.pwbd, 0, 20, true),
      exServiceman: numberIn(relax.exServiceman, 0, 20, true),
      governmentEmployee: numberIn(relax.governmentEmployee, 0, 20, true),
      women: numberIn(relax.women, 0, 20, true),
    },
    feeExempt: oneOf(r.feeExempt, FEE_EXEMPT),
  };
}

/** Keeps only values that make sense; drops or blanks the rest. Exported for tests. */
export function checkExtraction(raw: unknown): Extraction {
  const o = (raw ?? {}) as Record<string, unknown>;
  const kind = KINDS.includes(o.kind as never) ? (o.kind as Extraction["kind"]) : "other";
  let openDate = checkedDate(o.openDate);
  let closeDate = checkedDate(o.closeDate);
  if (openDate && closeDate && closeDate < openDate) { openDate = null; closeDate = null; }
  const posts = (Array.isArray(o.posts) ? o.posts : []).slice(0, 15).map((p) => {
    const post = (p ?? {}) as Record<string, unknown>;
    let minimumAge = numberIn(post.minimumAge, 14, 70, true);
    let maximumAge = numberIn(post.maximumAge, 14, 70, true);
    if (minimumAge !== null && maximumAge !== null && minimumAge > maximumAge) { minimumAge = null; maximumAge = null; }
    const levels = strings(post.requiredQualificationLevels, 12, 30).filter((level) => QUALIFICATION_LEVELS.includes(level as never));
    const vacancies = numberIn(post.vacancies, 0, 500_000, true);
    const rules = checkRules(post.rules, null, vacancies);
    // Category upper limits sometimes land in minimumAge/maximumAge; the per-category limits are the record.
    const categoryLimits = Object.values(rules.maximumAgeByCategory).filter((v): v is number => v != null);
    if (minimumAge !== null && categoryLimits.includes(minimumAge)) minimumAge = null;
    if (rules.maximumAgeByCategory.general != null) maximumAge = rules.maximumAgeByCategory.general;
    else if (maximumAge !== null && categoryLimits.length && categoryLimits.includes(maximumAge)) maximumAge = null;
    if (minimumAge !== null) for (const c of SOCIAL_CATEGORIES) if ((rules.maximumAgeByCategory[c] ?? 99) < minimumAge) rules.maximumAgeByCategory[c] = null;
    return {
      title: clean(post.title, 200),
      postCode: cleanOrNull(post.postCode, 60),
      vacancies,
      payRange: cleanOrNull(post.payRange, 160),
      employmentType: EMPLOYMENT_TYPES.includes(post.employmentType as never) ? String(post.employmentType) : "Not stated",
      locations: strings(post.locations, 12, 80),
      requiredQualificationLevels: levels,
      requiredSubjects: strings(post.requiredSubjects, 12, 80),
      qualificationSummary: clean(post.qualificationSummary, 600),
      minimumPercentage: numberIn(post.minimumPercentage, 0, 100),
      allowsPursuing: post.allowsPursuing === true,
      minimumAge,
      maximumAge,
      ageCutoffDate: minimumAge !== null || maximumAge !== null || categoryLimits.length ? checkedDate(post.ageCutoffDate) : null,
      selectionStages: strings(post.selectionStages, 8, 80),
      description: clean(post.description, 600),
      rules,
    };
  }).filter((post) => post.title);
  return {
    kind,
    title: clean(o.title, 160),
    officialNumber: cleanOrNull(o.officialNumber, 80),
    department: cleanOrNull(o.department, 160),
    sector: JOBHUNT_SECTORS.includes(o.sector as never) ? String(o.sector) : "Other",
    publishedAt: checkedDate(o.publishedAt),
    openDate,
    closeDate,
    applicationFee: numberIn(o.applicationFee, 0, 100_000),
    applicationUrl: checkedUrl(o.applicationUrl),
    posts: kind === "recruitment" ? posts : [],
    evidence: (Array.isArray(o.evidence) ? o.evidence : []).slice(0, 30).map((e) => {
      const item = (e ?? {}) as Record<string, unknown>;
      return { field: clean(item.field, 60), quote: clean(item.quote, 300) };
    }).filter((e) => e.field && e.quote),
    confidence: o.confidence === "high" || o.confidence === "medium" ? o.confidence : "low",
    note: clean(o.note, 400),
  };
}

/** Stage from dates, as of today in India. */
export function lifecycleFromDates(openDate: string | null, closeDate: string | null, today: string) {
  if (closeDate && closeDate < today) return "closed" as const;
  if (openDate && openDate > today) return "upcoming" as const;
  if (closeDate) return "open" as const;
  return "unknown" as const;
}
