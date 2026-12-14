import { bit, boxOf, colOf, findHint, generate, PEERS, rowOf, type Hint, type Level, type Puzzle } from './engine.ts';

export type MistakeMode = 'limit' | 'zen';
export const MISTAKE_LIMIT = 3;
export const HINT_LIMIT = 3;
export const LEVELS: { id: Level; label: string }[] = [
  { id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }, { id: 'expert', label: 'Expert' },
];

/** What the player has written: a digit (0 for none) and a notes mask per square. */
export type Board = { values: number[]; notes: number[] };
export type Status = 'playing' | 'won' | 'lost';
export type GameState = {
  level: Level;
  mode: MistakeMode;
  puzzle: number[];
  solution: number[];
  board: Board;
  past: Board[];
  future: Board[];
  /** Squares filled by a hint: locked like givens. */
  hinted: number[];
  mistakes: number;
  hints: number;
  elapsedMs: number;
  status: Status;
};
export type GameOverReport = { difficulty: Level; timeElapsed: number; mistakes: number; hintsUsed: number; completed: boolean };

const HISTORY_CAP = 300;
const copy = (b: Board): Board => ({ values: b.values.slice(), notes: b.notes.slice() });

export function newGame(level: Level, mode: MistakeMode, made: Puzzle = generate(level)): GameState {
  return {
    level, mode, puzzle: made.puzzle.slice(), solution: made.solution.slice(),
    board: { values: made.puzzle.slice(), notes: new Array<number>(81).fill(0) },
    past: [], future: [], hinted: [], mistakes: 0, hints: 0, elapsedMs: 0, status: 'playing',
  };
}

export const isLocked = (s: GameState, i: number) => s.puzzle[i] !== 0 || s.hinted.includes(i);
export const isWrong = (s: GameState, i: number) => { const v = s.board.values[i]!; return v !== 0 && v !== s.solution[i]; };
/** Only digits known to be right: givens, hints and correct answers. */
export const correctValues = (s: GameState) => s.board.values.map((v, i) => (v === s.solution[i] ? v : 0));

function commit(s: GameState, board: Board): GameState {
  const past = [...s.past, s.board].slice(-HISTORY_CAP);
  const next: GameState = { ...s, board, past, future: [] };
  return board.values.every((v, i) => v === s.solution[i]) ? { ...next, status: 'won' } : next;
}

/** Writes digit `d` in square `i`. A wrong digit counts as a mistake; a right one clears that note from its peers. */
export function place(s: GameState, i: number, d: number): GameState {
  if (s.status !== 'playing' || isLocked(s, i) || s.board.values[i] === d) return s;
  const board = copy(s.board);
  board.values[i] = d;
  board.notes[i] = 0;
  if (d === s.solution[i]) {
    for (const p of PEERS[i]!) board.notes[p]! &= ~bit(d);
    return commit(s, board);
  }
  const mistakes = s.mistakes + 1;
  const next = { ...commit(s, board), mistakes };
  return s.mode === 'limit' && mistakes >= MISTAKE_LIMIT ? { ...next, status: 'lost' } : next;
}

/** Adds or removes a pencil mark in an empty square. */
export function toggleNote(s: GameState, i: number, d: number): GameState {
  if (s.status !== 'playing' || isLocked(s, i) || s.board.values[i]) return s;
  const board = copy(s.board);
  board.notes[i]! ^= bit(d);
  return commit(s, board);
}

export function erase(s: GameState, i: number): GameState {
  if (s.status !== 'playing' || isLocked(s, i) || (!s.board.values[i] && !s.board.notes[i])) return s;
  const board = copy(s.board);
  board.values[i] = 0;
  board.notes[i] = 0;
  return commit(s, board);
}

export function undo(s: GameState): GameState {
  if (s.status !== 'playing' || !s.past.length) return s;
  return { ...s, board: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.board, ...s.future] };
}
export function redo(s: GameState): GameState {
  if (s.status !== 'playing' || !s.future.length) return s;
  return { ...s, board: s.future[0]!, past: [...s.past, s.board], future: s.future.slice(1) };
}

/**
 * Reveals one square: the selected one if it is empty or wrong, otherwise the easiest square on the board.
 * The revealed digit is written into every undo step too, so Undo never takes a hint back.
 */
export function takeHint(s: GameState, selected: number | null): { state: GameState; hint: Hint | null } {
  if (s.status !== 'playing' || s.hints >= HINT_LIMIT) return { state: s, hint: null };
  const known = correctValues(s);
  const target = selected !== null && !isLocked(s, selected) && known[selected] === 0 ? selected : null;
  const hint = findHint(known, s.solution, target);
  if (!hint) return { state: s, hint: null };
  const reveal = (b: Board): Board => {
    const n = copy(b);
    n.values[hint.cell] = hint.digit;
    n.notes[hint.cell] = 0;
    for (const p of PEERS[hint.cell]!) n.notes[p]! &= ~bit(hint.digit);
    return n;
  };
  const board = reveal(s.board);
  const next: GameState = {
    ...s, board, past: s.past.map(reveal), future: s.future.map(reveal), hinted: [...s.hinted, hint.cell], hints: s.hints + 1,
  };
  return { state: board.values.every((v, i) => v === s.solution[i]) ? { ...next, status: 'won' } : next, hint };
}

/** How many of each digit (index 1–9) are still to be placed correctly. */
export function remaining(s: GameState) {
  const left = new Array<number>(10).fill(9);
  left[0] = 0;
  s.board.values.forEach((v, i) => { if (v && v === s.solution[i]) left[v]!--; });
  return left;
}

export const sameHouse = (a: number, b: number) => rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b);

/** Squares whose digit repeats in a row, column or box (wrong digits included). */
export function conflicts(values: number[]) {
  const bad = new Set<number>();
  values.forEach((v, i) => { if (v) for (const p of PEERS[i]!) if (values[p] === v) bad.add(i); });
  return bad;
}

export function formatTime(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

export function report(s: GameState): GameOverReport {
  return { difficulty: s.level, timeElapsed: Math.round(s.elapsedMs / 1000), mistakes: s.mistakes, hintsUsed: s.hints, completed: s.status === 'won' };
}

/* ------------------------------------------------------------------ */
/* Saving                                                               */
/* ------------------------------------------------------------------ */

const SAVE_KEY = 'adhyayaan.sudoku.v1';
type Saved = Omit<GameState, 'past' | 'future'>;
const isGrid = (g: unknown, max: number): g is number[] => Array.isArray(g) && g.length === 81 && g.every((v) => Number.isInteger(v) && v >= 0 && v <= max);

/** The saved puzzle in progress, if there is a valid one. Undo history is not kept between visits. */
export function loadGame(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): GameState | null {
  try {
    const raw = JSON.parse(storage?.getItem(SAVE_KEY) ?? 'null') as Partial<Saved> | null;
    if (!raw || raw.status !== 'playing') return null;
    if (!isGrid(raw.puzzle, 9) || !isGrid(raw.solution, 9) || !raw.board || !isGrid(raw.board.values, 9) || !isGrid(raw.board.notes, 0x3fe)) return null;
    if (!LEVELS.some((l) => l.id === raw.level) || (raw.mode !== 'limit' && raw.mode !== 'zen')) return null;
    if (raw.solution.some((v) => v === 0) || raw.puzzle.some((v, i) => v !== 0 && v !== raw.solution![i])) return null;
    const hinted = Array.isArray(raw.hinted) ? raw.hinted.filter((i) => Number.isInteger(i) && i >= 0 && i < 81) : [];
    return {
      level: raw.level!, mode: raw.mode, puzzle: raw.puzzle, solution: raw.solution, board: { values: raw.board.values, notes: raw.board.notes },
      past: [], future: [], hinted,
      mistakes: Math.max(0, Number(raw.mistakes) || 0), hints: Math.min(HINT_LIMIT, Math.max(0, Number(raw.hints) || 0)),
      elapsedMs: Math.max(0, Number(raw.elapsedMs) || 0), status: 'playing',
    };
  } catch { return null; }
}
export function saveGame(s: GameState | null, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {
  try {
    if (!s || s.status !== 'playing') { storage?.removeItem(SAVE_KEY); return; }
    const { past: _p, future: _f, ...rest } = s;
    storage?.setItem(SAVE_KEY, JSON.stringify(rest));
  } catch { /* storage full or blocked: the game still works, it just will not resume */ }
}

const PREFS_KEY = 'adhyayaan.sudoku.prefs';
export type Prefs = { level: Level; mode: MistakeMode };
export function loadPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Prefs {
  try {
    const raw = JSON.parse(storage?.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    return { level: LEVELS.some((l) => l.id === raw?.level) ? raw!.level! : 'easy', mode: raw?.mode === 'zen' ? 'zen' : 'limit' };
  } catch { return { level: 'easy', mode: 'limit' }; }
}
export function savePrefs(p: Prefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* optional */ }
}
