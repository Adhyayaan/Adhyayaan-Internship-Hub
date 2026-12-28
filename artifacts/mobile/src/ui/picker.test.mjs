import test from 'node:test';
import assert from 'node:assert/strict';
import { clockOf, dateKeyOf, pickerDate } from './picker.ts';

test('picker values round-trip through the Date the picker shows', () => {
  const now = new Date(2026, 11, 27, 9, 5);
  assert.equal(dateKeyOf(pickerDate('date', '2027-02-28', now)), '2027-02-28');
  assert.equal(clockOf(pickerDate('time', '18:45', now)), '18:45');
  assert.equal(dateKeyOf(pickerDate('date', '', now)), '2026-12-27');
  assert.equal(clockOf(pickerDate('time', 'junk', now)), '09:05');
});
