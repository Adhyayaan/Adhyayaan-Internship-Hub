import type { Chess, Color, Move, PieceSymbol } from 'chess.js';

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

export type GameMode = 'ai' | 'local';
export type Level = 'easy' | 'medium' | 'hard';
export type TimeControlId = 'none' | 'blitz3' | 'blitz5' | 'rapid10';
export type ThemeId = 'wood' | 'sage' | 'slate';

export const TIME_CONTROLS: { id: TimeControlId; label: string; detail: string; ms: number }[] = [
  { id: 'none', label: 'No timer', detail: 'Take your time', ms: 0 },
  { id: 'blitz3', label: '3 min', detail: 'Blitz', ms: 3 * 60_000 },
  { id: 'blitz5', label: '5 min', detail: 'Blitz', ms: 5 * 60_000 },
  { id: 'rapid10', label: '10 min', detail: 'Rapid', ms: 10 * 60_000 },
];

export const LEVELS: { id: Level; label: string; detail: string }[] = [
  { id: 'easy', label: 'Easy', detail: 'Looks 1–2 moves ahead and makes slips' },
  { id: 'medium', label: 'Medium', detail: 'Looks 3 moves ahead' },
  { id: 'hard', label: 'Hard', detail: 'Looks 4 moves ahead' },
];

/** Board colours. Highlights are shared; only the squares change. */
export const BOARD_THEMES: Record<ThemeId, { label: string; light: string; dark: string; lightText: string; darkText: string }> = {
  wood: { label: 'Classic wood', light: '#EEDCBF', dark: '#B4875F', lightText: '#8A6440', darkText: '#F6E9D6' },
  sage: { label: 'Sage green', light: '#E9EEDD', dark: '#7F9B70', lightText: '#5F7A52', darkText: '#F1F5EA' },
  slate: { label: 'Slate', light: '#E3E7EC', dark: '#7C8BA0', lightText: '#5B6A80', darkText: '#EEF1F5' },
};

export type Setup = { mode: GameMode; level: Level; playerColor: Color | 'random'; time: TimeControlId; autoFlip: boolean };
export const DEFAULT_SETUP: Setup = { mode: 'ai', level: 'medium', playerColor: 'w', time: 'none', autoFlip: false };

export type Prefs = { theme: ThemeId; muted: boolean; setup: Setup };
const PREFS_KEY = 'adhyayaan.chess.prefs';

/** Saved board theme, sound and last setup; anything missing or malformed falls back to the defaults. */
export function loadPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Prefs {
  const fallback: Prefs = { theme: 'wood', muted: false, setup: DEFAULT_SETUP };
  try {
    const raw = JSON.parse(storage?.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    if (!raw || typeof raw !== 'object') return fallback;
    const s = (raw.setup ?? {}) as Partial<Setup>;
    return {
      theme: raw.theme && raw.theme in BOARD_THEMES ? raw.theme : fallback.theme,
      muted: raw.muted === true,
      setup: {
        mode: s.mode === 'local' ? 'local' : 'ai',
        level: LEVELS.some((l) => l.id === s.level) ? s.level! : DEFAULT_SETUP.level,
        playerColor: s.playerColor === 'b' || s.playerColor === 'random' ? s.playerColor : 'w',
        time: TIME_CONTROLS.some((t) => t.id === s.time) ? s.time! : 'none',
        autoFlip: s.autoFlip === true,
      },
    };
  } catch { return fallback; }
}
export function savePrefs(prefs: Prefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode or full storage: preferences are optional */ }
}

/* ------------------------------------------------------------------ */
/* Results                                                              */
/* ------------------------------------------------------------------ */

export type Result = { result: '1-0' | '0-1' | '1/2-1/2'; winner: Color | null; reason: string; title: string };
export const colorName = (c: Color) => (c === 'w' ? 'White' : 'Black');
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const win = (winner: Color, reason: string): Result => ({ result: winner === 'w' ? '1-0' : '0-1', winner, reason, title: `${colorName(winner)} wins` });
const draw = (reason: string): Result => ({ result: '1/2-1/2', winner: null, reason, title: 'Draw' });

/** The result if the position on the board has ended the game, else null. */
export function boardResult(chess: Pick<Chess, 'isCheckmate' | 'isStalemate' | 'isThreefoldRepetition' | 'isInsufficientMaterial' | 'isDrawByFiftyMoves' | 'turn'>): Result | null {
  if (chess.isCheckmate()) return win(other(chess.turn()), 'by checkmate');
  if (chess.isStalemate()) return draw('by stalemate: the player to move has no legal move and is not in check');
  if (chess.isInsufficientMaterial()) return draw('by insufficient material: neither side can checkmate');
  if (chess.isThreefoldRepetition()) return draw('by threefold repetition');
  if (chess.isDrawByFiftyMoves()) return draw('by the 50-move rule: 50 moves each with no capture or pawn move');
  return null;
}
export const resignResult = (resigning: Color) => win(other(resigning), `${colorName(resigning)} resigned`);
export const agreedDraw = () => draw('by agreement');

type BoardSquares = ({ type: PieceSymbol; color: Color } | null)[][];
/** Whether `color` still has enough pieces to checkmate at all (FIDE: a flag against a lone king or one minor piece is a draw). */
export function canStillMate(board: BoardSquares, color: Color) {
  const mine = board.flat().filter((p): p is { type: PieceSymbol; color: Color } => !!p && p.color === color && p.type !== 'k');
  if (!mine.length) return false;
  return !(mine.length === 1 && (mine[0]!.type === 'n' || mine[0]!.type === 'b'));
}
/** The result when `flagged` runs out of time. */
export function timeoutResult(board: BoardSquares, flagged: Color): Result {
  const opponent = other(flagged);
  return canStillMate(board, opponent)
    ? win(opponent, `on time: ${colorName(flagged)} ran out of time`)
    : draw(`${colorName(flagged)} ran out of time, but ${colorName(opponent)} cannot checkmate`);
}

/* ------------------------------------------------------------------ */
/* Material and captures                                                */
/* ------------------------------------------------------------------ */

export const PIECE_NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/** Pieces each side has captured, most valuable first, and White's material lead (negative: Black leads). */
export function captures(history: Pick<Move, 'color' | 'captured'>[], board: BoardSquares) {
  const by: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  for (const m of history) if (m.captured) by[m.color].push(m.captured);
  for (const c of ['w', 'b'] as Color[]) by[c].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  // Material on the board, so promotions count too.
  let lead = 0;
  for (const p of board.flat()) if (p) lead += (p.color === 'w' ? 1 : -1) * PIECE_VALUE[p.type];
  return { byWhite: by.w, byBlack: by.b, lead };
}

/* ------------------------------------------------------------------ */
/* Moves                                                                */
/* ------------------------------------------------------------------ */

/** "1. e4 e5" rows from a list of SAN moves. `startsWithBlack` for games set up with Black to move. */
export function moveRows(san: string[], startsWithBlack = false) {
  const list = startsWithBlack ? [null, ...san] : san;
  const rows: { n: number; white: string | null; black: string | null; whitePly: number; blackPly: number }[] = [];
  for (let i = 0; i < list.length; i += 2) {
    rows.push({ n: i / 2 + 1, white: list[i] ?? null, black: list[i + 1] ?? null, whitePly: startsWithBlack ? i - 1 : i, blackPly: startsWithBlack ? i : i + 1 });
  }
  return rows;
}

/**
 * How many half-moves Undo takes back. In pass-and-play: one. Against the computer: back to the
 * player's last decision, so the computer's reply and the player's move (or just the player's move
 * while the computer is still thinking). Never takes back a computer move the player did not answer.
 */
export function undoPlies(mode: GameMode, plies: number, turn: Color, player: Color) {
  if (plies === 0) return 0;
  if (mode === 'local') return 1;
  if (turn !== player) return 1; // the computer is thinking: take back the player's move
  // The player is to move. If the computer opened (player is Black, one ply), there is nothing of theirs to take back.
  return plies >= 2 ? 2 : 0;
}

/** "4:59", and tenths under 20 seconds: "0:09.4". */
export function formatClock(ms: number) {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const tenths = Math.floor(clamped / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

/** Which sound a move makes. */
export function moveSound(move: Pick<Move, 'captured' | 'san' | 'flags'>): 'move' | 'capture' | 'castle' | 'check' {
  if (move.san.includes('+') || move.san.includes('#')) return 'check';
  if (move.flags.includes('k') || move.flags.includes('q')) return 'castle';
  if (move.captured) return 'capture';
  return 'move';
}
