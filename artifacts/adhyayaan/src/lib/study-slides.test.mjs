import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLessonDeck, orderedLessons, splitLabel } from './study-slides.ts';
import { slideCopy } from './study-slide-copy.ts';
import en from './study-slide-copy/en.json' with { type: 'json' };
import bn from './study-slide-copy/bn.json' with { type: 'json' };
import hi from './study-slide-copy/hi.json' with { type: 'json' };

const lesson = {
  id: 'a',
  title: 'Ask a clear question',
  questions: { understand: 'What makes a question clear?', apply: 'Draft a question.', analyze: 'How would you check it?' },
  blocks: [],
};

test('the lesson picker follows the reader across chapters, including repeated titles', () => {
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
  const [slide] = buildLessonDeck({ ...lesson, title: 'প্রশ্ন তৈরি', blocks: [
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
  const [slide] = buildLessonDeck({ ...lesson, blocks: [{ type: 'glossary', terms }] });
  assert.deepEqual(slide.points.map(point => point.title), ['A', 'B', 'C']);
  assert.equal(slide.takeaway, lesson.questions.understand);
});

test('uses the protected study image path, rejecting invalid header filenames', () => {
  const [slide] = buildLessonDeck({ ...lesson, headerImage: { name: 'survey-1.webp', alt: 'Questionnaire' } }, '/app/');
  assert.deepEqual(slide.image, { src: '/app/api/study-images/survey-1.webp', alt: 'Questionnaire' });
  assert.equal(buildLessonDeck({ ...lesson, headerImage: { name: '../secret.png' } })[0].image, undefined);
});

test('quick check skips unsuitable questions and preserves zero-based answers', () => {
  const question = { prompt: 'Which comes first?', options: ['Plan', 'Collect'], answer: 0, explanation: 'Plan first.' };
  const questions = [{ ...question, answer: 4 }, { ...question, prompt: 'word '.repeat(60) }, question];
  assert.deepEqual(buildLessonDeck({ ...lesson, blocks: [{ type: 'quiz', questions }] }).at(-1).quiz, question);
  assert.equal(buildLessonDeck(lesson).at(-1).quiz, undefined);
});

test('one lesson produces a sequence of distinct slides from its own content', () => {
  const deck = buildLessonDeck({ ...lesson, headerImage: { name: 'start.webp' }, blocks: [
    { type: 'visual', heading: 'Plan', labels: ['Ask', 'Check'] },
    { type: 'visual', heading: 'Review', labels: ['Edit', 'Share'] },
    { type: 'worked_example', heading: 'An example', steps: [{ title: 'Pick a topic', body: 'Start with one idea.' }] },
    { type: 'glossary', heading: 'Vocabulary', terms: Array.from('abcdef', term => ({ term, definition: 'Meaning of ' + term })) },
    { type: 'checklist', heading: 'Review your draft', items: ['I chose a topic.', 'I checked the wording.'] },
    { type: 'quiz', questions: [{ prompt: 'Ready?', options: ['Yes', 'No'], answer: 0, explanation: 'Good.' }] },
  ] });
  assert.deepEqual(deck.map(s => s.id), ['overview', 'visual-0', 'visual-1', 'example-0', 'concepts', 'practice', 'quiz']);
  assert.deepEqual(deck[1].diagram.labels, ['Ask', 'Check']);
  assert.deepEqual(deck[2].diagram.labels, ['Edit', 'Share']);
  assert.deepEqual(deck[4].points.map(p => p.title), ['d', 'e', 'f']);
  assert.equal(deck[5].items.length, 2);
  assert.equal(buildLessonDeck(lesson).some(s => s.title === 'Plan'), false);
});

test('topic IDs match across translations even when wording changes', () => {
  const deck = (heading, items) => buildLessonDeck({ ...lesson, blocks: [{ type: 'checklist', heading, items }] });
  const en = deck('Review', ['Check the wording.']);
  const bn = deck('যাচাই করো', ['প্রশ্নটি পড়ো।']);
  assert.deepEqual(en.map(s => s.id), bn.map(s => s.id));
  assert.deepEqual(bn.at(-1).items, ['প্রশ্নটি পড়ো।']);
});

test('plain lessons have a separate reflection slide without repeating the opening prompt', () => {
  const deck = buildLessonDeck(lesson);
  assert.deepEqual(deck.map(s => s.id), ['overview', 'reflect']);
  assert.deepEqual(deck[1].items, [lesson.questions.apply, lesson.questions.analyze]);
});

test('long worked examples keep every step in order and end with the conclusion', () => {
  const steps = Array.from({ length: 7 }, (_, i) => ({ title: String(i + 1), body: 'Explanation' }));
  const deck = buildLessonDeck({ ...lesson, blocks: [
    { type: 'worked_example', heading: 'Example', steps, takeaway: 'Conclusion' },
  ] });
  const pages = deck.filter(s => s.kind === 'example');
  assert.deepEqual(pages.map(s => s.start), [0, 3, 5]);
  assert.deepEqual(pages.flatMap(s => s.points.map(p => p.title)), steps.map(step => step.title));
  assert.equal(pages.at(-1).takeaway, 'Conclusion');
});

test('diagram labels split into a short title and a note, in any language', () => {
  assert.deepEqual(splitLabel('Integrity: true and complete?'), { title: 'Integrity', note: 'true and complete?' });
  assert.deepEqual(splitLabel('GSTR-1 (by the 11th)'), { title: 'GSTR-1', note: 'by the 11th' });
  assert.deepEqual(splitLabel('খতিয়ান (হিসাব অনুযায়ী)'), { title: 'খতিয়ান', note: 'হিসাব অনুযায়ী' });
  assert.deepEqual(splitLabel('Trial balance'), { title: 'Trial balance', note: '' });
  const [slide] = buildLessonDeck({ ...lesson, blocks: [{ type: 'visual', visualKind: 'comparison', labels: ['A: one', 'B: two'] }] });
  assert.equal(slide.diagram.compare, true);
  assert.equal(slide.diagram.flow, false);
});

test('scenario steps keep their opening sentence, the full story on request and the principle as a tag', () => {
  const story = 'Her uncle runs a shop. He asks her to file his GST return this month and offers his portal password. Ritika thanks him and says no, because filing is his legal act.';
  const deck = buildLessonDeck({ ...lesson, blocks: [{ type: 'worked_example', heading: 'Moments', steps: [
    { title: 'A request', body: story + ' (Competence and behaviour.)' },
    { title: 'Short', body: 'One clear sentence. Another short one.' },
  ] }] });
  const [first, second] = deck.find(s => s.kind === 'example').points;
  assert.deepEqual(first, { title: 'A request', detail: 'Her uncle runs a shop.', full: story, tag: 'Competence and behaviour' });
  assert.equal(second.detail, 'One clear sentence. Another short one.');
  assert.equal(second.full, undefined);
  assert.equal(second.tag, undefined);
});

test('all survey and accounting slides have matching editorial coverage in three languages', () => {
  const ids = Object.keys(en.lessons);
  assert.equal(ids.filter(id => id.startsWith('01-')).length, 47);
  assert.equal(ids.filter(id => id.startsWith('07-')).length, 26);
  for (const [language, edition] of Object.entries({ en, bn, hi })) {
    assert.deepEqual(Object.keys(edition.lessons).sort(), [...ids].sort());
    for (const id of ids) {
      const copy = slideCopy(language, id, edition.lessons[id].sourceTitle);
      const original = en.lessons[id];
      assert.ok(copy.title && copy.takeaway, id);
      assert.equal(copy.visuals?.length, original.visuals?.length, id);
      assert.equal(copy.mistakes?.length, original.mistakes?.length, id);
      assert.equal(!!copy.feedback, !!original.feedback, id);
      assert.equal(copy.questionIndex, slideCopy('en', id, original.sourceTitle).questionIndex);
      for (const line of [copy.title, copy.takeaway, ...(copy.visuals ?? []), copy.feedback?.text ?? '']) {
        assert.doesNotMatch(line, /…|�/u);
      }
    }
  }
});

test('only apply reviewed words to the right lesson, edition and complete words', () => {
  const id = '01-1-l1';
  const heading = bn.lessons[id].sourceTitle;
  assert.equal(slideCopy('bn', id, 'A new lesson'), undefined);
  assert.equal(slideCopy('bn', '10-1-l1', heading), undefined);
  assert.equal(slideCopy('hi', id, heading), undefined);
  assert.equal(slideCopy('fr', id, heading), undefined);
  const copy = slideCopy('bn', id, heading);
  assert.equal(copy.text('সার্ভে (A1) সার্ভের সার্ভেগুলি'), 'সমীক্ষা (A1) সমীক্ষার সার্ভেগুলি');
  assert.equal(copy.term('CORREL'), 'CORREL');
  assert.equal(copy.text('GSTR-1 ₹10,620'), 'GSTR-1 ₹10,620');
  assert.equal(slideCopy('hi', id, hi.lessons[id].sourceTitle).text('बासी चेक'), 'समय सीमा पार कर चुका चेक');
});

test('reviewed decks keep glossary order and quiz answers, and drop feedback for a changed question', () => {
  const id = '01-1-l2';
  const copy = slideCopy('en', id, en.lessons[id].sourceTitle);
  const definition = 'A long definition '.repeat(10).trim() + '.';
  const terms = ['First', 'Second', 'Third', 'Fourth'].map((term, i) => ({ term, definition: i ? term : definition }));
  const questions = Array.from({ length: 4 }, (_, i) => ({
    prompt: 'Question ' + i, options: ['A', 'B'], answer: 1, explanation: 'New explanation.',
  }));
  const deck = () => buildLessonDeck({ ...lesson, id, blocks: [
    { type: 'glossary', terms }, { type: 'quiz', questions },
  ] }, '/', 'en', () => copy);
  assert.deepEqual(deck()[0].points.map(p => p.title), ['First', 'Second', 'Third']);
  assert.equal(deck()[0].points[0].detail, definition);
  assert.deepEqual(deck().at(-1).quiz, questions[3]);
  questions[3].prompt = copy.feedback.prompt;
  assert.equal(deck().at(-1).quiz.explanation, copy.feedback.text);
  questions[3].answer = -1;
  assert.deepEqual(deck().at(-1).quiz, questions[0]);
});
