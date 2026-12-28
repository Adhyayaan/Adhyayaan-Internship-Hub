import type { GuideCourseProgress, GuideLearner, GuideProjectAssignment, GuideProjectTarget, MentorshipThread } from '@workspace/api-client-react';
import { pacingLabel } from '../../lib/format.ts';

// The guide's per-learner summary, shared by the website (insights.tsx) and the mobile app.
// No browser or web-UI imports: the app runs these same rules.

export type Pace = 'ahead' | 'on_track' | 'behind' | 'complete' | 'none';
/** Most urgent first, so a learner's overall signal is their least comfortable pathway. */
export const PACE_ORDER: Pace[] = ['behind', 'on_track', 'ahead', 'complete', 'none'];

/* Dates */

export const DAY = 86_400_000;
export const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (key: string) => { const [y, m, d] = key.slice(0, 10).split('-').map(Number); return new Date(y!, m! - 1, d!); };
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
export const shortDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export function ago(iso: string | null) {
  if (!iso) return 'never';
  const days = daysBetween(fromKey(dayKey(new Date(iso))), startOfToday());
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
export const initials = (name: string) => name.trim().split(/\s+/).filter((p) => p && !/^(dr|prof|mr|mrs|ms)\.?$/i.test(p)).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';

export const WEEKS = 8;
/** Hours per week for the last `weeks` weeks, oldest first. Week 0 ends today. */
export function weeklyHours(logs: { date: string; hours: number }[], weeks = WEEKS) {
  const today = startOfToday();
  const buckets = Array.from({ length: weeks }, (_, i) => {
    const end = new Date(today.getTime() - (weeks - 1 - i) * 7 * DAY);
    const start = new Date(end.getTime() - 6 * DAY);
    return { start, end, hours: 0, label: shortDay(start) };
  });
  for (const log of logs) {
    const d = fromKey(log.date);
    const bucket = buckets.find((b) => d >= b.start && d <= b.end);
    if (bucket) bucket.hours += log.hours;
  }
  return buckets.map((b) => ({ ...b, hours: Math.round(b.hours * 10) / 10 }));
}

/* Per-student summary */

export type ProjectRow = { assignment: GuideProjectAssignment; target: GuideProjectTarget };
export type FlagKind = 'behind' | 'quiet' | 'unread' | 'overdue' | 'failed';
export type Flag = { key: string; label: string; tone: 'coral' | 'turmeric' | 'navy'; kind: FlagKind };
export type Summary = {
  learner: GuideLearner;
  pace: Pace;
  completion: number | null;
  expected: number | null;
  hours: number;
  target: number;
  logs: (GuideCourseProgress['practicalLogs'][number] & { courseTitle: string })[];
  lastLog: string | null;
  quietDays: number | null;
  practiceRuns: number;
  practiceAverage: number | null;
  lessonsRead: number;
  checks: number;
  secure: number;
  projects: ProjectRow[];
  projectScores: number[];
  projectAverage: number | null;
  threads: MentorshipThread[];
  unread: number;
  messages: number;
  lastMessageAt: string | null;
  flags: Flag[];
};

export const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

export function summarise(learner: GuideLearner, assignments: GuideProjectAssignment[], threads: MentorshipThread[]): Summary {
  const courses = learner.courses;
  const pace = courses.length ? PACE_ORDER.find((p) => courses.some((c) => c.pacing.status === p)) ?? 'on_track' : 'none';
  const logs = courses.flatMap((c) => c.practicalLogs.map((log) => ({ ...log, courseTitle: c.courseTitle }))).sort((a, b) => b.date.localeCompare(a.date));
  const lastLog = logs[0]?.date ?? null;
  const started = courses.some((c) => fromKey(c.pacing.startDate) <= startOfToday());
  const quietDays = lastLog ? daysBetween(fromKey(lastLog), startOfToday()) : started && courses.length ? daysBetween(fromKey(courses.map((c) => c.pacing.startDate).sort()[0]!), startOfToday()) : null;
  const practiced = courses.filter((c) => c.practiceAverage !== null);
  const projects = assignments.flatMap((assignment) => assignment.targets.filter((t) => t.learnerId === learner.id).map((target) => ({ assignment, target })));
  const projectScores = projects.map((p) => p.target.latestSubmission?.evaluation?.overallScore).filter((s): s is number => typeof s === 'number');
  const mine = threads.filter((t) => t.studentId === learner.id);
  const unread = mine.reduce((n, t) => n + t.unreadCount, 0);
  const lastMessageAt = mine.map((t) => t.lastMessageAt).filter((x): x is string => !!x).sort().at(-1) ?? null;

  const flags: Flag[] = [];
  for (const c of courses.filter((c) => c.pacing.status === 'behind')) {
    flags.push({ key: `behind-${c.enrollmentId}`, label: `${pacingLabel('behind', c.pacing.deltaDays)} on ${c.courseTitle}`, tone: 'coral', kind: 'behind' });
  }
  if (quietDays !== null && quietDays >= 7 && courses.some((c) => c.pacing.status !== 'complete')) {
    flags.push({ key: 'quiet', label: lastLog ? `No logbook entry for ${quietDays} days` : 'No logbook entries yet', tone: 'turmeric', kind: 'quiet' });
  }
  if (unread) flags.push({ key: 'unread', label: `${unread} unread ${unread === 1 ? 'message' : 'messages'}`, tone: 'navy', kind: 'unread' });
  for (const p of projects) {
    const due = p.assignment.dueAt ? new Date(p.assignment.dueAt) : null;
    if (!p.target.latestSubmission && due && due.getTime() < Date.now()) flags.push({ key: `overdue-${p.target.id}`, label: `Project overdue: ${p.assignment.title}`, tone: 'coral', kind: 'overdue' });
    if (p.target.latestSubmission?.evaluationStatus === 'failed') flags.push({ key: `failed-${p.target.id}`, label: `AI review failed: ${p.assignment.title}`, tone: 'turmeric', kind: 'failed' });
  }

  return {
    learner,
    pace,
    completion: average(courses.map((c) => c.pacing.completedPercent)),
    expected: average(courses.map((c) => c.pacing.expectedPercent)),
    hours: courses.reduce((n, c) => n + c.loggedHours, 0),
    target: courses.reduce((n, c) => n + c.hours, 0),
    logs,
    lastLog,
    quietDays,
    practiceRuns: courses.reduce((n, c) => n + c.practiceCount, 0),
    practiceAverage: average(practiced.map((c) => c.practiceAverage!)),
    lessonsRead: courses.reduce((n, c) => n + c.lessonsRead, 0),
    checks: courses.reduce((n, c) => n + c.studyChecks, 0),
    secure: courses.reduce((n, c) => n + c.secureChecks, 0),
    projects,
    projectScores,
    projectAverage: average(projectScores),
    threads: mine,
    unread,
    messages: mine.reduce((n, t) => n + t.messageCount, 0),
    lastMessageAt,
    flags,
  };
}

export const pct = (value: number | null) => (value === null ? '—' : `${Math.round(value)}%`);

export function streaks(logs: { date: string }[]) {
  const days = [...new Set(logs.map((l) => l.date.slice(0, 10)))].sort();
  let longest = 0; let run = 0; let prev: Date | null = null;
  for (const key of days) {
    const d = fromKey(key);
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { activeDays: days.length, longest };
}

/* Dashboard roll-ups (guide.tsx), shared so the app shows the same numbers. */

export type CourseHealth = {
  id: string; title: string; learners: number; pathways: number;
  behind: number; steady: number; ahead: number;
  completion: number; expected: number; logged: number; target: number;
  practiceAverage: number | null; lessons: number; checks: number; secure: number;
};

export function courseHealth(learners: GuideLearner[]): CourseHealth[] {
  const groups = new Map<string, { title: string; learners: Set<string>; entries: GuideCourseProgress[] }>();
  for (const learner of learners) for (const c of learner.courses) {
    const g = groups.get(c.courseId) ?? { title: c.courseTitle, learners: new Set<string>(), entries: [] };
    g.learners.add(learner.id); g.entries.push(c); groups.set(c.courseId, g);
  }
  return [...groups.entries()].map(([id, g]) => {
    const practiced = g.entries.filter((e) => e.practiceAverage !== null);
    return {
      id, title: g.title, learners: g.learners.size, pathways: g.entries.length,
      behind: g.entries.filter((e) => e.pacing.status === 'behind').length,
      steady: g.entries.filter((e) => e.pacing.status === 'on_track' || e.pacing.status === 'complete').length,
      ahead: g.entries.filter((e) => e.pacing.status === 'ahead').length,
      completion: Math.round(average(g.entries.map((e) => e.pacing.completedPercent)) ?? 0),
      expected: Math.round(average(g.entries.map((e) => e.pacing.expectedPercent)) ?? 0),
      logged: g.entries.reduce((n, e) => n + e.loggedHours, 0),
      target: g.entries.reduce((n, e) => n + e.hours, 0),
      practiceAverage: average(practiced.map((e) => e.practiceAverage!)),
      lessons: g.entries.reduce((n, e) => n + e.lessonsRead, 0),
      checks: g.entries.reduce((n, e) => n + e.studyChecks, 0),
      secure: g.entries.reduce((n, e) => n + e.secureChecks, 0),
    };
  }).sort((a, b) => b.learners - a.learners || a.title.localeCompare(b.title));
}

/** Hours and distinct learners per day for the last 7 days, oldest first. */
export function lastWeekDays(logs: { date: string; hours: number; learnerId: string }[]) {
  const today = startOfToday();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * DAY);
    const key = dayKey(d);
    const dayLogs = logs.filter((l) => l.date.slice(0, 10) === key);
    return { label: d.toLocaleDateString('en-IN', { weekday: 'short' }), date: shortDay(d), hours: Math.round(dayLogs.reduce((n, l) => n + l.hours, 0) * 10) / 10, learners: new Set(dayLogs.map((l) => l.learnerId)).size };
  });
}

export function greeting(hour = new Date().getHours()) {
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
export const firstName = (name: string) => name.trim().split(/\s+/).find((part) => !/^(dr|prof|mr|mrs|ms)\.?$/i.test(part)) ?? name;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
