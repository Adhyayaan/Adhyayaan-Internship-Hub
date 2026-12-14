import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginnerTip, explainMove, loosePieces } from './coach.ts';

test('explainMove gives reasons a beginner can follow', () => {
  const mate = explainMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { from: 'a1', to: 'a8' });
  assert.match(mate.reasons[0], /checkmate/);
  const grab = explainMove('rnb1kbnr/pppp1ppp/8/4p3/3P3q/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3', { from: 'd1', to: 'd3' });
  assert.ok(grab);
  const capture = explainMove('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { from: 'e4', to: 'd5' });
  assert.match(capture.reasons.join(' '), /captures a pawn/);
  const develop = explainMove('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', { from: 'g1', to: 'f3' });
  assert.match(develop.reasons.join(' '), /develops your knight/);
  const castle = explainMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 12', { from: 'e1', to: 'g1' });
  assert.match(castle.reasons[0], /Castling/);
  assert.equal(explainMove('8/8/8/8/8/8/8/K6k w - - 0 1', { from: 'a1', to: 'a5' }), null, 'illegal move');
});

test('loose pieces and beginner tips', () => {
  // White knight on e5 attacked by the d6 pawn and unprotected.
  const fen = 'rnbqkb1r/ppp2ppp/3p1n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
  assert.deepEqual(loosePieces(fen, 'w').map((p) => p.square), ['e5', 'e4'], 'knight first (more valuable), then the e4 pawn hit by Nf6');
  assert.equal(beginnerTip(fen).tone, 'warn');
  assert.match(beginnerTip(fen).text, /knight on e5/);
  assert.match(beginnerTip('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').text, /centre pawn/);
  assert.match(beginnerTip('rnbqkbnr/ppppp2p/5p2/6p1/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3').text, /checkmate in one/);
  assert.match(beginnerTip('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3') === null ? 'none' : 'game over handled', /none/);
});
