import test from 'node:test';
import assert from 'node:assert/strict';
import { conceptState, conceptStats, levelStats, solutionBlocks } from './stats.ts';

test('solutionBlocks groups list lines and keeps paragraphs', () => {
  assert.deepEqual(solutionBlocks('Start here.\n- one\n2) two\n\nSo the answer is B.'), [
    { kind: 'text', text: 'Start here.' },
    { kind: 'list', items: ['one', 'two'] },
    { kind: 'text', text: 'So the answer is B.' },
  ]);
});

test('concept and level stats merge case-insensitively and sort by volume', () => {
  const sets = [
    { feedback: [{ cognitiveLevel: 'apply', concept: 'Ohm law', correct: true }, { cognitiveLevel: 'apply', concept: 'ohm law ', correct: false }] },
    { feedback: [{ cognitiveLevel: 'understand', concept: 'Power', correct: true }] },
  ];
  assert.deepEqual(conceptStats(sets), [{ name: 'Ohm law', correct: 1, total: 2 }, { name: 'Power', correct: 1, total: 1 }]);
  assert.deepEqual(levelStats(sets), { apply: { c: 1, t: 2 }, understand: { c: 1, t: 1 } });
  assert.equal(conceptState({ name: 'x', correct: 1, total: 2 }), 'building');
  assert.equal(conceptState({ name: 'x', correct: 0, total: 1 }), 'review');
});
