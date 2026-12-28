import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileOverallPercent } from './learning-profile-progress.ts';

test('the sun percent counts answers across both sittings', () => {
  assert.equal(profileOverallPercent(undefined), 0);
  assert.equal(profileOverallPercent({ sittings: [{ answered: 10, total: 10 }, { answered: 0, total: 10 }] }), 50);
  assert.equal(profileOverallPercent({ sittings: [{ answered: 10, total: 10 }, { answered: 10, total: 10 }] }), 100);
});
