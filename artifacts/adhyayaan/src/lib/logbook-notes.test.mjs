import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryFromSearch, initials, noteCharsLeft, noteTime } from './logbook-notes.ts';

test('noteTime shows India time, and the year only for other years', () => {
  const now = new Date('2026-12-14T06:00:00Z');
  assert.equal(noteTime('2026-12-03T10:45:00Z', now), '3 Dec, 4:15 pm');
  assert.match(noteTime('2025-12-03T10:45:00Z', now), /2025/);
  assert.equal(noteTime('not a date', now), '');
});

test('initials uses first and last names', () => {
  assert.equal(initials('Anita Roy'), 'AR');
  assert.equal(initials('Anita Kumari Roy'), 'AR');
  assert.equal(initials('anita'), 'A');
  assert.equal(initials('  '), '?');
});

test('noteCharsLeft counts like the server, after trimming', () => {
  assert.equal(noteCharsLeft('  hello  '), 495);
});

test('entryFromSearch reads a safe entry id', () => {
  assert.equal(entryFromSearch('?entry=3f2a-91bc'), '3f2a-91bc');
  assert.equal(entryFromSearch('?entry=<script>'), null);
  assert.equal(entryFromSearch(''), null);
});
