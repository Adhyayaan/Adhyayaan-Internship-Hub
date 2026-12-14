import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  boardResult, canStillMate, captures, formatClock, loadPrefs, moveRows, moveSound, resignResult, timeoutResult, undoPlies,
} from './game.ts';

const play = (moves, fen) => { const c = new Chess(fen); for (const m of moves) c.move(m); return c; };

test('boardResult detects every way a game ends on the board', () => {
  assert.deepEqual(boardResult(play(['f3', 'e5', 'g4', 'Qh4#'])), { result: '0-1', winner: 'b', reason: 'by checkmate', title: 'Black wins' });
  assert.match(boardResult(new Chess('7k/8/6QK/8/8/8/8/8 b - - 0 1')).reason, /stalemate/);
  assert.match(boardResult(new Chess('8/8/4k3/8/8/3NK3/8/8 w - - 0 1')).reason, /insufficient material/);
  assert.match(boardResult(play(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'])).reason, /threefold/);
  assert.match(boardResult(new Chess('8/8/4k3/8/8/3RK3/8/8 w - - 100 80')).reason, /50-move/);
  assert.equal(boardResult(new Chess()), null);
});

test('resigning and running out of time', () => {
  assert.equal(resignResult('w').result, '0-1');
  const kingsAndRook = new Chess('8/8/4k3/8/8/3RK3/8/8 w - - 0 1').board();
  assert.equal(timeoutResult(kingsAndRook, 'b').result, '1-0');
  assert.equal(timeoutResult(kingsAndRook, 'w').result, '1/2-1/2', 'Black has only a king, so cannot win on time');
  const knightOnly = new Chess('8/8/4k3/8/8/3NK3/8/8 w - - 0 1').board();
  assert.equal(canStillMate(knightOnly, 'w'), false);
});

test('captures lists pieces taken and the material lead, counting promotions', () => {
  const c = play(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxg2']);
  const r = captures(c.history({ verbose: true }), c.board());
  assert.deepEqual(r.byWhite, ['p']);
  assert.deepEqual(r.byBlack, ['p', 'p']);
  assert.equal(r.lead, -1);
});

test('moveRows pairs moves into numbered rows', () => {
  assert.deepEqual(moveRows(['e4', 'e5', 'Nf3']).map((r) => [r.n, r.white, r.black]), [[1, 'e4', 'e5'], [2, 'Nf3', null]]);
  assert.deepEqual(moveRows(['e5', 'Nf3'], true).map((r) => [r.n, r.white, r.black]), [[1, null, 'e5'], [2, 'Nf3', null]]);
});

test('undo takes back one ply in pass-and-play and a full turn against the computer', () => {
  assert.equal(undoPlies('local', 5, 'b', 'w'), 1);
  assert.equal(undoPlies('ai', 4, 'w', 'w'), 2, 'player to move: computer reply and player move');
  assert.equal(undoPlies('ai', 3, 'b', 'w'), 1, 'computer thinking: just the player move');
  assert.equal(undoPlies('ai', 1, 'b', 'b'), 0, 'only the computer opening move: nothing to take back');
  assert.equal(undoPlies('ai', 0, 'w', 'w'), 0);
});

test('formatClock shows minutes, and tenths in the last 20 seconds', () => {
  assert.equal(formatClock(5 * 60_000), '5:00');
  assert.equal(formatClock(61_001), '1:02');
  assert.equal(formatClock(9_450), '0:09.4');
  assert.equal(formatClock(-5), '0:00.0');
});

test('moveSound names the event', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(moveSound(c.move('O-O')), 'castle');
  assert.equal(moveSound(play(['e4', 'd5', 'exd5']).history({ verbose: true }).at(-1)), 'capture');
  assert.equal(moveSound(play(['e4', 'f5', 'Qh5+']).history({ verbose: true }).at(-1)), 'check');
  assert.equal(moveSound(play(['e4']).history({ verbose: true }).at(-1)), 'move');
});

test('loadPrefs falls back on missing or bad data', () => {
  assert.equal(loadPrefs({ getItem: () => null }).theme, 'wood');
  assert.equal(loadPrefs({ getItem: () => '{not json' }).setup.mode, 'ai');
  const saved = loadPrefs({ getItem: () => JSON.stringify({ theme: 'slate', muted: true, setup: { mode: 'local', time: 'blitz5', level: 'nope' } }) });
  assert.deepEqual([saved.theme, saved.muted, saved.setup.mode, saved.setup.time, saved.setup.level], ['slate', true, 'local', 'blitz5', 'medium']);
});
