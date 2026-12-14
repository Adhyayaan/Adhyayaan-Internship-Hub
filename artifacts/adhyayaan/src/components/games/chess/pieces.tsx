import type { Color, PieceSymbol } from 'chess.js';

/* Original flat piece set, drawn on a 100 × 100 grid. Each piece is one silhouette plus a shared base. */
const BASE = 'M27 78h46a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H27a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z';
const SHAPES: Record<PieceSymbol, { body: string[]; dots?: [number, number, number][]; lines?: string[] }> = {
  p: { body: ['M39 78c2-12 6-20 6-28h10c0 8 4 16 6 28Z', 'M38 47a12 3.5 0 0 1 24 0a12 3.5 0 0 1-24 0Z'], dots: [[50, 31, 12]] },
  r: {
    body: ['M29 18h10v8h6v-8h10v8h6v-8h10v17l-7 7v28l6 8H30l6-8V42l-7-7Z'],
    lines: ['M36 42h28', 'M36 70h28'],
  },
  n: {
    body: ['M35 78c0-14 4-21 13-29c-7 1-14 4-20 8c-5-3-6-9-2-13l18-16c2-6 6-10 11-12l2-7l5 9c11 6 15 20 13 37c-1 9-3 15-3 23Z'],
    dots: [[52, 31, 2.6]],
    lines: ['M41 33c4 0 6 2 6 2'],
  },
  b: {
    body: ['M50 18c12 10 17 22 11 34H39c-6-12-1-24 11-34Z', 'M41 54h18c-2 10 1 17 5 24H36c4-7 7-14 5-24Z'],
    dots: [[50, 13, 4.5]],
    lines: ['M55 28l-7 10', 'M40 54h20'],
  },
  q: {
    body: ['M23 32l11 26l4-31l9 28l3-32l3 32l9-28l4 31l11-26l-7 42H30Z'],
    dots: [[23, 30, 4.5], [37, 24, 4.5], [50, 20, 4.5], [63, 24, 4.5], [77, 30, 4.5]],
    lines: ['M31 66h38'],
  },
  k: {
    body: ['M47 8h6v8h7v6h-7v9h-6v-9h-7v-6h7Z', 'M29 47c0-9 11-14 21-7c10-7 21-2 21 7c0 10-6 19-6 27H35c0-8-6-17-6-27Z'],
    lines: ['M36 66h28', 'M50 40v26'],
  },
};

const INK: Record<Color, { fill: string; stroke: string; detail: string }> = {
  w: { fill: '#FBFAF6', stroke: '#1E2230', detail: '#1E2230' },
  b: { fill: '#2A2E3B', stroke: '#11131A', detail: '#C9CDD8' },
};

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
