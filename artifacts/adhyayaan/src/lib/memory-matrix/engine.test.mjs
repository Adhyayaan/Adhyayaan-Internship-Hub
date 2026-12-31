import assert from 'node:assert/strict';
import test from 'node:test';
import { createPattern, levelSettings, LEVELS, previewDuration, startSession, summarize, updateSession } from './engine.ts';

const round = { level: 1, size: 3, pattern: [1, 4, 8] };
const recall = (state) => updateSession(state, { type: 'recall', round: state.round });
const tap = (state, tile) => updateSession(state, { type: 'tile', tile });

test('levels start at three tiles, then expand all the way to six by six', () => {
  assert.deepEqual([1, 3, 5, 7, 10].map(levelSettings), [
    { size: 3, tiles: 3 }, { size: 4, tiles: 5 }, { size: 5, tiles: 7 },
    { size: 6, tiles: 9 }, { size: 6, tiles: 12 },
  ]);
  const previous = createPattern(3, 3, [], () => 0);
  assert.equal(new Set(previous).size, 3);
  assert.notDeepEqual(createPattern(3, 3, previous, () => 0).sort(), previous.sort());
});

test('harder levels show the pattern for less time', () => {
  for (const mode of ['classic', 'sequence']) {
    const [easy, medium, hard] = ['easy', 'medium', 'hard'].map((level) => previewDuration(mode, 5, LEVELS[level].pace));
    assert.ok(easy > medium && medium > hard);
  }
});

test('preview input is ignored and Classic advances on a complete pattern in any order', () => {
  const start = startSession('classic', round);
  assert.equal(tap(start, 1), start);
  const first = tap(recall(start), 8);
  assert.equal(tap(first, 8), first);
  const complete = tap(tap(first, 1), 4);
  assert.equal(complete.outcome, 'success');
  assert.equal(complete.lives, 3);
  const nextRound = { level: 2, size: 3, pattern: [0, 2, 3, 5] };
  const next = updateSession(complete, { type: 'next', previous: round, round: nextRound });
  assert.equal(next.round.level, 2);
  assert.equal(next.phase, 'memorize');
  assert.deepEqual(next.selected, []);
});

test('Sequence rejects a target in the wrong order and reveals feedback once per round', () => {
  const start = recall(startSession('sequence', round));
  const complete = round.pattern.reduce(tap, start);
  assert.equal(complete.outcome, 'success');
  assert.equal(complete.lives, 3);
  const wrong = tap(tap(start, 1), 8);
  assert.equal(wrong.outcome, 'wrong');
  assert.equal(wrong.wrongTile, 8);
  assert.deepEqual(wrong.selected, [1]);
  assert.equal(wrong.lives, 2);
  assert.equal(tap(wrong, 0), wrong);
  assert.deepEqual(summarize(wrong, 7250), { mode: 'sequence', maxLevel: 1, maxTiles: 1, accuracy: 0, duration: 7 });
});

test('incomplete patterns use a heart and the third miss prevents another round', () => {
  let state = startSession('classic', round);
  for (let remaining = 2; remaining >= 0; remaining--) {
    state = updateSession(recall(state), { type: 'check' });
    assert.equal(state.lives, remaining);
    assert.equal(state.outcome, 'incomplete');
    const retry = updateSession(state, { type: 'next', previous: state.round, round: { ...round } });
    assert.equal(retry.round.level, 1);
    if (remaining === 0) assert.equal(retry, state);
    state = retry;
  }
  assert.equal(state.attempted, 3);
});
