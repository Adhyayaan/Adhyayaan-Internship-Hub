import type { Difficulty } from '../games/difficulty.ts';

export type Mode = 'classic' | 'sequence';
export type Round = { level: number; size: number; pattern: number[] };
export type GameOver = { mode: Mode; maxLevel: number; maxTiles: number; accuracy: number; duration: number };

export const MODE_LABELS: Record<Mode, string> = { classic: 'Classic Pattern', sequence: 'Sequence Path' };
export const STARTING_LIVES = 3;
export const CLASSIC_PREVIEW_MS = 1800;
export const SEQUENCE_FLASH_MS = 450;
export const SEQUENCE_GAP_MS = 140;
/** `pace` stretches or shortens how long the pattern shows. */
export const LEVELS: Record<Difficulty, { startLevel: number; pace: number; detail: string }> = {
  easy: { startLevel: 1, pace: 1.5, detail: 'Three tiles to start, and more time to look.' },
  medium: { startLevel: 1, pace: 1, detail: 'Three tiles to start, at normal speed.' },
  hard: { startLevel: 3, pace: 0.7, detail: 'Starts with five tiles and a quick look.' },
};

export function levelSettings(level: number) {
  return { size: Math.min(6, 3 + Math.floor((level - 1) / 2)), tiles: Math.min(12, level + 2) };
}

export function createPattern(size: number, count: number, previous: readonly number[] = [], random = Math.random) {
  const cells = Array.from({ length: size * size }, (_, index) => index);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (cells.length - i));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  const pattern = cells.slice(0, count);
  // A retry must show a different layout, even when the same tiles were shuffled into a different order.
  if (previous.length === count && pattern.every((tile) => previous.includes(tile))) {
    pattern[count - 1] = cells[count]!;
  }
  return pattern;
}

export function createRound(level: number, previous?: Round): Round {
  const { size, tiles } = levelSettings(level);
  return { level, size, pattern: createPattern(size, tiles, previous?.size === size ? previous.pattern : []) };
}

export function previewDuration(mode: Mode, tiles: number, pace: number) {
  return pace * (mode === 'classic' ? CLASSIC_PREVIEW_MS : tiles * (SEQUENCE_FLASH_MS + SEQUENCE_GAP_MS));
}

export function checkTile(mode: Mode, pattern: readonly number[], selected: readonly number[], tile: number) {
  if (selected.includes(tile)) return 'duplicate';
  const matches = mode === 'classic' ? pattern.includes(tile) : pattern[selected.length] === tile;
  return !matches ? 'wrong' : selected.length + 1 === pattern.length ? 'complete' : 'correct';
}

type Phase = 'memorize' | 'recall' | 'feedback';
type RoundOutcome = 'success' | 'wrong' | 'incomplete';
export type Session = {
  mode: Mode;
  round: Round;
  phase: Phase;
  lives: number;
  selected: number[];
  wrongTile: number | null;
  outcome: RoundOutcome | null;
  attempted: number;
  successful: number;
  maxTiles: number;
};

export type Action =
  | { type: 'recall'; round: Round }
  | { type: 'tile'; tile: number }
  | { type: 'check' }
  | { type: 'next'; previous: Round; round: Round };

export function startSession(mode: Mode, round: Round): Session {
  return {
    mode, round, phase: 'memorize', lives: STARTING_LIVES, selected: [],
    wrongTile: null, outcome: null, attempted: 0, successful: 0, maxTiles: 0,
  };
}

function finishRound(state: Session, outcome: RoundOutcome, selected = state.selected, wrongTile: number | null = null): Session {
  const success = outcome === 'success';
  return {
    ...state, phase: 'feedback', outcome, selected, wrongTile,
    lives: state.lives - Number(!success),
    attempted: state.attempted + 1, successful: state.successful + Number(success),
    maxTiles: Math.max(state.maxTiles, selected.length),
  };
}

export function updateSession(state: Session, action: Action): Session {
  switch (action.type) {
    case 'recall':
      return state.phase === 'memorize' && state.round === action.round ? { ...state, phase: 'recall' } : state;
    case 'tile': {
      if (state.phase !== 'recall' || action.tile < 0 || action.tile >= state.round.size ** 2) return state;
      const check = checkTile(state.mode, state.round.pattern, state.selected, action.tile);
      if (check === 'duplicate') return state;
      if (check === 'wrong') return finishRound(state, 'wrong', state.selected, action.tile);
      const selected = [...state.selected, action.tile];
      return check === 'complete' ? finishRound(state, 'success', selected) : { ...state, selected };
    }
    case 'check':
      return state.phase === 'recall' ? finishRound(state, 'incomplete') : state;
    case 'next':
      return state.phase === 'feedback' && state.lives > 0 && state.round === action.previous
        ? { ...state, round: action.round, phase: 'memorize', selected: [], wrongTile: null, outcome: null }
        : state;
  }
}

export function summarize(session: Session, elapsedMs: number): GameOver {
  return {
    mode: session.mode, maxLevel: session.round.level, maxTiles: Math.max(session.maxTiles, session.selected.length),
    accuracy: session.attempted ? Math.round(session.successful / session.attempted * 100) : 0,
    duration: Math.max(0, Math.round(elapsedMs / 1000)),
  };
}
