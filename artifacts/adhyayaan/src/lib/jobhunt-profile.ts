import type { CareerProfile, CareerQualification, CareerQualificationLevel, CareerQualificationStatus } from '@workspace/api-client-react';

// Pure rules of the JobHunt career profile, shared by the web page and the mobile app.

export const indiaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export const THIS_YEAR = Number(indiaToday().slice(0, 4));
export function ageOn(dob: string, on = indiaToday()) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = on.split('-').map(Number);
  return y! - by! - (m! < bm! || (m === bm && d! < bd!) ? 1 : 0);
}
export const fmtDate = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
/** Lowest first, the order students think in when choosing a level. */
export const LEVEL_PICK_ORDER: CareerQualificationLevel[] = ['below_class10', 'class10', 'class12', 'iti', 'vocational', 'diploma', 'undergraduate', 'engineering', 'postgraduate', 'teaching', 'professional', 'other'];

export type StepId = 'about' | 'eligibility' | 'qualifications' | 'preferences';
export const STEP_IDS: StepId[] = ['about', 'eligibility', 'qualifications', 'preferences'];
export const STEP_LABELS: Record<StepId, string> = { about: 'About you', eligibility: 'Category and eligibility', qualifications: 'Qualifications', preferences: 'What you want' };
export const asStep = (value: string | null | undefined): StepId => (value === 'eligibility' || value === 'qualifications' || value === 'preferences' ? value : 'about');

/** What is still missing in each step, in plain words. */
export function checklist(profile: CareerProfile) {
  const about = [
    !profile.dateOfBirth && 'date of birth',
    !profile.nationality && 'nationality',
    !profile.residenceState && 'state where you live',
    !profile.domicileState && 'domicile state',
  ].filter(Boolean) as string[];
  const eligibility = [
    !profile.socialCategory && 'category',
    !profile.gender && 'gender',
    profile.pwbd == null && 'disability',
  ].filter(Boolean) as string[];
  const p = profile.preferences;
  const hasPreference = [p.governmentLevels, p.sectors, p.preferredStates, p.jobTypes, p.careerDomains].some((list) => list.length > 0);
  return {
    about: { done: about.length === 0, note: about.length ? `Add your ${about.join(', ')}` : 'All set' },
    eligibility: { done: eligibility.length === 0, note: eligibility.length ? `Add your ${eligibility.join(', ')}` : 'All set' },
    qualifications: {
      done: profile.qualifications.some((q) => q.status === 'completed'),
      note: profile.qualifications.length
        ? `${profile.qualifications.length} added${profile.qualifications.some((q) => q.status === 'completed') ? '' : ' · none completed yet'}`
        : 'Add what you have studied',
    },
    preferences: { done: hasPreference, note: hasPreference ? 'Saved' : 'Choose what interests you' },
  } satisfies Record<StepId, { done: boolean; note: string }>;
}

/** The date of birth rule, as the web form's schema has it; empty is allowed. */
export function dobError(v: string) {
  if (!v) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > indiaToday()) return 'Enter a date in the past.';
  const age = ageOn(v);
  return age < 14 || age > 70 ? 'Check the year: this would make you younger than 14 or older than 70.' : '';
}

export type QualificationValues = {
  level: CareerQualificationLevel; title: string; boardUniversity: string; institution: string; stream: string; specialisation: string;
  status: CareerQualificationStatus; passingYear: string; expectedCompletionDate: string; marksType: 'percentage' | 'cgpa' | 'none';
  percentage: string; cgpa: string; cgpaScale: string; subjects: string[]; recognized: 'yes' | 'no' | 'unsure';
};

export function qualificationValues(q: CareerQualification | null): QualificationValues {
  return {
    level: q?.level ?? 'undergraduate',
    title: q?.title ?? '',
    boardUniversity: q?.boardUniversity ?? '',
    institution: q?.institution ?? '',
    stream: q?.stream ?? '',
    specialisation: q?.specialisation ?? '',
    status: q?.status ?? 'pursuing',
    passingYear: q?.passingYear?.toString() ?? '',
    expectedCompletionDate: q?.expectedCompletionDate?.slice(0, 10) ?? '',
    marksType: q?.percentage != null ? 'percentage' : q?.cgpa != null ? 'cgpa' : 'none',
    percentage: q?.percentage?.toString() ?? '',
    cgpa: q?.cgpa?.toString() ?? '',
    cgpaScale: q?.cgpaScale?.toString() ?? (q ? '' : '10'),
    subjects: q?.subjects ?? [],
    recognized: q?.recognized === true ? 'yes' : q?.recognized === false ? 'no' : 'unsure',
  };
}

/** The request body for a qualification, dropping fields its status does not use. */
export function qualificationPayload(v: QualificationValues) {
  return {
    level: v.level, title: v.title.trim(), boardUniversity: v.boardUniversity.trim() || null, institution: v.institution.trim() || null,
    stream: v.stream.trim() || null, specialisation: v.specialisation.trim() || null, status: v.status,
    passingYear: v.status !== 'pursuing' && v.status !== 'discontinued' && v.passingYear ? Number(v.passingYear) : null,
    expectedCompletionDate: v.status === 'pursuing' || v.status === 'awaiting_results' ? v.expectedCompletionDate || null : null,
    percentage: v.marksType === 'percentage' && v.percentage ? Number(v.percentage) : null,
    cgpa: v.marksType === 'cgpa' && v.cgpa ? Number(v.cgpa) : null,
    cgpaScale: v.marksType === 'cgpa' && v.cgpaScale ? Number(v.cgpaScale) : null,
    subjects: v.subjects, recognized: v.recognized === 'yes' ? true : v.recognized === 'no' ? false : null,
  };
}

const decimalError = (v: string, label: string, min: number, max: number) => {
  const t = v.trim();
  return !t || (/^\d+(\.\d+)?$/.test(t) && Number(t) >= min && Number(t) <= max) ? '' : `Enter ${label} between ${min} and ${max}.`;
};

/**
 * The web form's qualification rules without zod (the mobile app has none), one message per field.
 * Keep in step with qualificationSchema in pages/jobhunt-profile.tsx.
 */
export function qualificationErrors(v: QualificationValues, existing: CareerQualification[], editingId?: string): Partial<Record<keyof QualificationValues, string>> {
  const e: Partial<Record<keyof QualificationValues, string>> = {};
  const title = v.title.trim();
  if (title.length < 2) e.title = 'Add the name of the qualification.';
  else if (title.length > 120) e.title = 'Use at most 120 characters.';
  else if (existing.some((q) => q.id !== editingId && q.level === v.level && q.title.trim().toLowerCase() === title.toLowerCase())) e.title = 'You already added this qualification. Edit that one instead.';
  for (const [k, max] of [['boardUniversity', 160], ['institution', 160], ['stream', 80], ['specialisation', 120]] as const) if (v[k].trim().length > max) e[k] = `Use at most ${max} characters.`;
  const year = Number(v.passingYear.trim());
  const py = v.passingYear.trim();
  if (py && (!/^\d{4}$/.test(py) || year < 1950 || year > THIS_YEAR + 6)) e.passingYear = `Enter a year between 1950 and ${THIS_YEAR + 6}.`;
  else if (v.status === 'completed' && !py) e.passingYear = 'Add the year you passed.';
  else if (v.status === 'completed' && year > THIS_YEAR) e.passingYear = 'A completed qualification cannot be passed in a future year.';
  if (v.expectedCompletionDate && !/^\d{4}-\d{2}-\d{2}$/.test(v.expectedCompletionDate)) e.expectedCompletionDate = 'Write the date as year-month-day, for example 2027-06-30.';
  else if (v.status === 'pursuing' && !v.expectedCompletionDate) e.expectedCompletionDate = 'Add when you expect to finish.';
  const pct = decimalError(v.percentage, 'a percentage', 0, 100), cg = decimalError(v.cgpa, 'a CGPA', 0, 100), sc = decimalError(v.cgpaScale, 'a scale', 1, 100);
  if (pct) e.percentage = pct; if (cg) e.cgpa = cg; if (sc) e.cgpaScale = sc;
  if (v.marksType === 'percentage' && !v.percentage.trim()) e.percentage = 'Add your percentage, or choose "Not known".';
  if (v.marksType === 'cgpa') {
    if (!v.cgpa.trim()) e.cgpa = 'Add your CGPA, or choose "Not known".';
    if (!v.cgpaScale.trim()) e.cgpaScale = 'Add the scale, for example 10.';
    else if (!e.cgpa && !e.cgpaScale && Number(v.cgpa) > Number(v.cgpaScale)) e.cgpa = 'Your CGPA cannot be higher than the scale.';
  }
  if (v.subjects.length > 20) e.subjects = 'Add at most 20 subjects.';
  return e;
}
