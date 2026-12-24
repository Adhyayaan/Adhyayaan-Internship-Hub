/** Names for the AI usage areas the server records (artifacts/api-server/src/lib/ai-usage.ts, AI_AREAS). */
export const AREA_INFO: Record<string, { label: string; detail: string }> = {
  mentor: { label: 'AI mentor', detail: 'Questions learners ask in the AI studio and coach' },
  adhya: { label: 'Adhya helper', detail: 'The on-page helper that guides learners around the app' },
  'live-review': { label: 'Speaking practice review', detail: 'Feedback written after a live speaking session' },
  'study-teacher': { label: 'Study book teacher', detail: 'Feedback on answers inside a course book' },
  'project-brief': { label: 'Project briefs', detail: 'Project briefs guides generate for their learners' },
  'project-evaluation': { label: 'Project evaluation', detail: 'AI first look at submitted project work' },
  'jobhunt-syllabus': { label: 'JobHunt syllabus', detail: 'Study outlines prepared from exam notices (shared)' },
  'jobhunt-notices': { label: 'JobHunt notice reading', detail: 'Facts read from government job notices (scheduled)' },
  'study-book-generation': { label: 'Study book writing', detail: 'Course books written by the operator script' },
};

export const areaLabel = (area: string) => AREA_INFO[area]?.label ?? area;

export const PLATFORM_ID = 'platform';
export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const periodOf = (search: string): Period => {
  const days = Number(new URLSearchParams(search).get('days'));
  return (PERIODS as readonly number[]).includes(days) ? days as Period : 30;
};

/** Token counts at a glance: 950, 12.4K, 3.2M. */
export const tokens = (value: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

/** Change against the previous period, in whole percent; null when there is nothing to compare with. */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Name to show for a row of the usage report. */
export function personName(row: { userId: string; name: string }) {
  if (row.userId === PLATFORM_ID) return 'Platform tasks';
  return row.name || 'Removed account';
}
