import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { chessGame } from './engines';
import { Piece } from './Piece';

type Cell = { type: PieceSymbol; color: Color } | null;
type Target = { to: Square; capture: boolean };
const FILES = 'abcdefgh';
const squareAt = (row: number, col: number, o: Color) => (o === 'w' ? `${FILES[col]}${8 - row}` : `${FILES[7 - col]}${row + 1}`) as Square;
const cellOf = (board: Cell[][], sq: Square) => board[8 - Number(sq[1])]![FILES.indexOf(sq[0]!)] ?? null;
const DOT = 'rgba(22,26,38,0.3)';

/** The web's ChessBoardView: tap a piece, then tap a dot. */
// shortcut: tap-to-move only (the web also drags pieces), add a PanResponder drag if players ask for it.
export function ChessBoard({ board, fen, orientation, theme, lastMove, checkSquare, interactive, canSelect, targetsFrom, onMove, hint = null, size }: {
  board: Cell[][]; fen: string; orientation: Color; theme: chessGame.ThemeId; lastMove: { from: Square; to: Square } | null; checkSquare: Square | null;
  interactive: boolean; canSelect: (sq: Square) => boolean; targetsFrom: (sq: Square) => Target[]; onMove: (from: Square, to: Square) => void;
  hint?: { from: Square; to: Square } | null; size: number;
}) {
  const [selected, setSelected] = useState<Square | null>(null);
  useEffect(() => { setSelected(null); }, [fen, interactive]);
  const targets = selected ? targetsFrom(selected) : [];
  const t = chessGame.BOARD_THEMES[theme];
  const cell = size / 8;

  const onPress = (sq: Square) => {
    if (!interactive) return;
    if (selected && targets.some((x) => x.to === sq)) { setSelected(null); onMove(selected, sq); return; }
    setSelected(canSelect(sq) && selected !== sq ? sq : null);
  };

  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, overflow: 'hidden' }} accessibilityLabel={`Chess board, ${chessGame.colorName(orientation)} at the bottom`}>
      {Array.from({ length: 8 }, (_, row) => (
        <View key={row} style={{ flexDirection: 'row' }}>
          {Array.from({ length: 8 }, (_, col) => {
            const sq = squareAt(row, col, orientation);
            const piece = cellOf(board, sq);
            const light = (row + col) % 2 === 0;
            const target = targets.find((x) => x.to === sq);
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const label = [sq, piece ? `${chessGame.colorName(piece.color).toLowerCase()} ${chessGame.PIECE_NAME[piece.type]}` : 'empty',
              selected === sq ? 'selected' : '', target ? (target.capture ? 'capture available' : 'move available') : '',
              checkSquare === sq ? 'in check' : '', hint?.from === sq ? 'hint: move this piece' : hint?.to === sq ? 'hint: to here' : ''].filter(Boolean).join(', ');
            return (
              <Pressable key={sq} onPress={() => onPress(sq)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: selected === sq }}
                style={{ width: cell, height: cell, backgroundColor: light ? t.light : t.dark, alignItems: 'center', justifyContent: 'center' }}>
                {isLast || selected === sq ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.turmeric + (selected === sq ? '9e' : '61') }]} /> : null}
                {checkSquare === sq ? <View style={[StyleSheet.absoluteFill, styles.check]} /> : null}
                {hint && (hint.from === sq || hint.to === sq) ? <View style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: hint.from === sq ? colors.primary : colors.turmeric }]} /> : null}
                {col === 0 ? <T style={[styles.coord, { left: 3, top: 2, color: light ? t.lightText : t.darkText }]}>{sq[1]}</T> : null}
                {row === 7 ? <T style={[styles.coord, { right: 3, bottom: 1, color: light ? t.lightText : t.darkText }]}>{sq[0]}</T> : null}
                {piece ? <Piece type={piece.type} color={piece.color} size={cell * 0.88} /> : null}
                {target ? <View pointerEvents="none" style={target.capture ? [styles.ring, { borderRadius: cell }] : [styles.dot, { width: cell * 0.3, height: cell * 0.3, borderRadius: cell }]} /> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A small read-only board for lessons: shows where the piece on `focus` can move. */
export function MiniBoard({ fen, focus, check, size = 220 }: { fen: string; focus?: Square; check?: Square; size?: number }) {
  const c = new Chess(fen);
  const board = c.board();
  const moves = focus ? c.moves({ square: focus, verbose: true }) : [];
  const cell = size / 8;
  return (
    <View style={{ width: size, height: size, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}>
      {Array.from({ length: 64 }, (_, k) => {
        const r = Math.floor(k / 8), col = k % 8;
        const sq = `${FILES[col]}${8 - r}` as Square;
        const p = board[r]![col];
        const m = moves.find((x) => x.to === sq);
        return (
          <View key={sq} style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center', backgroundColor: (r + col) % 2 ? '#B4875F' : '#EEDCBF' }}>
            {focus === sq ? <View style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: colors.primary }]} /> : null}
            {check === sq ? <View style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: colors.destructive }]} /> : null}
            {p ? <Piece type={p.type} color={p.color} size={cell * 0.9} /> : null}
            {m ? <View style={m.captured ? { position: 'absolute', top: '5%', left: '5%', right: '5%', bottom: '5%', borderRadius: cell, borderWidth: 2, borderColor: 'rgba(22,26,38,0.55)' }
              : { position: 'absolute', width: cell * 0.28, height: cell * 0.28, borderRadius: cell, backgroundColor: 'rgba(22,26,38,0.45)' }} /> : null}
          </View>
        );
      })}
    </View>
  );
}

/** One side of the game: name, the pieces it has taken, its material lead and its clock. */
export function PlayerCard({ color, name, active, thinking, captured, lead, clockMs, lowTime }: {
  color: Color; name: string; active: boolean; thinking: boolean; captured: PieceSymbol[]; lead: number; clockMs: number | null; lowTime: boolean;
}) {
  const opp: Color = color === 'w' ? 'b' : 'w';
  const clockBg = active ? (lowTime ? colors.destructive : colors.primary) : colors.secondary;
  const clockFg = active ? colors.primaryForeground : lowTime ? colors.destructive : colors.mutedForeground;
  return (
    <View style={[styles.card, active && styles.cardActive]}>
      <View style={[styles.swatch, { backgroundColor: color === 'w' ? '#FBFAF6' : '#2A2E3B' }]} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="label" numberOfLines={1}>{name}{thinking ? <T variant="small"> thinking…</T> : null}</T>
        <View style={styles.caps} accessibilityLabel={captured.length ? `Captured: ${captured.map((p) => chessGame.PIECE_NAME[p]).join(', ')}${lead > 0 ? `. Ahead by ${lead}` : ''}` : 'No captures yet'}>
          {captured.map((p, i) => <View key={i} style={{ marginRight: -4 }}><Piece type={p} color={opp} size={16} /></View>)}
          {lead > 0 ? <T variant="small" style={{ marginLeft: 8, fontFamily: fonts.bold, color: colors.foreground }}>+{lead}</T> : null}
        </View>
      </View>
      {clockMs !== null ? (
        <View style={[styles.clock, { backgroundColor: clockBg }]} accessibilityLabel={`${name} clock ${chessGame.formatClock(clockMs)}`}>
          <T style={[styles.clockText, { color: clockFg }]}>{chessGame.formatClock(clockMs)}</T>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  check: { borderWidth: 3, borderColor: '#d6202e', backgroundColor: 'rgba(230,50,65,0.35)' },
  coord: { position: 'absolute', fontSize: 9, lineHeight: 11, fontFamily: fonts.bold },
  dot: { position: 'absolute', backgroundColor: DOT },
  ring: { position: 'absolute', top: '4%', left: '4%', right: '4%', bottom: '4%', borderWidth: 4, borderColor: 'rgba(22,26,38,0.34)' },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 8, paddingHorizontal: space.md },
  cardActive: { borderColor: colors.primary + '73', borderLeftWidth: 3, borderLeftColor: colors.accent },
  swatch: { width: 16, height: 16, borderRadius: 5, borderWidth: 1, borderColor: colors.primary + '59' },
  caps: { flexDirection: 'row', alignItems: 'center', minHeight: 18 },
  clock: { minWidth: 72, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center' },
  clockText: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 20, fontVariant: ['tabular-nums'] },
});
