import test from 'node:test';
import assert from 'node:assert/strict';
import { passages, pickIndianFemaleVoice, sentenceSpans } from './read-along.ts';

const pieces = (text, ...args) => sentenceSpans(text, ...args).map(([a, b]) => text.slice(a, b));

test('text is read one sentence at a time, with closing quotes kept', () => {
  const text = 'A survey is a planned way of collecting information.  You ask \'How do you travel?\' Then you count the answers!';
  assert.deepEqual(pieces(text, 0), [
    'A survey is a planned way of collecting information.',
    "You ask 'How do you travel?'",
    'Then you count the answers!',
  ]);
});

test('short sentences join the next one, and text without a full stop is still read', () => {
  assert.deepEqual(pieces('Wait. Answers collected before approval may not be accepted. Thank them'),
    ['Wait. Answers collected before approval may not be accepted.', 'Thank them']);
  assert.deepEqual(pieces('৯০টি পরিবার। তারা রাস্তার কল ব্যবহার করে।', 0), ['৯০টি পরিবার।', 'তারা রাস্তার কল ব্যবহার করে।']);
  assert.deepEqual(pieces(' … '), []);
});

test('a very long sentence is cut at a space so each piece fits one speech request', () => {
  const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
  const out = pieces(text, 40, 100);
  assert.ok(out.length > 1);
  assert.ok(out.every((piece) => piece.length <= 100));
  assert.equal(out.join(' '), text);
});

test('the device voice prefers an Indian female voice, then a female voice, before an Indian male voice', () => {
  const voices = [
    { name: 'Google US English', lang: 'en-US' },
    { name: 'Rishi', lang: 'en-IN' },
    { name: 'Microsoft Heera - English (India)', lang: 'en_IN' },
    { name: 'Samantha', lang: 'en-US' },
  ];
  assert.equal(pickIndianFemaleVoice(voices, 'en')?.name, 'Microsoft Heera - English (India)');
  assert.equal(pickIndianFemaleVoice(voices.filter((v) => !v.name.includes('Heera')), 'en')?.name, 'Samantha');
  assert.equal(pickIndianFemaleVoice(voices.filter((v) => !/Heera|Samantha/.test(v.name)), 'en')?.name, 'Rishi');
  assert.equal(pickIndianFemaleVoice([{ name: 'Google UK English Female', lang: 'en-GB' }, { name: 'Daniel', lang: 'en-GB' }], 'en')?.name, 'Google UK English Female');
  assert.equal(pickIndianFemaleVoice(voices, 'bn'), undefined);
});

test('sentences are voiced as passages that start at headings and language changes and stay under the limit', () => {
  const en = (text, heading = false) => ({ text, lang: 'en', heading });
  const out = passages([
    en('Why this matters', true), en('A survey asks the same questions.'), en('It counts the answers.'),
    en('Plan the work', true), en('Start early.'), { text: 'শুরু করুন।', lang: 'bn', heading: false },
    en('x'.repeat(40)), en('y'.repeat(40)),
  ], 80);
  assert.deepEqual(out.map((p) => [p.start, p.end]), [[0, 3], [3, 5], [5, 6], [6, 7], [7, 8]]);
  assert.equal(out[0].text, 'Why this matters. A survey asks the same questions. It counts the answers.');
  assert.equal(out[0].marks.length, 3);
  assert.equal(out[0].marks[0], 0);
  assert.ok(out[0].marks[1] > 0 && out[0].marks[1] < out[0].marks[2] && out[0].marks[2] < 1);
});
