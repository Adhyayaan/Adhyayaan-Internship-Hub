// The web's game rules, shared as-is. Namespaced because several engines export the same names (Mode, loadPrefs).
export * as stroop from '../../../../adhyayaan/src/lib/stroop/engine';
export * as mathSprint from '../../../../adhyayaan/src/lib/math-sprint/engine';
export * as matrix from '../../../../adhyayaan/src/lib/memory-matrix/engine';
export * as sudoku from '../../../../adhyayaan/src/lib/sudoku/engine';
export * as sudokuGame from '../../../../adhyayaan/src/lib/sudoku/game';
export * as nback from '../../../../adhyayaan/src/lib/nback/engine';
export * as chessEngine from '../../../../adhyayaan/src/lib/chess/engine';
export * as chessGame from '../../../../adhyayaan/src/lib/chess/game';
export * as chessCoach from '../../../../adhyayaan/src/lib/chess/coach';
export * as results from '../../../../adhyayaan/src/lib/games/results';
export { DIFFICULTIES, type Difficulty } from '../../../../adhyayaan/src/lib/games/difficulty';
export { loadOnboarding, saveOnboarding, type GameId } from '../../../../adhyayaan/src/lib/games/onboarding';
