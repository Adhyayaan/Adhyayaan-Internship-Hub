import assert from 'node:assert/strict';
import test from 'node:test';
import { chatAttachmentType, chatMediaKind, splitChatLinks } from './chat-media.ts';

test('links preserve chat text, balanced URL punctuation, and the destination', () => {
  const message = 'Read (https://en.wikipedia.org/wiki/Cell_(biology)), then www.example.test.\nSee you!';
  const parts = splitChatLinks(message);
  assert.equal(parts.map(({ text }) => text).join(''), message);
  assert.deepEqual(parts.flatMap(({ url }) => url ? [url.href] : []), [
    'https://en.wikipedia.org/wiki/Cell_(biology)',
    'https://www.example.test/',
  ]);
});

test('unsafe schemes, credential URLs, and email addresses stay as text', () => {
  const message = 'javascript:alert(1) data:text/html,hello https://spoof.test@real.test abc@www.example.test';
  assert.deepEqual(splitChatLinks(message), [{ text: message }]);
});

test('chat media recognises mobile file names and only previews supported media types', () => {
  assert.equal(chatAttachmentType({ name: 'clip.MOV', type: '' }), 'video/quicktime');
  assert.equal(chatAttachmentType({ name: 'photo.jpeg', type: 'application/octet-stream' }), 'image/jpeg');
  assert.equal(chatAttachmentType({ name: 'clip.mp4', type: 'text/html' }), 'text/html');
  assert.equal(chatMediaKind('Video/WebM; codecs=vp8'), 'video');
  assert.equal(chatMediaKind('image/webp'), 'image');
  for (const type of ['image/svg+xml', 'text/html', 'application/pdf', 'audio/webm']) {
    assert.equal(chatMediaKind(type), null);
  }
});
