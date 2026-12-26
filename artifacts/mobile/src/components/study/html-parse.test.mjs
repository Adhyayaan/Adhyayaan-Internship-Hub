import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml, studyImageName, textOf } from './html-parse.ts';

test('parseHtml builds a tree with classes, void elements and entities', () => {
  const tree = parseHtml('<section class="fieldbook-card"><h2>Tom &amp; Jerry</h2><!-- study-block:1 --><p>One<br>two <strong>bold</strong></p><img src="/study/map-1.svg" alt="A map"></section>');
  assert.equal(tree.length, 1);
  const section = tree[0];
  assert.equal(section.cls, 'fieldbook-card');
  assert.deepEqual(section.children.map((c) => c.tag), ['h2', 'p', 'img']);
  assert.equal(textOf(section.children[0]), 'Tom & Jerry');
  assert.equal(textOf(section.children[1]), 'One\ntwo bold');
  assert.equal(section.children[2].attrs.alt, 'A map');
  assert.equal(studyImageName(section.children[2].attrs.src), 'map-1.svg');
  assert.equal(studyImageName('https://evil.example/x.png'), undefined);
});

test('parseHtml closes unclosed elements at their parent', () => {
  const [ul] = parseHtml('<ul><li>a<li>b</ul><p>c</p>');
  assert.equal(ul.tag, 'ul');
  assert.equal(textOf(ul), 'ab');
});
