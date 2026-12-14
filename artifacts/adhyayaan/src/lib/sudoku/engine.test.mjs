import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLUE_RANGE, countSolutions, findHint, generate, logicSolve, seededRandom, solve } from './engine.ts';

const parse = (s) => [...s].map((c) => (c === '.' ? 0 : Number(c)));
// A well-known puzzle with one solution.
const CLASSIC = parse('53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79');
const CLASSIC_SOLVED = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

test('solver finds the solution and counts solutions', () => {
  assert.deepEqual(solve(CLASSIC), CLASSIC_SOLVED);
  assert.equal(countSolutions(CLASSIC), 1);
  const open = CLASSIC.slice(); open[0] = 0; open[1] = 0; open[4] = 0; open[9] = 0; open[13] = 0;
  assert.equal(countSolutions(new Array(81).fill(0)), 2, 'an empty grid has many solutions (stops at 2)');
  const clash = CLASSIC.slice(); clash[2] = 5;
  assert.equal(countSolutions(clash), 0, 'clashing givens have none');
});

test('logicSolve finishes an easy puzzle with singles', () => {
  const r = logicSolve(CLASSIC, 0);
  assert.equal(r.solved, true);
  assert.deepEqual(r.grid, CLASSIC_SOLVED);
});

for (const level of ['easy', 'medium', 'hard', 'expert']) {
  test(`${level} puzzles have one solution, the right number of clues and the right difficulty`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const started = Date.now();
      const p = generate(level, seededRandom(seed * 101 + level.length));
      assert.ok(Date.now() - started < 3000, 'made quickly');
      const [min, max] = CLUE_RANGE[level];
      assert.equal(p.puzzle.filter(Boolean).length, p.clues);
      assert.ok(p.clues >= min && p.clues <= max, `${level} clues ${p.clues}`);
      assert.equal(countSolutions(p.puzzle), 1);
      assert.deepEqual(solve(p.puzzle), p.solution);
      p.puzzle.forEach((v, i) => { if (v) assert.equal(v, p.solution[i]); });
      const singles = logicSolve(p.puzzle, 0).solved, advanced = logicSolve(p.puzzle, 1).solved;
      if (level === 'easy' || level === 'medium') assert.ok(singles, 'solvable with singles');
      if (level === 'hard') assert.ok(advanced && !singles, 'needs locked candidates or pairs');
      if (level === 'expert') assert.ok(!advanced, 'needs more than Hard techniques');
    }
  });
}

test('hints explain why a digit goes in a square', () => {
  const easiest = findHint(CLASSIC, CLASSIC_SOLVED);
  assert.equal(CLASSIC[easiest.cell], 0);
  assert.equal(easiest.digit, CLASSIC_SOLVED[easiest.cell]);
  assert.match(easiest.reason, /only square in its 3×3 box/);
  const chosen = findHint(CLASSIC, CLASSIC_SOLVED, easiest.cell);
  assert.deepEqual(chosen, easiest, 'the same square chosen by the player gets the same explanation');
  const early = findHint(CLASSIC, CLASSIC_SOLVED, 2); // r1c3 is not forced by a single yet
  assert.deepEqual([early.cell, early.digit], [2, 4]);
  assert.match(early.reason, /No single rule places it yet/);
  assert.equal(findHint(CLASSIC_SOLVED, CLASSIC_SOLVED), null);
});
