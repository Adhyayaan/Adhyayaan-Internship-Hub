import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conflicts, erase, formatTime, loadGame, newGame, place, redo, remaining, report, saveGame, takeHint, toggleNote, undo } from './game.ts';
import { bit } from './engine.ts';

const parse = (s) => [...s].map((c) => (c === '.' ? 0 : Number(c)));
const made = {
  puzzle: parse('53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79'),
  solution: parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179'),
  clues: 30, level: 'easy',
};
const fresh = (mode = 'limit') => newGame('easy', mode, made);

test('placing digits: right answers clean notes from peers, wrong ones count as mistakes', () => {
  let s = fresh();
  s = toggleNote(s, 3, 4); s = toggleNote(s, 3, 6); s = toggleNote(s, 30, 4);
  assert.equal(s.board.notes[3], bit(4) | bit(6));
  s = place(s, 2, 4); // r1c3 = 4: the 4 note in r1c4 goes, the 4 in r4c4 (different house) stays
  assert.equal(s.board.notes[3], bit(6));
  assert.equal(s.board.notes[30], bit(4));
  assert.equal(s.mistakes, 0);
  s = place(s, 3, 5);
  assert.equal(s.mistakes, 1);
  assert.ok(conflicts(s.board.values).has(3), 'the wrong 5 clashes with the 5 in row 1');
  assert.equal(place(s, 0, 9), s, 'givens cannot change');
});

test('three mistakes end the game unless Zen mode is on', () => {
  let s = fresh();
  for (const d of [1, 2, 3]) s = place(s, 2, d);
  assert.equal(s.status, 'lost');
  assert.equal(report(s).completed, false);
  let z = fresh('zen');
  for (const d of [1, 2, 3, 5, 6]) z = place(z, 2, d);
  assert.equal(z.status, 'playing');
  assert.equal(z.mistakes, 5);
});

test('undo and redo step through entries and notes', () => {
  let s = fresh();
  s = place(s, 2, 4); s = toggleNote(s, 3, 6); s = erase(s, 2);
  assert.equal(s.board.values[2], 0);
  s = undo(s); assert.equal(s.board.values[2], 4);
  s = undo(s); assert.equal(s.board.notes[3], 0);
  s = redo(s); assert.equal(s.board.notes[3], bit(6));
  s = place(s, 5, 8); assert.equal(s.future.length, 0, 'a new entry clears redo');
});

test('hints reveal a square, are capped at three and survive undo', () => {
  let s = fresh();
  s = place(s, 3, 6);
  const r = takeHint(s, 2);
  assert.equal(r.hint.cell, 2); assert.equal(r.state.board.values[2], 4); assert.equal(r.state.hints, 1);
  s = undo(undo(r.state));
  assert.equal(s.board.values[2], 4, 'undo does not take back the hint');
  s = takeHint(s, null).state; s = takeHint(s, null).state;
  assert.equal(s.hints, 3);
  assert.equal(takeHint(s, null).hint, null);
});

test('remaining counts and finishing the puzzle', () => {
  let s = fresh();
  assert.equal(remaining(s)[5], 9 - made.puzzle.filter((v) => v === 5).length);
  made.solution.forEach((d, i) => { if (!made.puzzle[i]) s = place(s, i, d); });
  assert.equal(s.status, 'won');
  assert.deepEqual(remaining(s).slice(1), new Array(9).fill(0));
  assert.deepEqual(report({ ...s, elapsedMs: 61_400 }), { difficulty: 'easy', timeElapsed: 61, mistakes: 0, hintsUsed: 0, completed: true });
});

test('saving and resuming', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  let s = toggleNote(place(fresh(), 2, 4), 3, 6);
  s = { ...s, elapsedMs: 42_000, mistakes: 1 };
  saveGame(s, storage);
  const back = loadGame(storage);
  assert.deepEqual(back.board, s.board);
  assert.equal(back.elapsedMs, 42_000);
  assert.equal(back.mistakes, 1);
  store.set('adhyayaan.sudoku.v1', '{"status":"playing","puzzle":[1]}');
  assert.equal(loadGame(storage), null, 'bad data is ignored');
  saveGame({ ...s, status: 'won' }, storage);
  assert.equal(store.size, 0, 'finished games are not kept');
});

test('formatTime', () => {
  assert.equal(formatTime(65_900), '1:05');
  assert.equal(formatTime(3_725_000), '1:02:05');
});
