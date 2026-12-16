import test from 'node:test';
import assert from 'node:assert/strict';
import { csvField, fromReelId, isLowCompletion, newWatchState, reelLinkHref, toCsv, watchEnded, watchStep } from './reel-learning.ts';

const play = (state, times, duration) => {
  const events = [];
  for (const t of times) { const r = watchStep(state, t, duration); state = r.state; events.push(...r.events); }
  return { state, events };
};

test('a view needs 2 seconds of real play; a seek does not count', () => {
  assert.deepEqual(play(newWatchState(), [0, 0.5, 1, 1.5], 30).events, []);
  assert.deepEqual(play(newWatchState(), [0, 0.5, 1, 1.5, 2, 2.25], 30).events, ['view']);
  // Jumping ahead (a reload resuming at 20s) adds nothing.
  assert.deepEqual(play(newWatchState(), [0, 20, 20.5], 30).events, []);
});

test('a reel is finished at 90%, or when it loops back from the end, once', () => {
  const times = Array.from({ length: 41 }, (_, i) => i * 0.25); // 0 to 10 seconds
  assert.deepEqual(play(newWatchState(), times, 10).events, ['view', 'complete']);
  const { state } = play(newWatchState(), [0, 1, 2, 3, 4, 5, 6, 7, 8], 10);
  assert.equal(state.completed, false);
  assert.deepEqual(play(state, [8.6, 0.1], 10).events, ['complete']);
  // Looping again sends nothing more.
  const done = play(newWatchState(), times, 10).state;
  assert.deepEqual(play(done, [9.9, 0.1, 1, 2, 9.5], 10).events, []);
});

test('a reel already finished on the server sends nothing', () => {
  assert.deepEqual(play(newWatchState(true), [0, 1, 2, 3, 9.5], 10).events, []);
});

test('a very short reel counts as watched after half of it', () => {
  assert.deepEqual(play(newWatchState(), [0, 0.5, 1, 1.5], 2).events, ['view']);
});

test('ending a reel finishes it', () => {
  assert.deepEqual(watchEnded(newWatchState()).events, ['view', 'complete']);
  assert.deepEqual(watchEnded(newWatchState(true)).events, []);
});

test('next-step links carry the reel they came from', () => {
  assert.equal(reelLinkHref({ type: 'lesson', id: 'm1-l2', courseId: '07', title: '', ctaLabel: '' }, 'r 1'), '/study/07/m1-l2?fromReel=r%201');
  assert.equal(reelLinkHref({ type: 'practice', id: '07', courseId: '07', title: '', ctaLabel: '' }, 'r1'), '/practice?course=07&fromReel=r1');
  assert.equal(fromReelId('?course=07&fromReel=r1'), 'r1');
  assert.equal(fromReelId('?course=07'), null);
});

test('low completion is flagged only with enough views', () => {
  assert.equal(isLowCompletion(4, 0.1), false);
  assert.equal(isLowCompletion(5, 0.39), true);
  assert.equal(isLowCompletion(5, 0.4), false);
  assert.equal(isLowCompletion(0, null), false);
});

test('CSV fields are quoted and formulas are defused', () => {
  assert.equal(csvField('a, "b"'), '"a, ""b"""');
  assert.equal(csvField('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvField(-3), '-3');
  assert.equal(csvField(null), '');
  assert.equal(toCsv([['a', 1], ['b', null]]), 'a,1\r\nb,');
});
