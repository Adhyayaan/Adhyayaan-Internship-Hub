import test from 'node:test';
import assert from 'node:assert/strict';
import { cueAt, parseVtt } from './vtt.ts';

test('parses cues with hours, ids, settings and tags', () => {
  const cues = parseVtt('WEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.500 align:start\r\nHello <b>there</b>\r\n\r\n00:04.000 --> 00:06.000\nSecond\nline\n\nNOTE skip me\n');
  assert.deepEqual(cues, [{ start: 1, end: 3.5, text: 'Hello there' }, { start: 4, end: 6, text: 'Second\nline' }]);
  assert.equal(cueAt(cues, 2), 'Hello there');
  assert.equal(cueAt(cues, 3.5), '');
  assert.equal(cueAt(cues, 5), 'Second\nline');
});
