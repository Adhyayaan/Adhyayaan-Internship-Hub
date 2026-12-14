import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOnboarding, saveOnboarding } from './onboarding.ts';

test('new players see the lesson with tips on; choices are remembered per game', () => {
  const m = new Map();
  const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  assert.deepEqual(loadOnboarding('chess', s), { seen: false, tips: true });
  saveOnboarding('chess', { seen: true, tips: false }, s);
  assert.deepEqual(loadOnboarding('chess', s), { seen: true, tips: false });
  assert.deepEqual(loadOnboarding('sudoku', s), { seen: false, tips: true });
  m.set('adhyayaan.games.nback.onboarding', '{bad');
  assert.deepEqual(loadOnboarding('nback', s), { seen: false, tips: true });
});
