import type { Enrollment } from '@workspace/api-client-react';

// Pure: shared with the mobile app (artifacts/mobile). No browser, React or UI imports.
/**
 * Pure derivations for the learner dashboard. Every number here comes from API data
 * (enrollment pacing, work logs, practice attempts); nothing is estimated or invented.
 * All dates are India calendar-date keys (YYYY-MM-DD).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export type LogPoint = { date: string; hours: number; enrollmentId: string };
export type ScoredAttempt = {
  courseId: string;
  createdAt: string;
  score: number | null;
  questions: unknown[];
  feedback: { concept: string; correct: boolean }[];
};

/**
 * The API types pacing dates as `Date`, but JSON delivers ISO strings such as
 * `2027-01-01T00:00:00.000Z`. Reduce either form to a calendar-date key.
 */
export function toDateKey(value: unknown): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return '';
  const key = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : '';
}

export function indiaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

function dayNumber(key: string) {
  const ms = Date.parse(`${key}T00:00:00Z`);
  return Number.isNaN(ms) ? null : Math.floor(ms / DAY_MS);
}

export function daysBetween(fromKey: string, toKey: string) {
  const from = dayNumber(toDateKey(fromKey));
  const to = dayNumber(toDateKey(toKey));
  return from === null || to === null ? null : to - from;
}

export function addDays(key: string, days: number) {
  const n = dayNumber(key);
  return n === null ? key : new Date((n + days) * DAY_MS).toISOString().slice(0, 10);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Total hours per calendar day, optionally for one pathway. */
export function hoursByDay(logs: LogPoint[], enrollmentId?: string) {
  const map = new Map<string, number>();
  for (const log of logs) {
    if (enrollmentId && log.enrollmentId !== enrollmentId) continue;
    map.set(log.date, (map.get(log.date) ?? 0) + log.hours);
  }
  return map;
}

/** Sum of hours in the inclusive date window [from, to]. */
export function hoursBetween(logs: LogPoint[], from: string, to: string, enrollmentId?: string) {
  return round1(logs.reduce((sum, l) => (l.date >= from && l.date <= to && (!enrollmentId || l.enrollmentId === enrollmentId) ? sum + l.hours : sum), 0));
}

/** Last 7 days (today included) against the 7 days before. `change` is null when there is no prior baseline. */
export function weekOverWeek(logs: LogPoint[], today: string) {
  const current = hoursBetween(logs, addDays(today, -6), today);
  const previous = hoursBetween(logs, addDays(today, -13), addDays(today, -7));
  return { current, previous, diff: round1(current - previous), change: previous > 0 ? Math.round(((current - previous) / previous) * 100) : null };
}

export type WeekBucket = { start: string; end: string; focus: number; other: number };

/** Rolling 7-day buckets ending today, oldest first. `focus` is the selected pathway, `other` the rest. */
export function weeklyBuckets(logs: LogPoint[], today: string, weeks: number, focusId?: string): WeekBucket[] {
  return Array.from({ length: weeks }, (_, i) => {
    const end = addDays(today, -7 * (weeks - 1 - i));
    const start = addDays(end, -6);
    let focus = 0;
    let other = 0;
    for (const l of logs) {
      if (l.date < start || l.date > end) continue;
      if (!focusId || l.enrollmentId === focusId) focus += l.hours; else other += l.hours;
    }
    return { start, end, focus: round1(focus), other: round1(other) };
  });
}

export type PacePoint = { date: string; actual: number | null; required: number };

/**
 * One point per day across the pathway. `required` is the backend's own linear pace
 * (totalHours × elapsedDays / durationDays); `actual` is cumulative logged hours, up to today only.
 */
export function cumulativeVsPace(logs: LogPoint[], enrollmentId: string, startKey: string, durationWeeks: number, totalHours: number, today: string): PacePoint[] {
  const start = toDateKey(startKey);
  const durationDays = durationWeeks * 7;
  if (!start || durationDays <= 0) return [];
  const own = logs.filter((l) => l.enrollmentId === enrollmentId);
  const before = own.filter((l) => l.date < start).reduce((s, l) => s + l.hours, 0);
  const perDay = hoursByDay(own);
  let running = before;
  const points: PacePoint[] = [];
  for (let day = 0; day <= durationDays; day += 1) {
    const date = addDays(start, day);
    running += perDay.get(date) ?? 0;
    points.push({ date, actual: date <= today ? round1(running) : null, required: round1((totalHours * day) / durationDays) });
  }
  return points;
}

/** Consecutive days with a log, ending today (or yesterday, so an unlogged today does not break it yet). */
export function loggingStreak(logs: LogPoint[], today: string) {
  const days = new Set(logs.filter((l) => l.hours > 0).map((l) => l.date));
  let cursor = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) { streak += 1; cursor = addDays(cursor, -1); }
  return streak;
}

export type HeatCell = { date: string; hours: number; future: boolean };

/** `weeks` columns of Monday–Sunday cells ending with the current week. */
export function heatmapWeeks(logs: LogPoint[], today: string, weeks: number): HeatCell[][] {
  const daily = hoursByDay(logs);
  const todayN = dayNumber(today) ?? 0;
  const weekday = (new Date(todayN * DAY_MS).getUTCDay() + 6) % 7; // Monday = 0
  const firstMonday = addDays(today, -weekday - 7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const date = addDays(firstMonday, w * 7 + d);
    return { date, hours: round1(daily.get(date) ?? 0), future: date > today };
  }));
}

export const attemptPercent = (a: ScoredAttempt) => (a.score === null || !a.questions.length ? null : Math.round((a.score / a.questions.length) * 100));

/** Scored attempts for one course, oldest first. */
export function scoredAttempts(attempts: ScoredAttempt[], courseId?: string) {
  return attempts
    .filter((a) => a.score !== null && a.questions.length > 0 && (!courseId || a.courseId === courseId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Mean of the last `n` scores against the `n` before them. `diff` is null without a prior window. */
export function practiceTrend(scored: ScoredAttempt[], n = 5) {
  const pct = scored.map(attemptPercent).filter((v): v is number => v !== null);
  const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
  const recent = mean(pct.slice(-n));
  const prior = mean(pct.slice(-2 * n, -n));
  return { recent, prior, diff: recent !== null && prior !== null ? recent - prior : null, series: pct.slice(-12), count: pct.length };
}

export type ConceptStat = { concept: string; correct: number; total: number; percent: number };

/** Accuracy per concept, weakest first; ties broken by more attempts. */
export function conceptAccuracy(scored: ScoredAttempt[]): ConceptStat[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of scored) for (const f of a.feedback) {
    const key = f.concept.trim();
    if (!key) continue;
    const row = map.get(key) ?? { correct: 0, total: 0 };
    row.total += 1;
    if (f.correct) row.correct += 1;
    map.set(key, row);
  }
  return [...map.entries()]
    .map(([concept, r]) => ({ concept, ...r, percent: Math.round((r.correct / r.total) * 100) }))
    .sort((a, b) => a.percent - b.percent || b.total - a.total || a.concept.localeCompare(b.concept));
}

export type ModuleRowState = 'done' | 'overdue' | 'current' | 'upcoming';

/** Status of a scheduled module on a given day, from its planned window and completion. */
export function moduleState(done: boolean, startKey: string, endKey: string, today: string): ModuleRowState {
  if (done) return 'done';
  const end = toDateKey(endKey);
  const start = toDateKey(startKey);
  if (end && end < today) return 'overdue';
  if (start && start <= today) return 'current';
  return 'upcoming';
}

/* ---------- Date range (header selector) ---------- */

export type RangeKey = '7d' | '30d' | '90d' | 'all';
export type Period = { key: RangeKey; from: string; to: string; days: number; prevFrom: string | null; prevTo: string | null };

/** The selected window ending today and the equal-length window before it. `all` starts at the pathway start and has no prior window. */
export function periodFor(key: RangeKey, today: string, pathwayStart: string): Period {
  if (key === 'all') {
    const from = toDateKey(pathwayStart) || today;
    const days = Math.max(1, (daysBetween(from, today) ?? 0) + 1);
    return { key, from: from > today ? today : from, to: today, days, prevFrom: null, prevTo: null };
  }
  const days = key === '7d' ? 7 : key === '30d' ? 30 : 90;
  const from = addDays(today, -(days - 1));
  return { key, from, to: today, days, prevFrom: addDays(from, -days), prevTo: addDays(from, -1) };
}

/** Percentage change, or null when there is no non-zero baseline to compare with. */
export const pctChange = (current: number, previous: number | null) => (previous === null || previous <= 0 ? null : Math.round(((current - previous) / previous) * 100));

export function activeDaysBetween(logs: LogPoint[], from: string, to: string, enrollmentId?: string) {
  return new Set(logs.filter((l) => l.hours > 0 && l.date >= from && l.date <= to && (!enrollmentId || l.enrollmentId === enrollmentId)).map((l) => l.date)).size;
}

export type DayBucket = { start: string; end: string; focus: number; other: number };

/** Daily totals for short windows, rolling 7-day totals for long ones. Oldest first. */
export function periodBuckets(logs: LogPoint[], period: Period, focusId?: string): { unit: 'day' | 'week'; buckets: DayBucket[] } {
  if (period.days <= 31) {
    const buckets = Array.from({ length: period.days }, (_, i) => {
      const date = addDays(period.from, i);
      let focus = 0;
      let other = 0;
      for (const l of logs) if (l.date === date) { if (!focusId || l.enrollmentId === focusId) focus += l.hours; else other += l.hours; }
      return { start: date, end: date, focus: round1(focus), other: round1(other) };
    });
    return { unit: 'day', buckets };
  }
  return { unit: 'week', buckets: weeklyBuckets(logs, period.to, Math.ceil(period.days / 7), focusId) };
}

/** India calendar date of a timestamp. */
export const indiaDateOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : indiaToday(d);
};

/** Mean practice score inside a window, or null when there were no scored checks in it. */
export function practiceMeanBetween(scored: ScoredAttempt[], from: string | null, to: string | null) {
  if (!from || !to) return null;
  const xs = scored.filter((a) => { const k = indiaDateOf(a.createdAt); return k >= from && k <= to; }).map(attemptPercent).filter((v): v is number => v !== null);
  return xs.length ? { mean: Math.round(xs.reduce((s, x) => s + x, 0) / xs.length), count: xs.length } : null;
}

export type PlanSlice = { state: ModuleRowState; hours: number };

/** Planned pathway hours grouped by module status - a part-to-whole of the plan. */
export function planComposition(rows: { state: ModuleRowState; hours: number }[]): PlanSlice[] {
  const order: ModuleRowState[] = ['done', 'current', 'overdue', 'upcoming'];
  return order.map((state) => ({ state, hours: round1(rows.filter((r) => r.state === state).reduce((s, r) => s + r.hours, 0)) })).filter((s) => s.hours > 0);
}

export type ModuleRow = { id: string; n: number; title: string; hours: number; start: string; end: string; weeks: string; next: boolean; state: ModuleRowState };

/** One row per scheduled module, in pathway order. Shared by the table and the plan donut. */
export function moduleRows(e: Enrollment, today: string): ModuleRow[] {
  const titles = new Map(e.course.modules.map((m) => [m.id, m.title]));
  const nextId = e.pacing.moduleSchedule.find((m) => !e.completedModules.includes(m.moduleId))?.moduleId;
  return e.pacing.moduleSchedule.map((m, i) => ({
    id: m.moduleId,
    n: i + 1,
    title: titles.get(m.moduleId) ?? `Module ${i + 1}`,
    hours: m.estimatedHours,
    start: toDateKey(m.startDate),
    end: toDateKey(m.endDate),
    weeks: m.startWeek === m.endWeek ? `Week ${m.startWeek}` : `Weeks ${m.startWeek}–${m.endWeek}`,
    next: m.moduleId === nextId,
    state: moduleState(e.completedModules.includes(m.moduleId), toDateKey(m.startDate), toDateKey(m.endDate), today),
  }));
}
