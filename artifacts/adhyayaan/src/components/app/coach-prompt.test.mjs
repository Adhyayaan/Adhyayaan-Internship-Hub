import test from 'node:test';
import assert from 'node:assert/strict';
import { coachMessage, followUp } from './coach-prompt.ts';

test('coachMessage carries the language, context, last answer and request', () => {
  const m = coachMessage({ lang: 'bn', contextLabel: 'Module 1', context: '  notes  ', lastAnswer: 'earlier', request: 'Explain' });
  assert.match(m, /Respond in Bangla/);
  assert.match(m, /--- Context \(Module 1\) ---\nnotes\n/);
  assert.match(m, /--- Your previous answer in this conversation ---\nearlier/);
  assert.ok(m.endsWith('--- Student request ---\nExplain'));
});

test('empty context and long input are handled', () => {
  const m = coachMessage({ lang: 'en', contextLabel: 'x', context: ' ', request: 'r' });
  assert.match(m, /\(no additional context\)/);
  assert.doesNotMatch(m, /previous answer/);
  assert.ok(coachMessage({ lang: 'en', contextLabel: 'x', context: 'a'.repeat(20000), request: 'r' }).length <= 11800 + 30);
  assert.match(followUp('b'.repeat(3000)), /trimmed for length/);
});
