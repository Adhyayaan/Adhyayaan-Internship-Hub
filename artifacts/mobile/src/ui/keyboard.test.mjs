import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardGap } from './keyboard.ts';

test('a normal phone keeps the full gap', () => assert.equal(keyboardGap(900, 148), 148));
test('a short screen gets a third of the room a keyboard leaves', () => assert.equal(keyboardGap(640, 148), 117.33333333333333));
test('a bar riding on the keyboard is always cleared', () => assert.equal(keyboardGap(640, 148, 90), 90 + 87.33333333333333));
test('no room never gives a negative gap', () => assert.equal(keyboardGap(300, 148, 200), 200));
