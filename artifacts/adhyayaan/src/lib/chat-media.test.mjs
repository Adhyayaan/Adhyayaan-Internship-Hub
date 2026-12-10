import assert from 'node:assert/strict';
import test from 'node:test';
import { chatAttachmentType, chatMediaKind, splitChatLinks, uploadChatCiphertext } from './chat-media.ts';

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

test('large encrypted uploads respect the negotiated part size and report progress', async (t) => {
  const uploaded = [];
  const progress = [];
  const signerUrl = 'https://portal.example.test/upload-content?token=test';
  t.mock.method(globalThis, 'fetch', async (value, options) => {
    const url = new URL(value);
    assert.equal(url.searchParams.get('token'), 'test');
    assert.equal(options.headers['Content-Type'], 'application/octet-stream');
    uploaded.push([url.searchParams.get('part'), Array.from(options.body)]);
    return new Response(null, { status: 204 });
  });
  await uploadChatCiphertext(signerUrl, new Uint8Array([5, 2, 1, 9, 8]), 2, (percent) => progress.push(percent));
  assert.deepEqual(uploaded, [['0', [5, 2]], ['1', [1, 9]], ['2', [8]]]);
  assert.deepEqual(progress, [40, 80, 100]);
});
