import assert from 'node:assert/strict';
import test from 'node:test';
import { answerState, createProblemSource, DIFFICULTIES, earnsBonus, editAnswer, sprintRemaining, summarize } from './engine.ts';

test('all difficulty tiers produce integer answers and never repeat consecutive equations', () => {
  for (const difficulty of Object.keys(DIFFICULTIES)) {
    for (const random of [() => 0, () => 0.999, Math.random]) {
      const next = createProblemSource(difficulty, random);
      let previous = '';
      for (let i = 0; i < 100; i++) {
        const problem = next();
        assert.ok(Number.isSafeInteger(problem.answer));
        assert.notEqual(problem.expression, previous);
        previous = problem.expression;
      }
    }
  }
  assert.deepEqual(createProblemSource('standard', () => 0.5)(), { expression: '25% of 280', answer: 70, operation: 'multiplication' });
  assert.deepEqual(createProblemSource('olympiad', () => 0)(), { expression: '? × 3 + 8 = 20', answer: 4, operation: 'multiplication' });
});

test('auto-submit requires an exact answer and supports negative answers and editing', () => {
  assert.equal(answerState('1', 12), 'pending');
  assert.equal(answerState('12', 12), 'correct');
  assert.equal(answerState('12', -12), 'wrong');
  assert.equal(answerState('-12', -12), 'correct');
  assert.equal(answerState('012', 12), 'wrong');
  assert.equal(answerState('0', 0), 'correct');
  assert.equal(editAnswer('12', '-'), '-12');
  assert.equal(editAnswer('-12', 'Backspace'), '-1');
  assert.equal(editAnswer('-1', '-'), '1');
  assert.equal(editAnswer('12', 'Tab'), '12');
});

test('every five first-try solves earns a two-second bonus', () => {
  assert.equal(earnsBonus(0), false);
  assert.equal(earnsBonus(4), false);
  assert.equal(earnsBonus(5), true);
  assert.equal(earnsBonus(10), true);
  assert.equal(sprintRemaining(119_000, 1), 3000);
  assert.equal(sprintRemaining(123_000, 1), 0);
});

test('reports corrected answers as solved and counts skips in operation accuracy and time', () => {
  const report = summarize('standard', 'speedrun', [
    { operation: 'division', seconds: 2, solved: true, firstTry: true },
    { operation: 'division', seconds: 8, solved: false, firstTry: false },
    { operation: 'subtraction', seconds: 5, solved: true, firstTry: false },
  ]);
  assert.equal(report.solvedCount, 2);
  assert.equal(report.accuracy, 33);
  assert.equal(report.avgSecondsPerQuestion, 5);
  assert.deepEqual(report.operationBreakdown.division, { attempted: 2, accuracy: 50, avgSecondsPerQuestion: 5 });
  assert.deepEqual(report.operationBreakdown.addition, { attempted: 0, accuracy: null, avgSecondsPerQuestion: null });
});
