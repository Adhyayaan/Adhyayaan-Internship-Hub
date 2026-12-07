import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeTurn, soundsUnfinished } from './live-turns.ts';

const en = (transcript, durationMs = 900) => judgeTurn({ transcript, durationMs, language: 'en' });

test('silence, fillers and invented phrases get no answer', () => {
  for (const noise of ['', '   ', '...', '?', 'Hmm.', 'Um, uh…', 'mm hmm', 'ham', 'Thank you.', 'you', 'Thanks for watching!', 'Bye.', 'The.', 'and']) {
    assert.equal(en(noise), 'ignore', JSON.stringify(noise));
  }
});

test('real answers get an answer, including short ones', () => {
  for (const answer of ['Yes.', 'No.', 'Okay.', 'No, I have not.', 'Okay, sure.', 'Python.', 'Kolkata', '60', 'Why?', 'I am a final year BCom student.', 'Can you repeat the question?', 'Thank you so much for this.']) {
    assert.equal(en(answer), 'reply', answer);
  }
  assert.equal(judgeTurn({ transcript: 'হ্যাঁ', durationMs: 900, language: 'bn' }), 'reply');
  assert.equal(judgeTurn({ transcript: 'हाँ', durationMs: 900, language: 'hi' }), 'reply');
});

test('text in a script the learner is not using is noise', () => {
  assert.equal(en('감사합니다'), 'ignore');
  assert.equal(en('Продолжение следует'), 'ignore');
  assert.equal(judgeTurn({ transcript: 'আমি কমার্স নিয়ে পড়ছি', durationMs: 2000, language: 'bn' }), 'reply');
  assert.equal(judgeTurn({ transcript: 'मैं कॉमर्स पढ़ रहा हूँ', durationMs: 2000, language: 'hi' }), 'reply');
  assert.equal(judgeTurn({ transcript: 'আমি project করেছি', durationMs: 2000, language: 'bn' }), 'reply');
  assert.equal(en('আমি কমার্স নিয়ে পড়ছি'), 'ignore');
});

test('a turn that trails off sounds unfinished', () => {
  for (const cut of ['I worked on a survey and', 'My strength is,', 'I chose commerce because', 'I like data', 'আমি কমার্স পড়ছি কারণ']) assert.equal(soundsUnfinished(cut), true, cut);
  for (const whole of ['I worked on a survey.', 'Why?', 'I am from Kolkata!', 'আমি কমার্স পড়ছি।', '']) assert.equal(soundsUnfinished(whole), false, whole);
});
