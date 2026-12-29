import { test } from 'node:test';
import assert from 'node:assert/strict';
import { journalSummary, sortNewestFirst, groupByMonth, weekStart, weekDays, maxWeekOffset, localToday } from './journal.ts';

const logs = [
  { id: 'a', date: '2026-12-07', hours: 2, enrollmentId: 'e1' },
  { id: 'b', date: '2026-12-07', hours: 1.25, enrollmentId: 'e2' },
  { id: 'c', date: '2026-11-30', hours: 3, enrollmentId: 'e1' },
];

test('summary counts hours, entries and distinct days', () => {
  assert.deepEqual(journalSummary(logs), { hours: 6.25, entries: 3, activeDays: 2 });
  assert.deepEqual(journalSummary([]), { hours: 0, entries: 0, activeDays: 0 });
});

test('newest first keeps server order within a date', () => {
  assert.deepEqual(sortNewestFirst([logs[2], logs[0], logs[1]]).map((l) => l.id), ['a', 'b', 'c']);
});

test('groups by month with month totals', () => {
  const g = groupByMonth(sortNewestFirst(logs));
  assert.deepEqual(g.map((x) => [x.key, x.entries.length, x.hours]), [['2026-12', 2, 3.25], ['2026-11', 1, 3]]);
});

test('weeks start on Monday', () => {
  assert.equal(weekStart('2026-12-08'), '2026-12-07'); // Tuesday
  assert.equal(weekStart('2026-12-13'), '2026-12-07'); // Sunday
  assert.equal(weekStart('2026-12-07'), '2026-12-07');
});

test('week days mark logged, zero and future days', () => {
  const days = weekDays(logs, '2026-12-08', 0);
  assert.equal(days.length, 7);
  assert.deepEqual(days[0], { date: '2026-12-07', hours: 3.25, state: 'logged' });
  assert.equal(days[1].state, 'zero');
  assert.equal(days[2].state, 'future');
  const prev = weekDays(logs, '2026-12-08', 1);
  assert.deepEqual(prev[0], { date: '2026-11-30', hours: 3, state: 'logged' });
});

test('chart can go back to the week of the earliest entry', () => {
  assert.equal(maxWeekOffset(logs, '2026-12-08'), 1);
  assert.equal(maxWeekOffset([], '2026-12-08'), 0);
});

test('hours are shown exactly as logged', async () => {
  const { fmtHours } = await import('./journal.ts');
  assert.equal(fmtHours(0.75), '0.75');
  assert.equal(fmtHours(26), '26');
  assert.equal(fmtHours(26.75), '26.75');
  assert.equal(fmtHours(0.1 + 0.2), '0.3');
});

test('localToday is the local calendar date as YYYY-MM-DD', () => {
  assert.equal(localToday(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});
