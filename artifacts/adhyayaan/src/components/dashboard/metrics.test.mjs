import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeDaysBetween, conceptAccuracy, cumulativeVsPace, daysBetween, pctChange, periodBuckets, periodFor, planComposition, practiceMeanBetween, heatmapWeeks, loggingStreak, moduleState,
  practiceTrend, scoredAttempts, toDateKey, weekOverWeek, weeklyBuckets,
} from './metrics.ts';

const log = (date, hours, enrollmentId = 'a') => ({ date, hours, enrollmentId });

test('reads pacing dates served as ISO timestamps', () => {
  assert.equal(toDateKey('2027-01-01T00:00:00.000Z'), '2027-01-01');
  assert.equal(toDateKey('2027-01-01'), '2027-01-01');
  assert.equal(toDateKey(new Date('2027-01-01T00:00:00Z')), '2027-01-01');
  assert.equal(toDateKey('nonsense'), '');
  assert.equal(daysBetween('2026-12-07', '2027-01-01T00:00:00.000Z'), 25);
});

test('compares the last 7 days with the 7 before', () => {
  const logs = [log('2026-12-07', 2), log('2026-12-01', 1), log('2026-11-30', 3), log('2026-11-24', 2)];
  assert.deepEqual(weekOverWeek(logs, '2026-12-07'), { current: 3, previous: 5, diff: -2, change: -40 });
  assert.equal(weekOverWeek([log('2026-12-07', 2)], '2026-12-07').change, null);
});

test('splits weekly buckets into the focused pathway and the rest', () => {
  const logs = [log('2026-12-07', 2, 'a'), log('2026-12-06', 1, 'b'), log('2026-11-29', 4, 'a')];
  const weeks = weeklyBuckets(logs, '2026-12-07', 2, 'a');
  assert.deepEqual(weeks.map((w) => [w.start, w.end, w.focus, w.other]), [['2026-11-24', '2026-11-30', 4, 0], ['2026-12-01', '2026-12-07', 2, 1]]);
});

test('builds cumulative hours against the linear required pace', () => {
  const pts = cumulativeVsPace([log('2026-12-01', 2), log('2026-12-02', 1), log('2026-12-02', 5, 'b')], 'a', '2026-12-01T00:00:00.000Z', 1, 14, '2026-12-03');
  assert.equal(pts.length, 8);
  assert.deepEqual(pts.slice(0, 4).map((p) => [p.actual, p.required]), [[2, 0], [3, 2], [3, 4], [null, 6]]);
  assert.equal(pts.at(-1).required, 14);
});

test('counts a streak that has not been broken yet today', () => {
  const logs = [log('2026-12-06', 1), log('2026-12-05', 1), log('2026-12-03', 1)];
  assert.equal(loggingStreak(logs, '2026-12-07'), 2);
  assert.equal(loggingStreak(logs, '2026-12-08'), 0);
});

test('lays the heatmap out Monday to Sunday ending this week', () => {
  const weeks = heatmapWeeks([log('2026-12-07', 2)], '2026-12-07', 2);
  assert.equal(weeks[0][0].date, '2026-11-30');
  assert.equal(weeks[1][0].date, '2026-12-07');
  assert.equal(weeks[1][0].hours, 2);
  assert.equal(weeks[1][1].future, true);
});

test('summarises practice by recent window and weakest concept', () => {
  const attempt = (createdAt, score, feedback = []) => ({ courseId: 'c', createdAt, score, questions: [1, 2, 3, 4, 5], feedback });
  const scored = scoredAttempts([
    attempt('2026-12-01', 2, [{ concept: 'Sampling', correct: false }, { concept: 'Coding', correct: true }]),
    attempt('2026-12-02', 4, [{ concept: 'Sampling', correct: true }, { concept: 'Coding', correct: true }]),
    attempt('2026-12-03', null),
  ], 'c');
  assert.equal(scored.length, 2);
  assert.deepEqual(practiceTrend(scored, 1), { recent: 80, prior: 40, diff: 40, series: [40, 80], count: 2 });
  assert.deepEqual(conceptAccuracy(scored).map((c) => [c.concept, c.percent, c.total]), [['Sampling', 50, 2], ['Coding', 100, 2]]);
});

test('derives module state from its planned window', () => {
  assert.equal(moduleState(true, '2026-11-01', '2026-11-10', '2026-12-07'), 'done');
  assert.equal(moduleState(false, '2026-11-01', '2026-11-10', '2026-12-07'), 'overdue');
  assert.equal(moduleState(false, '2026-12-01', '2026-12-10', '2026-12-07'), 'current');
  assert.equal(moduleState(false, '2026-12-11', '2026-12-20', '2026-12-07'), 'upcoming');
});



test('builds the selected period and the equal period before it', () => {
  assert.deepEqual(periodFor('7d', '2026-12-07', '2026-11-07'), { key: '7d', from: '2026-12-01', to: '2026-12-07', days: 7, prevFrom: '2026-11-24', prevTo: '2026-11-30' });
  const all = periodFor('all', '2026-12-07', '2026-11-07T00:00:00.000Z');
  assert.equal(all.from, '2026-11-07');
  assert.equal(all.days, 31);
  assert.equal(all.prevFrom, null);
});

test('reports percentage change only against a real baseline', () => {
  assert.equal(pctChange(6, 4), 50);
  assert.equal(pctChange(6, 0), null);
  assert.equal(pctChange(6, null), null);
});

test('buckets by day for short periods and by week for long ones', () => {
  const logs = [log('2026-12-07', 2), log('2026-12-07', 1, 'b'), log('2026-11-01', 3)];
  const short = periodBuckets(logs, periodFor('7d', '2026-12-07', ''), 'a');
  assert.equal(short.unit, 'day');
  assert.equal(short.buckets.length, 7);
  assert.deepEqual([short.buckets[6].focus, short.buckets[6].other], [2, 1]);
  const long = periodBuckets(logs, periodFor('90d', '2026-12-07', ''), 'a');
  assert.equal(long.unit, 'week');
  assert.equal(long.buckets.length, 13);
  assert.equal(activeDaysBetween(logs, '2026-12-01', '2026-12-07'), 1);
});

test('averages practice inside a window and groups the plan by status', () => {
  const a = (createdAt, score) => ({ courseId: 'c', createdAt, score, questions: [1, 2, 3, 4], feedback: [] });
  const scored = [a('2026-12-02T06:00:00Z', 2), a('2026-12-05T06:00:00Z', 4), a('2026-11-20T06:00:00Z', 1)];
  assert.deepEqual(practiceMeanBetween(scored, '2026-12-01', '2026-12-07'), { mean: 75, count: 2 });
  assert.equal(practiceMeanBetween(scored, null, null), null);
  assert.deepEqual(planComposition([{ state: 'done', hours: 5 }, { state: 'upcoming', hours: 3 }, { state: 'done', hours: 2 }]), [{ state: 'done', hours: 7 }, { state: 'upcoming', hours: 3 }]);
});
