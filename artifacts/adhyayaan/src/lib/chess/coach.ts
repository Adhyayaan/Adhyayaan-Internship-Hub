import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CENTRE = new Set(['d4', 'e4', 'd5', 'e5']);
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Plain-language reasons a suggested move is good, most important first. */
export function explainMove(fen: string, mv: { from: string; to: string; promotion?: string }): { move: Move; reasons: string[] } | null {
  const before = new Chess(fen);
  const me = before.turn();
  const piece = before.get(mv.from as Square);
  if (!piece) return null;
  const wasAttacked = before.isAttacked(mv.from as Square, other(me)) && piece.type !== 'k';
  let move: Move;
  try { move = before.move(mv); } catch { return null; }
  const after = before;
  const reasons: string[] = [];
  if (after.isCheckmate()) return { move, reasons: ['This is checkmate: the king is attacked and has no way out. You win!'] };
  if (move.promotion) reasons.push(`Your pawn reaches the last row and becomes a ${NAME[move.promotion]}.`);
  if (move.flags.includes('k') || move.flags.includes('q')) reasons.push('Castling tucks your king into the corner, safe behind pawns, and brings a rook into the game.');
  if (move.captured) {
    const safe = !after.isAttacked(move.to, other(me));
    reasons.push(`It captures a ${NAME[move.captured]} (worth ${VALUE[move.captured]})${safe ? ' and your piece is safe on its new square' : ''}.`);
  }
  if (after.inCheck()) reasons.push('It puts the king in check, so your opponent must deal with that first.');
  if (wasAttacked && !move.captured && !after.isAttacked(move.to, other(me))) reasons.push(`Your ${NAME[piece.type]} was under attack; this moves it out of danger.`);
  const moveNo = Number(fen.split(' ')[5] ?? 1);
  if (!reasons.length && moveNo <= 10) {
    if ((piece.type === 'n' || piece.type === 'b') && (move.from[1] === '1' || move.from[1] === '8')) reasons.push(`It develops your ${NAME[piece.type]}: bring knights and bishops out early so they can join the fight.`);
    else if (piece.type === 'p' && CENTRE.has(move.to)) reasons.push('It puts a pawn in the centre, which gives your pieces room to move.');
  }
  if (!reasons.length && CENTRE.has(move.to)) reasons.push('It takes control of the centre of the board.');
  if (!reasons.length) reasons.push('The computer suggests this move after comparing your options.');
  return { move, reasons };
}

/** Squares of `color`'s pieces that are attacked and not defended, most valuable first. */
export function loosePieces(fen: string, color: Color) {
  const c = new Chess(fen);
  const out: { square: Square; type: PieceSymbol }[] = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === 'k') continue;
    if (c.isAttacked(p.square, other(color)) && !c.isAttacked(p.square, color)) out.push({ square: p.square, type: p.type });
  }
  return out.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
}

/** One short tip for the player to move, or null when there is nothing worth saying. */
export function beginnerTip(fen: string): { text: string; tone: 'tip' | 'warn' } | null {
  const c = new Chess(fen);
  const me = c.turn();
  if (c.isGameOver()) return null;
  if (c.inCheck()) return { text: 'Your king is in check. You must get out of it: move the king, put a piece in the way, or capture the attacker.', tone: 'warn' };
  const mateInOne = c.moves({ verbose: true }).some((m) => { c.move(m); const mate = c.isCheckmate(); c.undo(); return mate; });
  if (mateInOne) return { text: 'There is a checkmate in one move! Look at every check you can give.', tone: 'tip' };
  const loose = loosePieces(fen, me);
  if (loose.length) {
    const p = loose[0]!;
    return { text: `Watch out: your ${NAME[p.type]} on ${p.square} is under attack and nothing protects it. Move it, protect it, or capture the attacker.`, tone: 'warn' };
  }
  const theirs = loosePieces(fen, other(me));
  if (theirs.length) {
    const p = theirs[0]!;
    return { text: `Look at ${p.square}: their ${NAME[p.type]} is attacked and unprotected. Can you take it safely?`, tone: 'tip' };
  }
  const moveNo = Number(fen.split(' ')[5] ?? 1);
  const castled = !c.getCastlingRights(me).k && !c.getCastlingRights(me).q;
  if (moveNo <= 2) return { text: 'A good start: move a centre pawn (e or d) two squares, then bring out knights and bishops.', tone: 'tip' };
  if (moveNo <= 10 && !castled) return { text: 'Opening plan: bring out your knights and bishops, then castle to keep your king safe.', tone: 'tip' };
  return { text: 'Before each move, ask: what is my opponent threatening? Then look for checks and captures.', tone: 'tip' };
}
