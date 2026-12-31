import type { GameLevelProgress, GameName, GameResult, GameResultInput } from '@workspace/api-client-react';
import type { Result as ChessResult, Level as ChessLevel } from '../chess/game.ts';
import { formatClock, type GameOver as MathOver, DIFFICULTIES as MATH } from '../math-sprint/engine.ts';
import type { GameOver as MatrixOver } from '../memory-matrix/engine.ts';
import { difficultyOf, type PlayMode, type SessionReport } from '../nback/engine.ts';
import type { GameOver as StroopOver } from '../stroop/engine.ts';
import type { GameOverReport as SudokuOver } from '../sudoku/game.ts';
import type { Difficulty } from './difficulty.ts';

/** Turns each game's own report into the one shape the server stores, and puts saved results into words. */
export type NewResult = Omit<GameResultInput, 'id'>;

export const chessResult = (r: Pick<ChessResult, 'winner'>, level: ChessLevel, player: 'w' | 'b', ms: number): NewResult => ({
  game: 'chess', difficulty: level, mode: null, outcome: r.winner === null ? 'draw' : r.winner === player ? 'win' : 'loss',
  score: null, accuracy: null, durationSeconds: Math.round(ms / 1000),
});
export const sudokuResult = (r: SudokuOver): NewResult => ({
  game: 'sudoku', difficulty: r.difficulty, mode: null, outcome: r.completed ? 'win' : 'loss', score: null, accuracy: null, durationSeconds: r.timeElapsed,
});
export const nbackResult = (r: SessionReport, mode: PlayMode): NewResult => ({
  game: 'nback', difficulty: difficultyOf(r.nLevel), mode, outcome: null, score: r.overallScore, accuracy: r.overallScore, durationSeconds: r.duration,
});
export const stroopResult = (r: StroopOver, difficulty: Difficulty, ms: number): NewResult => ({
  game: 'stroop', difficulty, mode: r.mode, outcome: null, score: r.score, accuracy: r.accuracy, durationSeconds: Math.round(ms / 1000),
});
export const matrixResult = (r: MatrixOver, difficulty: Difficulty): NewResult => ({
  game: 'memory-matrix', difficulty, mode: r.mode, outcome: null, score: r.maxLevel, accuracy: r.accuracy, durationSeconds: r.duration,
});
/** A Speedrun is won by finishing it, so the fastest win is the best time. */
export const mathResult = (r: MathOver, ms: number): NewResult => ({
  game: 'math-sprint', difficulty: MATH[r.difficulty].level, mode: r.mode, outcome: r.mode === 'speedrun' ? 'win' : null,
  score: r.solvedCount, accuracy: r.accuracy, durationSeconds: Math.round(ms / 1000),
});

export const GAME_LABELS: Record<GameName, string> = {
  chess: 'Chess', sudoku: 'Sudoku', nback: 'Dual N-Back', stroop: 'Stroop Color-Word', 'memory-matrix': 'Memory Matrix', 'math-sprint': 'Mental Math Sprint',
};
const LEVEL_LABELS: Record<GameResult['difficulty'], string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
const MODE_LABELS: Record<NonNullable<GameResult['mode']>, string> = {
  blitz: 'Blitz', precision: 'Precision', classic: 'Classic', sequence: 'Sequence', sprint: 'Sprint', speedrun: 'Speedrun',
  dual: 'Dual', position: 'Position only', audio: 'Audio only',
};
export const levelLabel = (r: Pick<GameResult, 'difficulty' | 'mode'>) => LEVEL_LABELS[r.difficulty] + (r.mode ? ` · ${MODE_LABELS[r.mode]}` : '');

const scoreText = (game: GameName, score: number) =>
  game === 'nback' ? `${score}%` : game === 'memory-matrix' ? `level ${score}` : game === 'math-sprint' ? `${score} solved` : `${score} points`;
const clock = (seconds: number) => formatClock(seconds * 1000);

/** "Best time 4:05", "3 of 5 won", "Best 23 solved". */
export function bestText(p: GameLevelProgress) {
  if (p.game === 'chess') return `${p.won} of ${p.played} won`;
  if (p.game === 'sudoku' || p.mode === 'speedrun') return p.bestSeconds === null ? 'Not solved yet' : `Best time ${clock(p.bestSeconds)}`;
  return p.bestScore === null ? '' : `Best ${scoreText(p.game, p.bestScore)}`;
}
/** What happened in one game: "Won", "Solved in 4:05", "23 solved". */
export function resultText(r: GameResult) {
  if (r.game === 'chess') return r.outcome === 'win' ? 'Won' : r.outcome === 'draw' ? 'Draw' : 'Lost';
  if (r.game === 'sudoku') return r.outcome === 'win' ? `Solved in ${clock(r.durationSeconds)}` : 'Out of mistakes';
  if (r.mode === 'speedrun') return `Finished in ${clock(r.durationSeconds)}`;
  const text = r.score === null ? '' : scoreText(r.game, r.score);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The played games in hub order, each with its levels from easy to hard. */
export function progressByGame(levels: GameLevelProgress[]) {
  const order = Object.keys(LEVEL_LABELS);
  return (Object.keys(GAME_LABELS) as GameName[])
    .map((game) => ({
      game,
      levels: levels.filter((l) => l.game === game)
        .sort((a, b) => order.indexOf(a.difficulty) - order.indexOf(b.difficulty) || (a.mode ?? '').localeCompare(b.mode ?? '')),
    }))
    .filter((g) => g.levels.length > 0);
}
