import test from 'node:test';
import assert from 'node:assert/strict';
import { dateForInput, deadlineIso, validDateKey } from './dates.ts';

test('only real YYYY-MM-DD dates are accepted', () => {
  assert.equal(validDateKey('2027-02-28'), true);
  assert.equal(validDateKey('2027-02-30'), false);
  assert.equal(validDateKey('27-2-1'), false);
});

test('a deadline is the end of that day in India and reads back as the same day', () => {
  assert.equal(deadlineIso('2027-01-15'), '2027-01-15T18:29:59.000Z');
  assert.equal(dateForInput(deadlineIso('2027-01-15')), '2027-01-15');
  assert.equal(dateForInput(null), '');
});
