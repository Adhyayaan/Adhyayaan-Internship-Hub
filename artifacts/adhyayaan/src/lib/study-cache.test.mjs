import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeProgress, readerKey, savedLanguage } from './study-cache.ts';

test('reader cache separates accounts, assigned guides and courses', () => {
  const key = readerKey('01', 'student', 'guide');
  assert.notDeepEqual(key, readerKey('01', 'other', 'guide'));
  assert.notDeepEqual(key, readerKey('01', 'student', 'other'));
  assert.notDeepEqual(key, readerKey('02', 'student', 'guide'));
});

test('saving position preserves other lessons and rejects a delayed older response', () => {
  const original = { progress: [{ lessonId: 'one', read: true }], editionId: 'edition' };
  const visit = { lessonId: 'two', bookmarked: false, updatedAt: '2026-01-01T02:00:00.000Z' };
  const bookmark = { ...visit, bookmarked: true, updatedAt: '2026-01-01T02:00:01.000Z' };
  const updated = mergeProgress(mergeProgress(original, visit), bookmark);
  assert.deepEqual(updated.progress, [original.progress[0], bookmark]);
  assert.equal(updated.editionId, original.editionId);
  assert.equal(mergeProgress(updated, visit), updated);
  assert.equal(original.progress.length, 1);
});

test('language preference must still be available in the current edition', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'bn' } });
    assert.equal(savedLanguage('01', ['en', 'bn']), 'bn');
    assert.equal(savedLanguage('01', ['hi', 'en']), 'en');
    assert.equal(savedLanguage('01', ['hi']), 'hi');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
