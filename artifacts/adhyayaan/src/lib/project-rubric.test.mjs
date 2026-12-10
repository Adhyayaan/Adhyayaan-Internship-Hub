import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRubricMarks } from './project-rubric.ts';

test('reads the rubric format the AI brief generator writes', () => {
  const rubric = [
    'Total: 100 marks',
    '',
    '1. Research question — 25 marks',
    '   States a clear, local question.',
    '',
    '2. Questionnaire design — 25 marks',
    '   Questions are unbiased.',
    '',
    '3. Analysis — 30 marks',
    '4. Reflection — 20 marks',
  ].join('\n');
  assert.deepEqual(parseRubricMarks(rubric), [
    { criterion: 'Research question', marks: 25 },
    { criterion: 'Questionnaire design', marks: 25 },
    { criterion: 'Analysis', marks: 30 },
    { criterion: 'Reflection', marks: 20 },
  ]);
});

test('reads bullets, colons, brackets and markdown tables', () => {
  assert.deepEqual(parseRubricMarks('- **Code quality**: 40 marks\n- Testing (30 marks)\n* Report - 30'), [
    { criterion: 'Code quality', marks: 40 },
    { criterion: 'Testing', marks: 30 },
    { criterion: 'Report', marks: 30 },
  ]);
  assert.deepEqual(parseRubricMarks('| Criterion | Marks |\n|---|---|\n| Design | 50 |\n| Delivery | 50 |'), [
    { criterion: 'Design', marks: 50 },
    { criterion: 'Delivery', marks: 50 },
  ]);
});

test('returns nothing when the rubric does not list marks', () => {
  assert.deepEqual(parseRubricMarks('Clear explanation of choices. Good use of evidence.'), []);
  assert.deepEqual(parseRubricMarks('1. Only one criterion — 100 marks'), []);
});
