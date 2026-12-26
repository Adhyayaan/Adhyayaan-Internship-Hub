import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inline, markdownBlocks } from './markdown.ts';

test('inline splits bold and code, keeps link text', () => {
  assert.deepEqual(inline('Use **pandas** and `df.head()` — see [docs](https://x.y)'), [
    { text: 'Use ' }, { text: 'pandas', bold: true }, { text: ' and ' }, { text: 'df.head()', code: true }, { text: ' — see docs' },
  ]);
});

test('blocks: heading, paragraph joined across lines, list, quote, code, table', () => {
  const md = '# Brief\nBuild a\nsmall app.\n\n- one\n2. two\n> note\n```\nx = 1\n```\n| Criterion | Marks |\n|---|---|\n| Analysis | 25 |';
  const b = markdownBlocks(md);
  assert.deepEqual(b.map((x) => x.kind), ['heading', 'para', 'item', 'item', 'quote', 'code', 'row', 'row']);
  assert.equal(b[1].inline[0].text, 'Build a small app.');
  assert.equal(b[2].marker, '•');
  assert.equal(b[3].marker, '2.');
  assert.equal(b[5].text, 'x = 1');
  assert.equal(b[6].header, true);
  assert.equal(b[7].header, false);
  assert.deepEqual(b[7].cells.map((c) => c[0].text), ['Analysis', '25']);
});

test('code fences keep their language, so ```visual can be drawn', () => {
  const b = markdownBlocks('Intro\n```visual\n{"type":"flow"}\n```\n```\nplain\n```');
  assert.deepEqual(b.slice(1), [{ kind: 'code', text: '{"type":"flow"}', lang: 'visual' }, { kind: 'code', text: 'plain' }]);
});
