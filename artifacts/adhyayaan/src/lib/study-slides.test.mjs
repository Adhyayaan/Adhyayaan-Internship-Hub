import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudySlide, orderedLessons } from './study-slides.ts';

const lesson = {
  id: 'a',
  title: 'Ask a clear question',
  questions: { understand: 'What makes a question clear?' },
  blocks: [],
};

test('slide navigation follows the reader across chapters, including repeated titles', () => {
  const order = orderedLessons({ modules: [
    { title: 'Start', lessons: [lesson, { ...lesson, id: 'b' }] },
    { title: 'Empty', lessons: [] },
    { title: 'Finish', lessons: [{ ...lesson, id: 'c' }] },
  ] });
  assert.deepEqual(order.map(({ index, moduleIndex, lessonIndex, lesson }) =>
    [index, moduleIndex, lessonIndex, lesson.id]), [[0, 0, 0, 'a'], [1, 0, 1, 'b'], [2, 2, 0, 'c']]);
});

test('keeps localised diagram labels and one complete thought from a long caption', () => {
  const first = 'প্রশ্নটি সহজ রাখো।';
  const slide = buildStudySlide({ ...lesson, title: 'প্রশ্ন তৈরি', blocks: [
    { type: 'visual', heading: 'ধাপ', visualKind: 'process', labels: ['ভাবো', 'লেখো', 'যাচাই করো'],
      caption: first + ' আরও কিছু কথা।'.repeat(30) },
  ] });
  assert.equal(slide.title, 'প্রশ্ন তৈরি');
  assert.equal(slide.takeaway, first);
  assert.equal(slide.diagram.flow, true);
  assert.deepEqual(slide.diagram.labels, ['ভাবো', 'লেখো', 'যাচাই করো']);
});

test('limits key points to three distinct ideas, preferring concise definitions', () => {
  const terms = ['A', 'A', 'Long', 'B', 'C', 'D'].map(term => ({
    term, definition: term === 'Long' ? 'Long '.repeat(60) : 'Meaning of ' + term,
  }));
  const slide = buildStudySlide({ ...lesson, blocks: [{ type: 'glossary', terms }] });
  assert.deepEqual(slide.points.map(point => point.title), ['A', 'B', 'C']);
  assert.equal(slide.takeaway, lesson.questions.understand);
});

test('uses the protected study image path, rejecting invalid header filenames', () => {
  const slide = buildStudySlide({ ...lesson, headerImage: { name: 'survey-1.webp', alt: 'Questionnaire' } }, '/app/');
  assert.deepEqual(slide.image, { src: '/app/api/study-images/survey-1.webp', alt: 'Questionnaire' });
  assert.equal(buildStudySlide({ ...lesson, headerImage: { name: '../secret.png' } }).image, undefined);
});

test('quick check skips unsuitable questions and preserves zero-based answers', () => {
  const question = { prompt: 'Which comes first?', options: ['Plan', 'Collect'], answer: 0, explanation: 'Plan first.' };
  const questions = [{ ...question, answer: 4 }, { ...question, prompt: 'word '.repeat(60) }, question];
  assert.deepEqual(buildStudySlide({ ...lesson, blocks: [{ type: 'quiz', questions }] }).quiz, question);
  assert.equal(buildStudySlide(lesson).quiz, undefined);
});
