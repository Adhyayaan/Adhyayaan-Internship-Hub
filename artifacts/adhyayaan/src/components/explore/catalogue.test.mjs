import test from 'node:test';
import assert from 'node:assert/strict';
import { cardSummary, categoryCounts, disciplineColors, filterCourses, sortCourses } from './catalogue.ts';

const c = (id, o) => ({ id, title: id, description: '', category: 'Education', mode: 'Online', hours: 60, price: 0, disciplines: [], ...o });
const all = [
  c('a', { title: 'GST Basics', hours: 40, price: 900, mode: 'Online / Hybrid', category: 'Business & Finance' }),
  c('b', { title: 'Field Survey', hours: 90, price: 500, mode: 'Field', disciplines: ['Geography'] }),
  c('c', { title: 'Classroom Aide', hours: 60, price: 700 }),
];
const none = { term: '', cat: 'All', dur: 'all', mode: 'all' };
const ids = (l) => l.map((x) => x.id).join('');

test('filters by term (including disciplines), category, duration and mode', () => {
  assert.equal(ids(filterCourses(all, none)), 'abc');
  assert.equal(ids(filterCourses(all, { ...none, term: ' geography ' })), 'b');
  assert.equal(ids(filterCourses(all, { ...none, cat: 'Education' })), 'bc');
  assert.equal(ids(filterCourses(all, { ...none, dur: 'short' })), 'ac');
  assert.equal(ids(filterCourses(all, { ...none, dur: 'long' })), 'b');
  assert.equal(ids(filterCourses(all, { ...none, mode: 'hybrid' })), 'a');
});

test('sorts without mutating catalogue order', () => {
  assert.equal(ids(sortCourses(all, 'short')), 'acb');
  assert.equal(ids(sortCourses(all, 'fee')), 'bca');
  assert.equal(ids(sortCourses(all, 'title')), 'cba');
  assert.equal(ids(all), 'abc');
});

test('counts categories A–Z, themes unknown ones as other, trims the repeated lead', () => {
  assert.deepEqual(categoryCounts(all), [['Business & Finance', 1], ['Education', 2]]);
  assert.equal(disciplineColors(' business & finance ').key, 'business');
  assert.equal(disciplineColors('Astronomy').key, 'other');
  assert.equal(cardSummary({ title: 'GST Basics', description: 'Build practical skills through GST Basics. File returns.' }), 'File returns.');
  assert.equal(cardSummary({ title: 'X', description: 'Plain.' }), 'Plain.');
});
