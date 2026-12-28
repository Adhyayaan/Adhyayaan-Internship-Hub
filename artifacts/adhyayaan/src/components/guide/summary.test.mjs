import test from 'node:test';
import assert from 'node:assert/strict';
import { courseHealth, dayKey, startOfToday, streaks, summarise } from './summary.ts';

const today = dayKey(startOfToday());
const course = (over = {}) => ({
  enrollmentId: 'e1', courseId: 'c1', courseTitle: 'Water', hours: 60, loggedHours: 4, practiceCount: 2, practiceAverage: 70,
  lessonsRead: 3, studyChecks: 4, secureChecks: 2, practicalLogs: [{ id: 'l1', date: today, hours: 4, activity: 'Survey', learning: 'x', notes: [] }],
  pacing: { status: 'on_track', deltaDays: 0, completedPercent: 40, expectedPercent: 30, startDate: '2026-01-01', targetDate: '2026-12-01', moduleSchedule: [] },
  ...over,
});
const learner = (courses) => ({ id: 'u1', name: 'Asha Roy', email: 'a@x', college: '', discipline: '', courses, reports: [] });

test('a behind, quiet learner with unread messages gets three flags, most urgent pace first', () => {
  const s = summarise(learner([course({ practicalLogs: [], pacing: { ...course().pacing, status: 'behind', deltaDays: -9 } })]), [],
    [{ studentId: 'u1', unreadCount: 2, messageCount: 5, lastMessageAt: null }]);
  assert.equal(s.pace, 'behind');
  assert.deepEqual(s.flags.map((f) => f.kind), ['behind', 'quiet', 'unread']);
  assert.equal(s.flags[2].label, '2 unread messages');
});

test('an active learner on track has no flags', () => {
  const s = summarise(learner([course()]), [], []);
  assert.equal(s.flags.length, 0);
  assert.equal(s.hours, 4);
  assert.equal(s.quietDays, 0);
});

test('course health groups pathways by course', () => {
  const [h] = courseHealth([learner([course()]), { ...learner([course({ enrollmentId: 'e2', pacing: { ...course().pacing, status: 'behind', completedPercent: 20 } })]), id: 'u2' }]);
  assert.equal(h.learners, 2);
  assert.equal(h.behind, 1);
  assert.equal(h.steady, 1);
  assert.equal(h.completion, 30);
});

test('streaks count consecutive days', () => {
  assert.deepEqual(streaks([{ date: '2026-01-01' }, { date: '2026-01-02' }, { date: '2026-01-04' }]), { activeDays: 3, longest: 2 });
});
