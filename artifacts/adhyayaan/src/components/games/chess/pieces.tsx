import type { Color, PieceSymbol } from 'chess.js';
import { BASE, INK, SHAPES } from './piece-shapes';

export function Piece({ type, color, className }: { type: PieceSymbol; color: Color; className?: string }) {
  const s = SHAPES[type];
  const ink = INK[color];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <g fill={ink.fill} stroke={ink.stroke} strokeWidth={3.2} strokeLinejoin="round" strokeLinecap="round">
        {s.body.map((d) => <path key={d} d={d} />)}
        {s.dots?.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={r < 3 ? ink.detail : ink.fill} stroke={r < 3 ? 'none' : ink.stroke} />)}
        <path d={BASE} />
      </g>
      {s.lines && <g fill="none" stroke={ink.detail} strokeWidth={2.6} strokeLinecap="round">{s.lines.map((d) => <path key={d} d={d} />)}</g>}
    </svg>
  );
}
