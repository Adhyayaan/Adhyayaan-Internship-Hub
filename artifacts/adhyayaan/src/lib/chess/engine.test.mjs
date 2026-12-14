import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { Position, perft, search, levelOptions, squareName } from './engine.ts';

// Published perft counts (chessprogramming.org "Perft Results"). They exercise castling, en passant,
// promotion, pins and discovered checks.
const PERFT = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

for (const [fen, counts] of PERFT) {
  test(`perft matches published counts: ${fen.split(' ')[0]}`, () => {
    counts.forEach((expected, i) => assert.equal(perft(new Position(fen), i + 1), expected, `depth ${i + 1}`));
  });
}

test('legal moves match chess.js along random games', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let g = 0; g < 20; g++) {
    const game = new Chess();
    for (let ply = 0; ply < 120 && !game.isGameOver(); ply++) {
      const ours = new Position(game.fen()).legalMoves().map((m) => squareName(m.from) + squareName(m.to) + (m.promo ? '  nbrq'[m.promo & 7] : '')).sort();
      const theirs = game.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort();
      assert.deepEqual(ours, theirs, game.fen());
      const moves = game.moves();
      game.move(moves[Math.floor(rand() * moves.length)]);
    }
  }
});

test('search finds a mate in one', () => {
  const r = search('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', { depth: 2 });
  assert.deepEqual(r.move, { from: 'a1', to: 'a8' });
});

test('search takes a free queen and avoids losing its own', () => {
  assert.deepEqual(search('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', { depth: 2 }).move, { from: 'd2', to: 'd5' });
  // Black's queen is attacked by the knight; every level-3 search moves it to safety.
  const r = search('4k3/8/8/3q4/8/4N3/8/4K3 b - - 0 1', { depth: 3 });
  assert.equal(r.move.from, 'd5');
  const after = new Chess('4k3/8/8/3q4/8/4N3/8/4K3 b - - 0 1');
  after.move(r.move);
  assert.ok(!after.moves({ verbose: true }).some((m) => m.captured === 'q'), 'queen is safe after the move');
});

test('search promotes to a queen', () => {
  assert.deepEqual(search('8/4P3/8/8/8/k7/8/K7 w - - 0 1', { depth: 2 }).move, { from: 'e7', to: 'e8', promotion: 'q' });
});

test('search returns no move when the game is over', () => {
  assert.equal(search('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', { depth: 2 }).move, null); // checkmate
  assert.equal(search('7k/8/6QK/8/8/8/8/8 b - - 0 1', { depth: 2 }).move, null); // stalemate
});

test('the hard level finishes a full depth-4 search from the opening in time', () => {
  const started = Date.now();
  const r = search('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', levelOptions('hard'));
  assert.equal(r.depth, 4);
  assert.ok(Date.now() - started < 9000);
  assert.ok(new Chess().moves({ verbose: true }).some((m) => m.from === r.move.from && m.to === r.move.to));
});

test('levels set depth and noise', () => {
  assert.ok([1, 2].includes(levelOptions('easy', () => 0.3).depth));
  assert.equal(levelOptions('medium').depth, 3);
  assert.equal(levelOptions('hard').depth, 4);
  assert.ok(levelOptions('easy').noise > levelOptions('medium').noise);
});

test('a winning engine avoids repeating a position', () => {
  // White is a rook up. Ra1-a2 back to a1 would repeat; with the earlier position given, the engine plays on.
  const start = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
  const r = search(start, { depth: 2, history: ['4k3/8/8/8/8/8/R7/4K3 w - - 0 1'] });
  const game = new Chess(start); game.move(r.move);
  assert.notEqual(game.fen().split(' ')[0], '4k3/8/8/8/8/8/R7/4K3');
});
