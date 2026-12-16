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

test('the guide-notes digest is due from 18:00 India time', async () => {
  const { logNoteDigestDay } = await import('./logbook-note-rules.ts');
  assert.equal(logNoteDigestDay(new Date('2026-12-16T12:29:00Z')), null); // 17:59 IST
  assert.equal(logNoteDigestDay(new Date('2026-12-16T12:30:00Z')), '2026-12-16'); // 18:00 IST
  assert.equal(logNoteDigestDay(new Date('2026-12-16T18:29:00Z')), '2026-12-16'); // 23:59 IST
  assert.equal(logNoteDigestDay(new Date('2026-12-16T18:30:00Z')), null); // 00:00 IST next day
});

test('consecutive digests cover back-to-back windows ending at 18:00 IST, never more than 7 days back', async () => {
  const { logNoteDigestWindow } = await import('./logbook-note-rules.ts');
  const iso = (w) => [w.from.toISOString(), w.to.toISOString()];
  assert.deepEqual(iso(logNoteDigestWindow('2026-12-16', null)), ['2026-12-15T12:30:00.000Z', '2026-12-16T12:30:00.000Z']);
  assert.deepEqual(iso(logNoteDigestWindow('2026-12-16', '2026-12-15')), ['2026-12-15T12:30:00.000Z', '2026-12-16T12:30:00.000Z']);
  assert.deepEqual(iso(logNoteDigestWindow('2026-12-16', '2026-12-13')), ['2026-12-13T12:30:00.000Z', '2026-12-16T12:30:00.000Z']); // missed days are caught up
  assert.deepEqual(iso(logNoteDigestWindow('2026-12-16', '2026-11-01')), ['2026-12-09T12:30:00.000Z', '2026-12-16T12:30:00.000Z']);
});

test('the Resend idempotency key is stable per learner and day', async () => {
  const { logNoteDigestKey, LOG_NOTE_DIGEST_LEASE_MS } = await import('./logbook-note-rules.ts');
  assert.equal(logNoteDigestKey('u1', '2026-12-16'), 'logbook-notes-digest/u1/2026-12-16');
  assert.notEqual(logNoteDigestKey('u1', '2026-12-16'), logNoteDigestKey('u1', '2026-12-17'));
  assert.ok(LOG_NOTE_DIGEST_LEASE_MS > 15_000 && LOG_NOTE_DIGEST_LEASE_MS < 24 * 60 * 60_000);
});
