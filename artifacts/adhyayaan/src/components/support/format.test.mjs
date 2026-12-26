import test from 'node:test';
import assert from 'node:assert/strict';
import { firstInRun, messagePreview, messagesByDay, toneIndex, upsertMessage } from './format.ts';

const msg = (id, at, extra = {}) => ({ id, createdAt: at, senderId: 'a', senderName: 'Asha', kind: 'text', body: 'hello', attachments: [], deletedAt: null, ...extra });

test('upsertMessage replaces by id and keeps time order', () => {
  const list = [msg('1', '2026-01-01T10:00:00Z'), msg('3', '2026-01-01T12:00:00Z')];
  const next = upsertMessage(list, msg('2', '2026-01-01T11:00:00Z'));
  assert.deepEqual(next.map((m) => m.id), ['1', '2', '3']);
  assert.equal(upsertMessage(next, msg('2', '2026-01-01T11:00:00Z', { body: 'edited' })).find((m) => m.id === '2').body, 'edited');
});

test('messagesByDay hides question responses and filters by sender, text or file', () => {
  const list = [msg('1', '2026-01-01T10:00:00Z'), msg('2', '2026-01-01T10:01:00Z', { kind: 'question_response' }),
    msg('3', '2026-01-02T10:00:00Z', { body: '', attachments: [{ fileName: 'budget.csv' }] })];
  assert.equal([...messagesByDay(list, '').values()].flat().length, 2);
  assert.deepEqual([...messagesByDay(list, 'BUDGET').values()].flat().map((m) => m.id), ['3']);
});

test('a run breaks on a new sender, a question or a five-minute gap', () => {
  const a = msg('1', '2026-01-01T10:00:00Z');
  assert.equal(firstInRun(msg('2', '2026-01-01T10:04:00Z'), a), false);
  assert.equal(firstInRun(msg('2', '2026-01-01T10:06:00Z'), a), true);
  assert.equal(firstInRun(msg('2', '2026-01-01T10:01:00Z', { senderId: 'b' }), a), true);
  assert.equal(firstInRun(msg('2', '2026-01-01T10:01:00Z', { kind: 'question' }), a), true);
});

test('previews and tones', () => {
  assert.equal(messagePreview(msg('1', 'x', { body: '', attachments: [{}] })), 'Shared an attachment');
  assert.equal(messagePreview(msg('1', 'x', { deletedAt: 'y' })), 'Message deleted');
  assert.equal(toneIndex('group-1', 4), toneIndex('group-1', 4));
});
