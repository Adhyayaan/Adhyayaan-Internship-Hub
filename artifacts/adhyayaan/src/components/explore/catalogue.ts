import type { Course } from '@workspace/api-client-react';

// Pure: shared with the mobile app (artifacts/mobile/src/shared.ts). No browser or web-UI imports.

/**
 * Central visual configuration for internship disciplines. Keys are the catalogue's `category`
 * values; anything unknown falls back to a neutral navy treatment. `label` is a darker step of the
 * icon colour so small uppercase text stays above 4.5:1 on the pastel background.
 */
export type DisciplineKey = 'tech' | 'education' | 'business' | 'environment' | 'arts' | 'languages' | 'health' | 'science' | 'social' | 'other';

export type DisciplineColors = { key: DisciplineKey; bg: string; icon: string; orbit: string; accent: string; label: string; short: string };

export const DISCIPLINE_COLORS: Record<DisciplineKey, DisciplineColors> = {
  tech: { key: 'tech', bg: '#F0F5F2', icon: '#35796A', orbit: '#B5D3C4', accent: '#FFCE70', label: '#2B6155', short: 'Technology' },
  education: { key: 'education', bg: '#EFEDF8', icon: '#454D98', orbit: '#C4C7E8', accent: '#FFCE70', label: '#3A4185', short: 'Education' },
  business: { key: 'business', bg: '#FAF1DF', icon: '#B38736', orbit: '#E6CEA0', accent: '#20245E', label: '#7A5A1E', short: 'Business' },
  environment: { key: 'environment', bg: '#EAF2F5', icon: '#437E91', orbit: '#B9D7DF', accent: '#FFCE70', label: '#2F6475', short: 'Environment' },
  arts: { key: 'arts', bg: '#F8EAE3', icon: '#B75D43', orbit: '#E5C2B0', accent: '#FFCE70', label: '#8E432E', short: 'Arts & Heritage' },
  languages: { key: 'languages', bg: '#E9F1EC', icon: '#34796A', orbit: '#BED8CA', accent: '#E8B45A', label: '#2B6155', short: 'Languages' },
  health: { key: 'health', bg: '#F8E9EA', icon: '#B85E6B', orbit: '#E6BEC6', accent: '#FFCE70', label: '#8E3F4B', short: 'Health' },
  science: { key: 'science', bg: '#EAF0F9', icon: '#4B6BA5', orbit: '#BDCCE7', accent: '#E8B45A', label: '#3B5689', short: 'Science' },
  social: { key: 'social', bg: '#FAEFDA', icon: '#A57B35', orbit: '#E6CF9E', accent: '#20245E', label: '#73541E', short: 'Social Sciences' },
  other: { key: 'other', bg: '#EFEFF5', icon: '#20245E', orbit: '#C9CBE0', accent: '#FFCE70', label: '#20245E', short: 'Other' },
};

const BY_CATEGORY: Record<string, DisciplineKey> = {
  'technology & data': 'tech',
  education: 'education',
  'business & finance': 'business',
  'environment & geography': 'environment',
  'arts & heritage': 'arts',
  'languages & communication': 'languages',
  'health & wellbeing': 'health',
  'science & laboratory': 'science',
  'social sciences': 'social',
};

export function disciplineColors(category: string): DisciplineColors {
  return DISCIPLINE_COLORS[BY_CATEGORY[category.trim().toLowerCase()] ?? 'other'];
}

/**
 * Catalogue descriptions open with "Build practical skills through <title>." which repeats the
 * card title. Show the rest of the authored description; fall back to the full text otherwise.
 */
export function cardSummary(course: Pick<Course, 'title' | 'description'>) {
  const d = course.description.trim();
  const lead = `build practical skills through ${course.title.trim().toLowerCase()}.`;
  if (d.toLowerCase().startsWith(lead)) {
    const rest = d.slice(lead.length).trim();
    if (rest) return rest;
  }
  return d;
}

/* ---------- Explore filters and sort ---------- */

export const DURATIONS = [
  { k: 'all', l: 'Any length' },
  { k: 'short', l: 'Up to 60 h' },
  { k: 'long', l: 'Over 60 h' },
] as const;
export type Duration = (typeof DURATIONS)[number]['k'];

/** Learning modes are free text ("Online / Hybrid", "Field / Hybrid"); filter on the words they contain. */
export const MODES = [
  { k: 'all', l: 'Any mode' },
  { k: 'online', l: 'Online' },
  { k: 'hybrid', l: 'Hybrid' },
  { k: 'lab', l: 'Lab' },
  { k: 'field', l: 'Field' },
] as const;
export type Mode = (typeof MODES)[number]['k'];

export const SORTS = [
  { k: 'catalogue', l: 'Catalogue order' },
  { k: 'short', l: 'Shortest first' },
  { k: 'long', l: 'Longest first' },
  { k: 'fee', l: 'Lowest fee first' },
  { k: 'title', l: 'Title A–Z' },
] as const;
export type Sort = (typeof SORTS)[number]['k'];

export type CatalogueFilter = { term: string; cat: string; dur: Duration; mode: Mode };

export function filterCourses(courses: Course[], { term, cat, dur, mode }: CatalogueFilter) {
  const t = term.trim().toLowerCase();
  return courses.filter(
    (c) =>
      (cat === 'All' || c.category === cat) &&
      (dur === 'all' || (dur === 'short' ? c.hours <= 60 : c.hours > 60)) &&
      (mode === 'all' || c.mode.toLowerCase().includes(mode)) &&
      (!t || [c.title, c.description, c.category, ...c.disciplines].join(' ').toLowerCase().includes(t)),
  );
}

export function sortCourses(list: Course[], sort: Sort) {
  if (sort === 'catalogue') return list;
  const out = [...list];
  if (sort === 'short') out.sort((a, b) => a.hours - b.hours);
  else if (sort === 'long') out.sort((a, b) => b.hours - a.hours);
  else if (sort === 'fee') out.sort((a, b) => a.price - b.price);
  else out.sort((a, b) => a.title.localeCompare(b.title));
  return out;
}

/** Discipline names with their course counts, A–Z. */
export function categoryCounts(courses: Course[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const c of courses) counts.set(c.category, (counts.get(c.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
