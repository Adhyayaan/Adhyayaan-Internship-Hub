import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLogNote, LOG_NOTE_MAX, logNoteNotification } from './logbook-note-rules.ts';

test('cleanLogNote trims, tidies blank lines and keeps the text', () => {
  assert.deepEqual(cleanLogNote('  Good detail on the survey.  \r\n\r\n\r\n\r\nAdd the sample size next time.   '), { ok: true, body: 'Good detail on the survey.\n\nAdd the sample size next time.' });
});

test('cleanLogNote rejects empty and over-long notes', () => {
  assert.equal(cleanLogNote(' \n\t ').ok, false);
  assert.equal(cleanLogNote('a'.repeat(LOG_NOTE_MAX)).ok, true);
  const long = cleanLogNote('a'.repeat(LOG_NOTE_MAX + 1));
  assert.equal(long.ok, false);
  assert.match(long.error, /500 characters/);
});

test('logNoteNotification names the guide, the entry and previews the note on one line', () => {
  const n = logNoteNotification('Anita Roy', 'Community Survey', '2026-12-03', 'Nice work.\nNow compare wards.');
  assert.equal(n.title, 'Anita Roy left a note on your logbook');
  assert.equal(n.body, 'Community Survey · 3 Dec entry: “Nice work. Now compare wards.”');
});

test('logNoteNotification shortens long notes', () => {
  const n = logNoteNotification('G', 'C', '2026-01-15', 'word '.repeat(60));
  assert.ok(n.body.endsWith('…”'));
  assert.ok(n.body.length < 200);
});
