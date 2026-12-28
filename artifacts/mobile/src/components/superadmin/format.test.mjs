import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quietDays, share, roleLabel, DAY } from './format.ts';

const now = Date.parse('2026-12-28T10:00:00');
const enrolled = new Date(now - 60 * DAY).toISOString();

test('an active course with a recent logbook entry is not quiet', () => {
  assert.equal(quietDays({ status: 'active', createdAt: enrolled, lastLogDate: '2026-12-20' }, now), null);
});

test('an active course with no logbook entry for 14+ days is quiet', () => {
  assert.equal(quietDays({ status: 'active', createdAt: enrolled, lastLogDate: '2026-12-01' }, now), 27);
});

test('completed and newly enrolled courses are never quiet', () => {
  assert.equal(quietDays({ status: 'completed', createdAt: enrolled, lastLogDate: null }, now), null);
  assert.equal(quietDays({ status: 'active', createdAt: new Date(now - 3 * DAY).toISOString(), lastLogDate: null }, now), null);
});

test('share and role labels', () => {
  assert.equal(share(1, 3), 33);
  assert.equal(share(5, 0), 0);
  assert.equal(roleLabel('superadmin'), 'Superadmin');
});
