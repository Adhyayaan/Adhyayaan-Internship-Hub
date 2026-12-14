/**
 * Sudoku solver, generator and hint finder. A grid is 81 numbers, row by row; 0 is an empty square.
 * Candidates are bit masks: bit d (1–9) set means digit d can still go in the square.
 */
export type Grid = number[];
export type Level = 'easy' | 'medium' | 'hard' | 'expert';

export const rowOf = (i: number) => Math.floor(i / 9);
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

/** 27 units: rows 0–8, columns 9–17, boxes 18–26. */
export const UNITS: number[][] = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) => Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3))),
];
/** The 20 squares that share a row, column or box with each square. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const set = new Set<number>([...UNITS[rowOf(i)]!, ...UNITS[9 + colOf(i)]!, ...UNITS[18 + boxOf(i)]!]);
  set.delete(i);
  return [...set];
});

const ALL = 0x3fe;
export const bit = (d: number) => 1 << d;
const popcount = (m: number) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const digitsOf = (m: number) => { const out: number[] = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) out.push(d); return out; };

/** Candidate mask for every empty square (0 for filled squares). */
export function candidates(grid: Grid) {
  const cand = new Array<number>(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (grid[i]) continue;
    let m = ALL;
    for (const p of PEERS[i]!) if (grid[p]) m &= ~bit(grid[p]!);
    cand[i] = m;
  }
  return cand;
}

/* ------------------------------------------------------------------ */
/* Backtracking solver                                                  */
/* ------------------------------------------------------------------ */

type Rng = () => number;
function shuffled<T>(items: T[], rng: Rng) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** Depth-first search over the square with the fewest candidates. Stops after `limit` solutions. */
function searchSolutions(grid: Grid, limit: number, rng?: Rng): { count: number; first: Grid | null } {
  const g = grid.slice();
  const rows = new Array<number>(9).fill(0), cols = new Array<number>(9).fill(0), boxes = new Array<number>(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const d = g[i]!;
    if (!d) continue;
    const b = bit(d);
    if ((rows[rowOf(i)]! | cols[colOf(i)]! | boxes[boxOf(i)]!) & b) return { count: 0, first: null }; // the givens clash
    rows[rowOf(i)]! |= b; cols[colOf(i)]! |= b; boxes[boxOf(i)]! |= b;
  }
  let count = 0;
  let first: Grid | null = null;
  const step = (): boolean => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const m = ALL & ~(rows[rowOf(i)]! | cols[colOf(i)]! | boxes[boxOf(i)]!);
      const n = popcount(m);
      if (n < bestN) { best = i; bestMask = m; bestN = n; if (n <= 1) break; }
    }
    if (best < 0) { count++; first ??= g.slice(); return count >= limit; }
    if (bestN === 0) return false;
    const r = rowOf(best), c = colOf(best), bx = boxOf(best);
    const ds = rng ? shuffled(digitsOf(bestMask), rng) : digitsOf(bestMask);
    for (const d of ds) {
      const b = bit(d);
      g[best] = d; rows[r]! |= b; cols[c]! |= b; boxes[bx]! |= b;
      const stop = step();
      g[best] = 0; rows[r]! &= ~b; cols[c]! &= ~b; boxes[bx]! &= ~b;
      if (stop) return true;
    }
    return false;
  };
  step();
  return { count, first };
}

export const countSolutions = (grid: Grid, limit = 2) => searchSolutions(grid, limit).count;
export const solve = (grid: Grid) => searchSolutions(grid, 1).first;

/* ------------------------------------------------------------------ */
/* Solving like a person: used to grade puzzles and explain hints       */
/* ------------------------------------------------------------------ */

/**
 * Solves with human techniques. Tier 0: naked and hidden singles only. Tier 1 adds pointing and
 * claiming (locked candidates) and naked pairs. Returns whether that was enough to finish.
 */
export function logicSolve(grid: Grid, tier: 0 | 1) {
  const g = grid.slice();
  const cand = candidates(g);
  let usedAdvanced = false;
  const place = (i: number, d: number) => { g[i] = d; cand[i] = 0; for (const p of PEERS[i]!) cand[p]! &= ~bit(d); };
  const single = () => {
    for (let i = 0; i < 81; i++) if (!g[i] && popcount(cand[i]!) === 1) { place(i, digitsOf(cand[i]!)[0]!); return true; }
    for (const unit of UNITS) {
      for (let d = 1; d <= 9; d++) {
        let spot = -1, n = 0;
        for (const i of unit) if (!g[i] && cand[i]! & bit(d)) { spot = i; n++; }
        if (n === 1) { place(spot, d); return true; }
      }
    }
    return false;
  };
  const eliminate = () => {
    let changed = false;
    const remove = (cells: number[], mask: number) => { for (const i of cells) if (!g[i] && cand[i]! & mask) { cand[i]! &= ~mask; changed = true; } };
    // Locked candidates: a digit confined to one line inside a box (pointing), or to one box inside a line (claiming).
    for (let d = 1; d <= 9; d++) {
      const b = bit(d);
      for (let u = 0; u < 27; u++) {
        const spots = UNITS[u]!.filter((i) => !g[i] && cand[i]! & b);
        if (spots.length < 2) continue;
        if (u >= 18) {
          if (spots.every((i) => rowOf(i) === rowOf(spots[0]!))) remove(UNITS[rowOf(spots[0]!)]!.filter((i) => boxOf(i) !== u - 18), b);
          if (spots.every((i) => colOf(i) === colOf(spots[0]!))) remove(UNITS[9 + colOf(spots[0]!)]!.filter((i) => boxOf(i) !== u - 18), b);
        } else if (spots.every((i) => boxOf(i) === boxOf(spots[0]!))) {
          remove(UNITS[18 + boxOf(spots[0]!)]!.filter((i) => !UNITS[u]!.includes(i)), b);
        }
      }
    }
    // Naked pairs: two squares in a unit with the same two candidates own those digits.
    for (const unit of UNITS) {
      const pairs = unit.filter((i) => !g[i] && popcount(cand[i]!) === 2);
      for (let a = 0; a < pairs.length; a++) for (let c = a + 1; c < pairs.length; c++) {
        if (cand[pairs[a]!] === cand[pairs[c]!]) remove(unit.filter((i) => i !== pairs[a] && i !== pairs[c]), cand[pairs[a]!]!);
      }
    }
    return changed;
  };
  for (;;) {
    if (g.some((v, i) => !v && cand[i] === 0)) break; // contradiction
    if (single()) continue;
    if (tier >= 1 && eliminate()) { usedAdvanced = true; continue; }
    break;
  }
  return { solved: g.every(Boolean), usedAdvanced, grid: g };
}

/* ------------------------------------------------------------------ */
/* Generator                                                            */
/* ------------------------------------------------------------------ */

export const CLUE_RANGE: Record<Level, [number, number]> = { easy: [38, 42], medium: [32, 36], hard: [26, 30], expert: [22, 25] };

/** A seeded random source, so tests and shared puzzles are repeatable. */
export function seededRandom(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Puzzle = { puzzle: Grid; solution: Grid; clues: number; level: Level };

/**
 * Makes a puzzle with exactly one solution. Easy and Medium can be finished with singles alone;
 * Hard needs locked candidates or pairs but nothing harder; Expert needs more than those (both when found in time).
 */
export function generate(level: Level, rng: Rng = Math.random, budgetMs = 2500): Puzzle {
  const [min, max] = CLUE_RANGE[level];
  const started = Date.now();
  let best: Puzzle | null = null;
  for (let attempt = 0; ; attempt++) {
    const solution = searchSolutions(new Array<number>(81).fill(0), 1, rng).first!;
    const target = min + Math.floor(rng() * (max - min + 1));
    const puzzle = solution.slice();
    let clues = 81;
    const symmetric = level !== 'expert';
    for (const i of shuffled(Array.from({ length: 81 }, (_, k) => k), rng)) {
      if (clues <= target) break;
      if (!puzzle[i]) continue;
      const mirror = 80 - i;
      const cells = symmetric && mirror !== i && puzzle[mirror] && clues - 2 >= min ? [i, mirror] : [i];
      const saved = cells.map((c) => puzzle[c]!);
      for (const c of cells) puzzle[c] = 0;
      const ok = countSolutions(puzzle) === 1
        && (level === 'easy' || level === 'medium' ? logicSolve(puzzle, 0).solved : level === 'hard' ? logicSolve(puzzle, 1).solved : true);
      if (ok) clues -= cells.length;
      else cells.forEach((c, k) => { puzzle[c] = saved[k]!; });
    }
    const candidate: Puzzle = { puzzle, solution, clues, level };
    const inRange = clues <= max;
    const hardEnough = level === 'hard' ? !logicSolve(puzzle, 0).solved : level === 'expert' ? !logicSolve(puzzle, 1).solved : true;
    if (inRange && hardEnough) return candidate;
    if (!best || (clues <= max && best.clues > max) || (clues < best.clues && best.clues > max)) best = candidate;
    if (Date.now() - started > budgetMs && best.clues <= max + 2) return best;
    if (Date.now() - started > budgetMs * 3) return best;
    if (attempt > 500) return best;
  }
}

/* ------------------------------------------------------------------ */
/* Hints                                                                */
/* ------------------------------------------------------------------ */

export type Hint = { cell: number; digit: number; reason: string };

/** Why `d` belongs in square `i`, in plain words, if a single technique shows it. */
function explain(grid: Grid, cand: number[], i: number, d: number): string | null {
  const b = bit(d);
  const onlyIn = (unit: number[]) => unit.filter((k) => !grid[k] && cand[k]! & b).length === 1;
  if (onlyIn(UNITS[18 + boxOf(i)]!)) return `This is the only square in its 3×3 box where ${d} can go.`;
  if (onlyIn(UNITS[rowOf(i)]!)) return `This is the only square in row ${rowOf(i) + 1} where ${d} can go.`;
  if (onlyIn(UNITS[9 + colOf(i)]!)) return `This is the only square in column ${colOf(i) + 1} where ${d} can go.`;
  if (cand[i] === b) return `${d} is the only number left for this square: its row, column and box already hold the other eight.`;
  return null;
}

/**
 * A hint for the square `prefer` if given and empty, otherwise for the easiest square to fill.
 * `grid` holds only correct digits (givens, hints and right answers).
 */
export function findHint(grid: Grid, solution: Grid, prefer: number | null = null): Hint | null {
  const cand = candidates(grid);
  if (prefer !== null && !grid[prefer]) {
    const d = solution[prefer]!;
    return { cell: prefer, digit: d, reason: explain(grid, cand, prefer, d) ?? `No single rule places it yet. ${d} is the number that fits with the rest of the solution; check its row, column and box.` };
  }
  const empty = Array.from({ length: 81 }, (_, k) => k).filter((k) => !grid[k]);
  if (!empty.length) return null;
  // Easiest first: hidden singles in a box, then in a line, then naked singles.
  for (const pass of [0, 1, 2] as const) {
    for (const i of empty) {
      const d = solution[i]!, b = bit(d);
      const onlyIn = (unit: number[]) => unit.filter((k) => !grid[k] && cand[k]! & b).length === 1;
      const hit = pass === 0 ? onlyIn(UNITS[18 + boxOf(i)]!) : pass === 1 ? onlyIn(UNITS[rowOf(i)]!) || onlyIn(UNITS[9 + colOf(i)]!) : cand[i] === b;
      if (hit) return { cell: i, digit: d, reason: explain(grid, cand, i, d)! };
    }
  }
  const i = empty.reduce((a, k) => (popcount(cand[k]!) < popcount(cand[a]!) ? k : a), empty[0]!);
  return { cell: i, digit: solution[i]!, reason: `This square has the fewest options left. ${solution[i]} is the one that fits with the rest of the solution.` };
}
