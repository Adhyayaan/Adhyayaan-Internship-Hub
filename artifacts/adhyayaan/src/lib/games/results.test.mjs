import assert from 'node:assert/strict';
import test from 'node:test';
import { bestText, chessResult, mathResult, nbackResult, progressByGame, resultText, sudokuResult } from './results.ts';

test('chess results are told from the player’s side', () => {
  assert.equal(chessResult({ winner: 'b' }, 'hard', 'b', 61_400).outcome, 'win');
  assert.equal(chessResult({ winner: 'w' }, 'hard', 'b', 0).outcome, 'loss');
  assert.equal(chessResult({ winner: null }, 'hard', 'b', 0).outcome, 'draw');
});

test('every game is stored under easy, medium or hard', () => {
  const report = { visualAccuracy: 90, audioAccuracy: null, overallScore: 90, duration: 60 };
  assert.deepEqual([1, 2, 3, 7].map((nLevel) => nbackResult({ ...report, nLevel }, 'dual').difficulty), ['easy', 'medium', 'hard', 'hard']);
  const math = { mode: 'sprint', solvedCount: 12, accuracy: 80, avgSecondsPerQuestion: 5, operationBreakdown: {} };
  assert.deepEqual(['warm-up', 'standard', 'olympiad'].map((difficulty) => mathResult({ ...math, difficulty }, 0).difficulty), ['easy', 'medium', 'hard']);
  assert.equal(mathResult({ ...math, difficulty: 'standard' }, 0).outcome, null);
});

test('best and result texts fit how each game is won', () => {
  const level = { difficulty: 'easy', mode: null, played: 3, won: 1, bestScore: null, bestSeconds: 245 };
  assert.equal(bestText({ ...level, game: 'chess' }), '1 of 3 won');
  assert.equal(bestText({ ...level, game: 'sudoku' }), 'Best time 4:05');
  assert.equal(bestText({ ...level, game: 'sudoku', won: 0, bestSeconds: null }), 'Not solved yet');
  assert.equal(bestText({ ...level, game: 'memory-matrix', mode: 'classic', bestScore: 6 }), 'Best level 6');
  assert.equal(resultText({ ...sudokuResult({ difficulty: 'easy', timeElapsed: 245, mistakes: 0, hintsUsed: 0, completed: true }) }), 'Solved in 4:05');
});

test('progress lists only played games, easy first', () => {
  const row = (game, difficulty) => ({ game, difficulty, mode: null, played: 1, won: 0, bestScore: null, bestSeconds: null });
  const groups = progressByGame([row('sudoku', 'hard'), row('sudoku', 'easy'), row('chess', 'medium')]);
  assert.deepEqual(groups.map((g) => [g.game, g.levels.map((l) => l.difficulty)]), [['chess', ['medium']], ['sudoku', ['easy', 'hard']]]);
});
