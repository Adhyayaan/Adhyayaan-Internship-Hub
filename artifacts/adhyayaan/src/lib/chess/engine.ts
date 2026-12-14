/**
 * The computer opponent: a small, fast chess engine.
 *
 * The game itself (what the student sees, rule checks, PGN) uses chess.js. Its public API is too slow
 * to search several moves ahead, so the engine keeps its own 0x88 board. Its move generator is
 * checked against chess.js and published perft counts in engine.test.mjs.
 *
 * Search: negamax with alpha-beta pruning, iterative deepening, a quiescence search over captures,
 * and capture-first move ordering. Evaluation: material plus piece-square tables.
 */

// Pieces: type in the low 3 bits, colour in bit 3 (0 white, 8 black).
const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const WHITE = 0, BLACK = 8;
const FLAG_CAPTURE = 1, FLAG_EP = 2, FLAG_CASTLE = 4, FLAG_DOUBLE = 8, FLAG_PROMO = 16;
const CASTLE_WK = 1, CASTLE_WQ = 2, CASTLE_BK = 4, CASTLE_BQ = 8;

const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33];
const KING_STEPS = [-17, -16, -15, -1, 1, 15, 16, 17];
const BISHOP_DIRS = [-17, -15, 15, 17];
const ROOK_DIRS = [-16, -1, 1, 16];

export type EngineMove = { from: number; to: number; piece: number; captured: number; promo: number; flags: number };
type Undo = { move: EngineMove; castling: number; ep: number; kings: [number, number] };

const onBoard = (sq: number) => (sq & 0x88) === 0;
const fileOf = (sq: number) => sq & 7;
const rankOf = (sq: number) => sq >> 4; // 0 = rank 1
const colorOf = (p: number) => p & 8;
const typeOf = (p: number) => p & 7;

export function squareName(sq: number) { return 'abcdefgh'[fileOf(sq)]! + (rankOf(sq) + 1); }
export function squareIndex(name: string) { return (Number(name[1]) - 1) * 16 + (name.charCodeAt(0) - 97); }

/** Castling rights kept after a piece moves from or to each square. */
const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[squareIndex('e1')] = 15 & ~(CASTLE_WK | CASTLE_WQ);
CASTLE_MASK[squareIndex('h1')] = 15 & ~CASTLE_WK;
CASTLE_MASK[squareIndex('a1')] = 15 & ~CASTLE_WQ;
CASTLE_MASK[squareIndex('e8')] = 15 & ~(CASTLE_BK | CASTLE_BQ);
CASTLE_MASK[squareIndex('h8')] = 15 & ~CASTLE_BK;
CASTLE_MASK[squareIndex('a8')] = 15 & ~CASTLE_BQ;

export class Position {
  board = new Int8Array(128);
  side = WHITE;
  castling = 0;
  ep = -1;
  /** King squares: [white, black]. */
  kings: [number, number] = [-1, -1];
  private history: Undo[] = [];

  constructor(fen: string) {
    const [placement = '', side = 'w', castling = '-', ep = '-'] = fen.trim().split(/\s+/);
    let rank = 7, file = 0;
    for (const ch of placement) {
      if (ch === '/') { rank--; file = 0; continue; }
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      const type = ' pnbrqk'.indexOf(ch.toLowerCase());
      const color = ch === ch.toLowerCase() ? BLACK : WHITE;
      const sq = rank * 16 + file;
      this.board[sq] = type | color;
      if (type === KING) this.kings[color ? 1 : 0] = sq;
      file++;
    }
    this.side = side === 'b' ? BLACK : WHITE;
    for (const ch of castling) this.castling |= ({ K: CASTLE_WK, Q: CASTLE_WQ, k: CASTLE_BK, q: CASTLE_BQ } as Record<string, number>)[ch] ?? 0;
    this.ep = ep !== '-' ? squareIndex(ep) : -1;
  }

  /** Is `sq` attacked by a piece of `by`? */
  attacked(sq: number, by: number): boolean {
    const b = this.board;
    // Pawns attack diagonally forward, so look one rank "behind" from the attacker's point of view.
    const pawnFrom = by === WHITE ? [-17, -15] : [15, 17];
    for (const d of pawnFrom) { const s = sq + d; if (onBoard(s) && b[s] === (PAWN | by)) return true; }
    for (const d of KNIGHT_STEPS) { const s = sq + d; if (onBoard(s) && b[s] === (KNIGHT | by)) return true; }
    for (const d of KING_STEPS) { const s = sq + d; if (onBoard(s) && b[s] === (KING | by)) return true; }
    for (const d of BISHOP_DIRS) {
      for (let s = sq + d; onBoard(s); s += d) {
        const p = b[s]!;
        if (p) { if (colorOf(p) === by && (typeOf(p) === BISHOP || typeOf(p) === QUEEN)) return true; break; }
      }
    }
    for (const d of ROOK_DIRS) {
      for (let s = sq + d; onBoard(s); s += d) {
        const p = b[s]!;
        if (p) { if (colorOf(p) === by && (typeOf(p) === ROOK || typeOf(p) === QUEEN)) return true; break; }
      }
    }
    return false;
  }

  /** Identifies the position for repetition: pieces, side to move, castling rights and en passant square. */
  key(): string {
    let k = '';
    for (let sq = 0; sq < 128; sq++) {
      if (!onBoard(sq)) { sq += 7; continue; }
      k += String.fromCharCode(48 + this.board[sq]!);
    }
    return k + this.side + this.castling + this.ep;
  }

  inCheck(side = this.side) { return this.attacked(this.kings[side ? 1 : 0], side ^ 8); }

  /** Moves that obey piece movement but may leave the king in check. With `capturesOnly`, captures only. */
  pseudoMoves(capturesOnly = false): EngineMove[] {
    const moves: EngineMove[] = [];
    const b = this.board, us = this.side, them = us ^ 8;
    const add = (from: number, to: number, piece: number, captured: number, flags: number) => {
      if (typeOf(piece) === PAWN && (rankOf(to) === 7 || rankOf(to) === 0)) {
        for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push({ from, to, piece, captured, promo: promo | us, flags: flags | FLAG_PROMO });
      } else moves.push({ from, to, piece, captured, promo: 0, flags });
    };
    for (let from = 0; from < 128; from++) {
      if (!onBoard(from)) { from += 7; continue; }
      const piece = b[from]!;
      if (!piece || colorOf(piece) !== us) continue;
      const type = typeOf(piece);
      if (type === PAWN) {
        const fwd = us === WHITE ? 16 : -16;
        const startRank = us === WHITE ? 1 : 6;
        const one = from + fwd;
        if (onBoard(one) && !b[one]) {
          if (!capturesOnly) add(from, one, piece, 0, 0);
          const two = one + fwd;
          if (!capturesOnly && rankOf(from) === startRank && !b[two]) add(from, two, piece, 0, FLAG_DOUBLE);
        }
        for (const side of [-1, 1]) {
          const to = one + side;
          if (!onBoard(to)) continue;
          if (b[to] && colorOf(b[to]!) === them) add(from, to, piece, b[to]!, FLAG_CAPTURE);
          else if (to === this.ep) add(from, to, piece, PAWN | them, FLAG_CAPTURE | FLAG_EP);
        }
        continue;
      }
      if (type === KNIGHT || type === KING) {
        for (const d of type === KNIGHT ? KNIGHT_STEPS : KING_STEPS) {
          const to = from + d;
          if (!onBoard(to)) continue;
          const target = b[to]!;
          if (!target) { if (!capturesOnly) add(from, to, piece, 0, 0); }
          else if (colorOf(target) === them) add(from, to, piece, target, FLAG_CAPTURE);
        }
        if (type === KING && !capturesOnly) this.castleMoves(from, piece, moves);
        continue;
      }
      const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : KING_STEPS;
      for (const d of dirs) {
        for (let to = from + d; onBoard(to); to += d) {
          const target = b[to]!;
          if (!target) { if (!capturesOnly) add(from, to, piece, 0, 0); continue; }
          if (colorOf(target) === them) add(from, to, piece, target, FLAG_CAPTURE);
          break;
        }
      }
    }
    return moves;
  }

  private castleMoves(from: number, piece: number, moves: EngineMove[]) {
    const us = this.side, them = us ^ 8, b = this.board;
    const home = us === WHITE ? squareIndex('e1') : squareIndex('e8');
    if (from !== home || this.attacked(from, them)) return;
    const [kingSide, queenSide] = us === WHITE ? [CASTLE_WK, CASTLE_WQ] : [CASTLE_BK, CASTLE_BQ];
    if (this.castling & kingSide && !b[from + 1] && !b[from + 2] && b[from + 3] === (ROOK | us)
      && !this.attacked(from + 1, them) && !this.attacked(from + 2, them)) {
      moves.push({ from, to: from + 2, piece, captured: 0, promo: 0, flags: FLAG_CASTLE });
    }
    if (this.castling & queenSide && !b[from - 1] && !b[from - 2] && !b[from - 3] && b[from - 4] === (ROOK | us)
      && !this.attacked(from - 1, them) && !this.attacked(from - 2, them)) {
      moves.push({ from, to: from - 2, piece, captured: 0, promo: 0, flags: FLAG_CASTLE });
    }
  }

  make(m: EngineMove) {
    const b = this.board;
    this.history.push({ move: m, castling: this.castling, ep: this.ep, kings: [this.kings[0], this.kings[1]] });
    b[m.to] = m.promo || m.piece;
    b[m.from] = 0;
    if (m.flags & FLAG_EP) b[m.to + (this.side === WHITE ? -16 : 16)] = 0;
    if (m.flags & FLAG_CASTLE) {
      const [rookFrom, rookTo] = m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
      b[rookTo] = b[rookFrom]!; b[rookFrom] = 0;
    }
    if (typeOf(m.piece) === KING) this.kings[this.side ? 1 : 0] = m.to;
    this.castling &= CASTLE_MASK[m.from]! & CASTLE_MASK[m.to]!;
    this.ep = m.flags & FLAG_DOUBLE ? (m.from + m.to) >> 1 : -1;
    this.side ^= 8;
  }

  unmake() {
    const undo = this.history.pop();
    if (!undo) return;
    const { move: m } = undo, b = this.board;
    this.side ^= 8;
    this.castling = undo.castling; this.ep = undo.ep; this.kings = undo.kings;
    b[m.from] = m.piece;
    if (m.flags & FLAG_EP) { b[m.to] = 0; b[m.to + (this.side === WHITE ? -16 : 16)] = m.captured; }
    else b[m.to] = m.captured;
    if (m.flags & FLAG_CASTLE) {
      const [rookFrom, rookTo] = m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
      b[rookFrom] = b[rookTo]!; b[rookTo] = 0;
    }
  }

  /** Fully legal moves for the side to move. */
  legalMoves(capturesOnly = false): EngineMove[] {
    const legal: EngineMove[] = [];
    const us = this.side;
    for (const m of this.pseudoMoves(capturesOnly)) {
      this.make(m);
      if (!this.inCheck(us)) legal.push(m);
      this.unmake();
    }
    return legal;
  }
}

/** Number of leaf positions `depth` plies ahead: the standard check that a move generator is correct. */
export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = pos.legalMoves();
  if (depth === 1) return moves.length;
  let total = 0;
  for (const m of moves) { pos.make(m); total += perft(pos, depth - 1); pos.unmake(); }
  return total;
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                           */
/* ------------------------------------------------------------------ */

const VALUE = [0, 100, 320, 330, 500, 900, 0];

// Piece-square tables from White's side, rank 8 first (as the board is drawn). Values in centipawns.
const PST: Record<number, number[]> = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
/** In the endgame the king should come to the centre. */
const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];

/** Index into a table for a piece of `color` on 0x88 square `sq` (tables are from White's side, rank 8 first). */
const pstIndex = (sq: number, color: number) => (color === WHITE ? (7 - rankOf(sq)) * 8 + fileOf(sq) : rankOf(sq) * 8 + fileOf(sq));

/** Static score in centipawns from the side to move's point of view. */
export function evaluate(pos: Position): number {
  const b = pos.board;
  let score = 0, nonPawn = 0, queens = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) { sq += 7; continue; }
    const p = b[sq]!;
    if (!p) continue;
    const type = typeOf(p);
    if (type === QUEEN) queens++;
    if (type !== PAWN && type !== KING) nonPawn += VALUE[type]!;
  }
  // Endgame: about a rook and a minor piece each, or less (both sides counted together).
  const endgame = nonPawn <= 2 * (VALUE[ROOK]! + VALUE[BISHOP]!) || (queens === 0 && nonPawn <= 2 * (VALUE[ROOK]! * 2));
  for (let sq = 0; sq < 128; sq++) {
    if (!onBoard(sq)) { sq += 7; continue; }
    const p = b[sq]!;
    if (!p) continue;
    const type = typeOf(p), color = colorOf(p);
    const table = type === KING && endgame ? KING_END : PST[type]!;
    const value = VALUE[type]! + table[pstIndex(sq, color)]!;
    score += color === WHITE ? value : -value;
  }
  return pos.side === WHITE ? score : -score;
}

/* ------------------------------------------------------------------ */
/* Search                                                               */
/* ------------------------------------------------------------------ */

const MATE = 100_000;

/** Captures first, most valuable victim by least valuable attacker; promotions too. */
function orderScore(m: EngineMove) {
  let s = 0;
  if (m.flags & FLAG_CAPTURE) s += 10 * VALUE[typeOf(m.captured)]! - VALUE[typeOf(m.piece)]! + 10_000;
  if (m.flags & FLAG_PROMO) s += VALUE[typeOf(m.promo)]! + 9_000;
  return s;
}
const ordered = (moves: EngineMove[]) => moves.sort((a, b) => orderScore(b) - orderScore(a));

class Timeout extends Error {}

export type SearchOptions = {
  depth: number;
  /** Stop deepening after this long and play the best move from the last finished depth. */
  timeMs?: number;
  /** Random centipawns added to each root move's score, so a weaker level makes human-like slips. */
  noise?: number;
  random?: () => number;
  /** FENs of earlier positions in the game. Returning to one counts as a draw, so a winning engine makes progress. */
  history?: string[];
};
export type SearchResult = { move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null; score: number; depth: number; nodes: number };

export function search(fen: string, { depth, timeMs = 8000, noise = 0, random = Math.random, history = [] }: SearchOptions): SearchResult {
  const pos = new Position(fen);
  const seen = new Set(history.map((h) => new Position(h).key()));
  const path: string[] = [];
  const started = Date.now();
  let nodes = 0;
  const tick = () => { if ((++nodes & 2047) === 0 && Date.now() - started > timeMs) throw new Timeout(); };

  const quiesce = (alpha: number, beta: number, qdepth: number): number => {
    tick();
    const stand = evaluate(pos);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qdepth <= 0) return alpha;
    for (const m of ordered(pos.legalMoves(true))) {
      pos.make(m);
      const score = -quiesce(-beta, -alpha, qdepth - 1);
      pos.unmake();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  };

  const negamax = (d: number, alpha: number, beta: number, ply: number): number => {
    tick();
    const key = pos.key();
    if (seen.has(key) || path.includes(key)) return 0;
    const moves = pos.legalMoves();
    if (!moves.length) return pos.inCheck() ? -MATE + ply : 0;
    if (d <= 0) return quiesce(alpha, beta, 6);
    path.push(key);
    try {
      for (const m of ordered(moves)) {
        pos.make(m);
        const score = -negamax(d - 1, -beta, -alpha, ply + 1);
        pos.unmake();
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    } finally { path.pop(); }
  };

  let rootMoves = ordered(pos.legalMoves());
  if (!rootMoves.length) return { move: null, score: pos.inCheck() ? -MATE : 0, depth: 0, nodes };
  let best = rootMoves[0]!, bestScore = -Infinity, reached = 0;

  path.push(pos.key());
  for (let d = 1; d <= depth; d++) {
    try {
      let iterBest = rootMoves[0]!, iterScore = -Infinity;
      const scored: { m: EngineMove; s: number }[] = [];
      for (const m of rootMoves) {
        pos.make(m);
        // With noise every root move needs an exact score, so search it with a full window.
        const alpha = noise ? -Infinity : iterScore;
        const s = -negamax(d - 1, -Infinity, -alpha, 1);
        pos.unmake();
        const jittered = s + (noise ? (random() * 2 - 1) * noise : 0);
        scored.push({ m, s: jittered });
        if (jittered > iterScore) { iterScore = jittered; iterBest = m; }
      }
      best = iterBest; bestScore = iterScore; reached = d;
      // Search the best moves first next time: better pruning.
      rootMoves = scored.sort((a, b) => b.s - a.s).map((x) => x.m);
      if (Math.abs(bestScore) > MATE - 100) break; // a forced mate was found
    } catch (e) {
      if (e instanceof Timeout) break;
      throw e;
    }
  }
  const promo = best.promo ? ('  nbrq'[typeOf(best.promo)] as 'q' | 'r' | 'b' | 'n') : undefined;
  return { move: { from: squareName(best.from), to: squareName(best.to), ...(promo ? { promotion: promo } : {}) }, score: Math.round(bestScore), depth: reached, nodes };
}

export type Difficulty = 'easy' | 'medium' | 'hard';
/** Search settings for each level. Easy looks 1–2 moves ahead and sometimes misjudges. */
export function levelOptions(level: Difficulty, random = Math.random): SearchOptions {
  if (level === 'easy') return { depth: random() < 0.5 ? 1 : 2, noise: 90, timeMs: 2000, random };
  if (level === 'medium') return { depth: 3, noise: 10, timeMs: 5000, random };
  return { depth: 4, timeMs: 9000, random };
}
