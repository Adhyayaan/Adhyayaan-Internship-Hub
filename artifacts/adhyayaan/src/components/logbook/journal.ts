/**
 * Pure calculations for the Learning Journal. Inputs are the learner's complete log list
 * (GET /api/logs is not paginated), so these totals are account-level.
 */
export type JournalLog = { id: string; date: string; hours: number; enrollmentId: string };

/** The learner's local calendar date, as the logbook form has always used. */
export const localToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Hours exactly as logged (quarter hours), without trailing zeros: 0.75, 2, 26.5. */
export const fmtHours = (n: number) => String(Math.round(n * 100) / 100);

const DAY_MS = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

function dayNumber(key: string) {
  const ms = Date.parse(`${key}T00:00:00Z`);
  return Number.isNaN(ms) ? null : Math.floor(ms / DAY_MS);
}

export function shiftDay(key: string, days: number) {
  const n = dayNumber(key);
  return n === null ? key : new Date((n + days) * DAY_MS).toISOString().slice(0, 10);
}

/** Hours logged, number of entries and distinct dates with at least one entry. */
export function journalSummary(logs: Pick<JournalLog, 'date' | 'hours'>[]) {
  const days = new Set<string>();
  let hours = 0;
  for (const l of logs) { hours += l.hours; days.add(l.date); }
  return { hours: round2(hours), entries: logs.length, activeDays: days.size };
}

/** Most recent first; entries on the same date keep their server order. */
export function sortNewestFirst<T extends { date: string }>(logs: T[]) {
  return logs.map((l, i) => ({ l, i })).sort((a, b) => b.l.date.localeCompare(a.l.date) || a.i - b.i).map((x) => x.l);
}

export type MonthGroup<T> = { key: string; entries: T[]; hours: number };

/** Groups already-sorted entries by calendar month (YYYY-MM), preserving order. */
export function groupByMonth<T extends { date: string; hours: number }>(sorted: T[]): MonthGroup<T>[] {
  const out: MonthGroup<T>[] = [];
  for (const l of sorted) {
    const key = l.date.slice(0, 7);
    let g = out[out.length - 1];
    if (!g || g.key !== key) { g = { key, entries: [], hours: 0 }; out.push(g); }
    g.entries.push(l);
    g.hours = round2(g.hours + l.hours);
  }
  return out;
}

/** Monday of the week containing `key` (ISO weeks). */
export function weekStart(key: string) {
  const n = dayNumber(key);
  if (n === null) return key;
  const dow = (new Date(n * DAY_MS).getUTCDay() + 6) % 7; // Monday = 0
  return shiftDay(key, -dow);
}

export type ChartDay = { date: string; hours: number; state: 'logged' | 'zero' | 'future' };

/**
 * Seven days Monday–Sunday for the week `offset` weeks before the current one.
 * Days after `today` are 'future' and carry no value.
 */
export function weekDays(logs: Pick<JournalLog, 'date' | 'hours'>[], today: string, offset: number): ChartDay[] {
  const start = shiftDay(weekStart(today), -7 * offset);
  const byDay = new Map<string, number>();
  for (const l of logs) byDay.set(l.date, (byDay.get(l.date) ?? 0) + l.hours);
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDay(start, i);
    if (date > today) return { date, hours: 0, state: 'future' as const };
    const hours = round2(byDay.get(date) ?? 0);
    return { date, hours, state: hours > 0 ? ('logged' as const) : ('zero' as const) };
  });
}

/** How many weeks back the chart can go: to the week of the earliest entry (0 when there are none). */
export function maxWeekOffset(logs: Pick<JournalLog, 'date'>[], today: string) {
  if (!logs.length) return 0;
  const earliest = logs.reduce((m, l) => (l.date < m ? l.date : m), logs[0].date);
  const a = dayNumber(weekStart(earliest));
  const b = dayNumber(weekStart(today));
  return a === null || b === null ? 0 : Math.max(0, Math.round((b - a) / 7));
}
