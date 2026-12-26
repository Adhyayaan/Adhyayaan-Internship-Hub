import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Color, PieceSymbol } from 'chess.js';
import { BASE, INK, SHAPES } from '../../../../adhyayaan/src/components/games/chess/piece-shapes';

/** The web's flat piece set, drawn with react-native-svg. */
export function Piece({ type, color, size }: { type: PieceSymbol; color: Color; size: number }) {
  const s = SHAPES[type];
  const ink = INK[color];
  return (
    <Svg viewBox="0 0 100 100" width={size} height={size}>
      <G fill={ink.fill} stroke={ink.stroke} strokeWidth={3.2} strokeLinejoin="round" strokeLinecap="round">
        {s.body.map((d) => <Path key={d} d={d} />)}
        {s.dots?.map(([cx, cy, r]) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={r < 3 ? ink.detail : ink.fill} stroke={r < 3 ? 'none' : ink.stroke} />)}
        <Path d={BASE} />
      </G>
      {s.lines ? <G fill="none" stroke={ink.detail} strokeWidth={2.6} strokeLinecap="round">{s.lines.map((d) => <Path key={d} d={d} />)}</G> : null}
    </Svg>
  );
}
