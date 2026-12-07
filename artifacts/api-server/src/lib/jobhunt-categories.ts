import type { CareerQualification } from "@workspace/db";

export const careerCategoryCatalog = [
  { code: "C01", title: "Foundation", description: "Below Madhyamik or equivalent" },
  { code: "C02", title: "Secondary", description: "Madhyamik or Class 10" },
  { code: "C03", title: "Higher Secondary", description: "Class 12 or equivalent" },
  { code: "C04", title: "Vocational and ITI", description: "Recognised vocational or ITI qualification" },
  { code: "C05", title: "Diploma and Technical", description: "Recognised diploma qualification" },
  { code: "C06", title: "General Graduate", description: "Recognised undergraduate qualification" },
  { code: "C07", title: "Engineering and Technology", description: "Engineering or technology qualification" },
  { code: "C08", title: "Advanced Academic and Research", description: "Postgraduate, PhD or research qualification" },
  { code: "C09", title: "Teaching and Education", description: "Recognised teaching qualification" },
  { code: "C10", title: "Professional and Specialist", description: "Recognised professional qualification" },
] as const;

type CategoryCode = typeof careerCategoryCatalog[number]["code"];

const levelCategories: Record<string, CategoryCode[]> = {
  below_class10: ["C01"],
  class10: ["C02"],
  class12: ["C03"],
  iti: ["C04"],
  vocational: ["C04"],
  diploma: ["C05"],
  undergraduate: ["C06"],
  engineering: ["C06", "C07"],
  postgraduate: ["C08"],
  teaching: ["C09"],
  professional: ["C10"],
};

export function categoriesForQualifications(qualifications: CareerQualification[]) {
  const earned = new Set<CategoryCode>();
  for (const qualification of qualifications) {
    if (qualification.status !== "completed" || qualification.recognized === false) continue;
    for (const code of levelCategories[qualification.level] ?? []) earned.add(code);
  }
  return careerCategoryCatalog.filter((category) => earned.has(category.code));
}

export function profileCompleteness(input: {
  dateOfBirth: string | null;
  nationality: string | null;
  residenceState: string | null;
  domicileState: string | null;
  socialCategory?: string | null;
  gender?: string | null;
  pwbd?: boolean | null;
  qualifications: CareerQualification[];
  preferenceCount: number;
}) {
  let score = 0;
  if (input.dateOfBirth) score += 10;
  if (input.nationality) score += 5;
  if (input.residenceState) score += 5;
  if (input.domicileState) score += 5;
  // Category, gender and disability decide who may apply to many posts.
  if (input.socialCategory) score += 10;
  if (input.gender) score += 5;
  if (input.pwbd != null) score += 5;
  if (input.qualifications.some((qualification) => qualification.status === "completed")) score += 40;
  else if (input.qualifications.length) score += 20;
  if (input.preferenceCount > 0) score += 15;
  return score;
}

/** Categories a post is open to, from the qualification levels its notice asks for. */
export function categoriesForLevels(levels: string[]) {
  const codes = new Set<CategoryCode>();
  for (const level of levels) for (const code of levelCategories[level] ?? []) codes.add(code);
  return careerCategoryCatalog.filter((category) => codes.has(category.code)).map((category) => category.code);
}
