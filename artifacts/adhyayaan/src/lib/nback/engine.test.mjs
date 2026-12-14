import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapt, generateSequence, loadPrefs, scoreChannel, sessionReport } from './engine.ts';

const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

test('sequences have 20 + N trials and controlled match rates', () => {
  for (let n = 1; n <= 6; n++) {
    for (let s = 1; s <= 25; s++) {
      const q = generateSequence(n, seeded(s * 31 + n));
      assert.equal(q.positions.length, 20 + n);
      assert.equal(q.letters.length, 20 + n);
      // Every flag agrees with the stimuli, so there are no accidental extra matches.
      for (let i = 0; i < q.positions.length; i++) {
        assert.equal(q.positionMatch[i], i >= n && q.positions[i] === q.positions[i - n]);
        assert.equal(q.audioMatch[i], i >= n && q.letters[i] === q.letters[i - n]);
      }
      const pos = q.positionMatch.filter(Boolean).length, aud = q.audioMatch.filter(Boolean).length;
      const dual = q.positionMatch.filter((m, i) => m && q.audioMatch[i]).length;
      assert.ok(pos >= 5 && pos <= 6, `position matches ${pos}/20`);
      assert.ok(aud >= 5 && aud <= 6, `audio matches ${aud}/20`);
      assert.equal(dual, 2, '10% dual matches');
      assert.ok(q.positions.every((p) => p >= 0 && p < 9));
    }
  }
});

test('scoring counts hits, misses and false alarms; accuracy ignores correct rejections', () => {
  const q = generateSequence(2, seeded(7));
  const perfect = q.positionMatch.map((m, i) => ({ position: m, audio: q.audioMatch[i] }));
  assert.equal(scoreChannel(q, perfect, 'position').accuracy, 100);
  const nothing = q.positions.map(() => ({ position: false, audio: false }));
  const none = scoreChannel(q, nothing, 'audio');
  assert.equal(none.accuracy, 0);
  assert.equal(none.misses, none.matches);
  const always = q.positions.map(() => ({ position: true, audio: true }));
  const spam = scoreChannel(q, always, 'position');
  assert.equal(spam.hits, spam.matches);
  assert.equal(spam.falseAlarms, 20 - spam.matches, 'presses before trial N+1 are not scored');
  assert.ok(spam.accuracy <= 30, 'pressing every time is not rewarded');
});

test('adaptive rule', () => {
  assert.deepEqual([adapt(2, [80, 85]).next, adapt(2, [80, 85]).change], [3, 'up']);
  assert.deepEqual([adapt(3, [90, 49]).next, adapt(3, [90, 49]).change], [2, 'down']);
  assert.equal(adapt(1, [10, 20]).next, 1, 'never below 1-back');
  assert.equal(adapt(4, [79, 95]).change, 'stay');
});

test('session report for dual and single modes', () => {
  const q = generateSequence(2, seeded(11));
  const perfect = q.positionMatch.map((m, i) => ({ position: m, audio: false }));
  const dual = sessionReport(q, perfect, 'dual', 66_400).report;
  assert.deepEqual(dual, { nLevel: 2, visualAccuracy: 100, audioAccuracy: 0, overallScore: 50, duration: 66 });
  const single = sessionReport(q, perfect, 'position', 66_000).report;
  assert.equal(single.audioAccuracy, null);
  assert.equal(single.overallScore, 100);
});

test('preferences fall back on bad data', () => {
  assert.equal(loadPrefs({ getItem: () => 'nope' }).n, 2);
  const p = loadPrefs({ getItem: () => JSON.stringify({ n: 12, speed: 'fast', mode: 'audio', adaptive: false }) });
  assert.deepEqual([p.n, p.speed, p.mode, p.adaptive], [2, 'fast', 'audio', false]);
});
