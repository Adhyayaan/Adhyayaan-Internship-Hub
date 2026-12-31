import assert from 'node:assert/strict';
import test from 'node:test';
import { answerColor, clockMs, colorForKey, createTrialSource, summarize } from './engine.ts';

test('30 trials have nine matches and never repeat a word and ink pair', () => {
  for (const random of [() => 0, () => 0.99999, Math.random]) {
    const next = createTrialSource('medium', random);
    const trials = Array.from({ length: 30 }, next);
    assert.equal(trials.filter((trial) => trial.congruent).length, 9);
    for (const [i, trial] of trials.entries()) {
      assert.equal(trial.congruent, trial.word === trial.ink);
      assert.equal(answerColor(trial), trial.ink);
      if (i > 0) assert.ok(trial.word !== trials[i - 1].word || trial.ink !== trials[i - 1].ink);
    }
  }
});

test('easy has more matching words than medium, and keeps one rule', () => {
  const trials = Array.from({ length: 30 }, createTrialSource('easy'));
  assert.equal(trials.filter((trial) => trial.congruent).length, 18);
  assert.ok(trials.every((trial) => trial.rule === 'ink'));
});

test('hard rounds switch the expected answer after a block of trials', () => {
  const next = createTrialSource('hard', () => 0);
  for (let i = 0; i < 4; i++) assert.equal(next().rule, 'ink');
  for (let i = 0; i < 4; i++) {
    const trial = next();
    assert.equal(trial.rule, 'word');
    assert.equal(answerColor(trial), trial.word);
  }
  assert.equal(next().rule, 'ink');
});

test('number and letter shortcuts agree and penalties affect the two clocks', () => {
  assert.deepEqual(['1', '2', '3', '4'].map(colorForKey), ['R', 'b', 'G', 'y'].map(colorForKey));
  assert.equal(colorForKey('5'), undefined);
  assert.equal(clockMs('blitz', 58_500, 1), 500);
  assert.equal(clockMs('blitz', 59_500, 1), 0);
  assert.equal(clockMs('precision', 10_000, 2), 12_000);
});

test('interference uses correct responses and mistakes break the combo', () => {
  const report = summarize('precision', [
    { correct: true, congruent: true, reactionMs: 300 },
    { correct: true, congruent: false, reactionMs: 600 },
    { correct: true, congruent: false, reactionMs: 500 },
    { correct: false, congruent: true, reactionMs: 4000 },
    { correct: true, congruent: true, reactionMs: 400 },
  ]);
  assert.deepEqual(report.result, {
    mode: 'precision', score: 5, accuracy: 80, avgReactionMs: 450, interferenceMs: 200, bestStreak: 3,
  });
  assert.equal(summarize('blitz', []).result.interferenceMs, null);
  assert.equal(summarize('blitz', [{ correct: true, congruent: true, reactionMs: 300 }]).result.interferenceMs, null);
});
