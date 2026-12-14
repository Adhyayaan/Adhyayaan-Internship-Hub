import { Chess, type Square } from 'chess.js';
import { Piece } from './pieces';

const FILES = 'abcdefgh';

/** A small read-only board for lessons: shows where the piece on `focus` can move. */
export function MiniBoard({ fen, focus, check, size = 'min(100%, 15rem)' }: { fen: string; focus?: Square; check?: Square; size?: string }) {
  const c = new Chess(fen);
  const board = c.board();
  const moves = focus ? c.moves({ square: focus, verbose: true }) : [];
  return (
    <div className="gt-mini" style={{ width: size }}>
      {Array.from({ length: 64 }, (_, k) => {
        const r = Math.floor(k / 8), col = k % 8;
        const sq = `${FILES[col]}${8 - r}` as Square;
        const p = board[r]![col];
        const m = moves.find((x) => x.to === sq);
        return (
          <span key={sq} className={`gt-mini-sq ${(r + col) % 2 ? 'gt-mini-dark' : 'gt-mini-light'} ${focus === sq ? 'gt-mini-focus' : ''} ${check === sq ? 'gt-mini-check' : ''}`}>
            {p && <Piece type={p.type} color={p.color} className="gt-mini-piece" />}
            {m && <span className={m.captured ? 'gt-mini-ring' : 'gt-mini-dot'} />}
          </span>
        );
      })}
    </div>
  );
}
