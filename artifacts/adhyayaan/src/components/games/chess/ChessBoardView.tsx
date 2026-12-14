import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Color, PieceSymbol, Square } from 'chess.js';
import { BOARD_THEMES, colorName, PIECE_NAME, type ThemeId } from '@/lib/chess/game';
import { Piece } from './pieces';

type Cell = { type: PieceSymbol; color: Color } | null;
type Target = { to: Square; capture: boolean };

const FILES = 'abcdefgh';
const squareAt = (row: number, col: number, orientation: Color) =>
  (orientation === 'w' ? `${FILES[col]}${8 - row}` : `${FILES[7 - col]}${row + 1}`) as Square;
const cellOf = (board: Cell[][], sq: Square) => board[8 - Number(sq[1])]![FILES.indexOf(sq[0]!)] ?? null;

type Drag = { from: Square; pointerId: number; startX: number; startY: number; x: number; y: number; moved: boolean };

export function ChessBoardView({
  board, fen, orientation, theme, lastMove, checkSquare, interactive, canSelect, targetsFrom, onMove, hint = null,
}: {
  /** A suggested move to mark on the board. */
  hint?: { from: Square; to: Square } | null;
  board: Cell[][];
  /** Changes whenever the position changes; clears any selection. */
  fen: string;
  orientation: Color;
  theme: ThemeId;
  lastMove: { from: Square; to: Square } | null;
  checkSquare: Square | null;
  interactive: boolean;
  canSelect: (sq: Square) => boolean;
  targetsFrom: (sq: Square) => Target[];
  onMove: (from: Square, to: Square) => void;
}) {
  const [selected, setSelected] = useState<Square | null>(null);
  const [focus, setFocus] = useState<Square>(orientation === 'w' ? 'e2' : 'e7');
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<{ sq: Square; wasSelected: boolean } | null>(null);
  const suppressClick = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setSelected(null); setDrag(null); }, [fen, interactive]);

  const targets = selected ? targetsFrom(selected) : [];
  const targetOf = (sq: Square) => targets.find((t) => t.to === sq);

  const tryMove = (from: Square, to: Square) => {
    if (!targetsFrom(from).some((t) => t.to === to)) return false;
    setSelected(null);
    onMove(from, to);
    return true;
  };

  /* Pointer: press a piece to select it; move far enough and it becomes a drag. */
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>, sq: Square) => {
    if (!interactive || e.button !== 0) return;
    if (selected && targetOf(sq)) return; // the click will make the move
    if (!canSelect(sq)) return;
    press.current = { sq, wasSelected: selected === sq };
    setSelected(sq);
    setDrag({ from: sq, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== drag.pointerId) return;
      setDrag((d) => d && { ...d, x: e.clientX, y: e.clientY, moved: d.moved || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6 });
    };
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== drag.pointerId) return;
      const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6;
      setDrag(null);
      if (!moved) return; // a plain click: the click handler decides
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      press.current = null;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-square]');
      const to = el?.dataset.square as Square | undefined;
      // Dropped off the board or on an illegal square: the piece goes back and stays selected.
      if (to && to !== drag.from) tryMove(drag.from, to);
    };
    const cancel = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.pointerId, drag?.from, drag?.moved, drag?.startX, drag?.startY]);

  const onClick = (sq: Square) => {
    if (suppressClick.current || !interactive) return;
    const p = press.current;
    press.current = null;
    if (selected && targetOf(sq)) { tryMove(selected, sq); return; }
    if (p && p.sq === sq) { if (p.wasSelected) setSelected(null); return; }
    if (canSelect(sq)) { setSelected(selected === sq ? null : sq); return; }
    setSelected(null);
  };

  /* Keyboard: one tab stop; arrows move around the board as seen on screen. */
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, sq: Square) => {
    const delta: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.key === 'Escape') { setSelected(null); return; }
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    let row = 0, col = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (squareAt(r, c, orientation) === sq) { row = r; col = c; }
    const next = squareAt(Math.min(7, Math.max(0, row + d[0])), Math.min(7, Math.max(0, col + d[1])), orientation);
    setFocus(next);
    gridRef.current?.querySelector<HTMLElement>(`[data-square="${next}"]`)?.focus();
  };

  const t = BOARD_THEMES[theme];
  const style = { '--cb-light': t.light, '--cb-dark': t.dark, '--cb-light-text': t.lightText, '--cb-dark-text': t.darkText } as CSSProperties;
  const dragging = drag?.moved ? drag : null;
  const dragPiece = dragging ? cellOf(board, dragging.from) : null;
  const cellSize = gridRef.current ? gridRef.current.clientWidth / 8 : 0;

  return (
    <div className="cb-wrap" style={style}>
      <div ref={gridRef} className={`cb-board ${dragging ? 'cb-dragging' : ''}`} role="grid" aria-label={`Chess board, ${colorName(orientation)} at the bottom`} data-testid="chess-board">
        {Array.from({ length: 8 }, (_, row) => (
          <div role="row" key={row} className="contents">
            {Array.from({ length: 8 }, (_, col) => {
              const sq = squareAt(row, col, orientation);
              const piece = cellOf(board, sq);
              const light = (row + col) % 2 === 0;
              const target = targetOf(sq);
              const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const label = [
                sq,
                piece ? `${colorName(piece.color).toLowerCase()} ${PIECE_NAME[piece.type]}` : 'empty',
                selected === sq ? 'selected' : '',
                target ? (target.capture ? 'capture available' : 'move available') : '',
                checkSquare === sq ? 'in check' : '',
                hint?.from === sq ? 'hint: move this piece' : hint?.to === sq ? 'hint: to here' : '',
              ].filter(Boolean).join(', ');
              return (
                <div role="gridcell" key={sq} className="contents">
                  <button
                    type="button"
                    data-square={sq}
                    data-testid={`square-${sq}`}
                    aria-label={label}
                    aria-pressed={selected === sq}
                    tabIndex={focus === sq ? 0 : -1}
                    onFocus={() => setFocus(sq)}
                    onPointerDown={(e) => onPointerDown(e, sq)}
                    onClick={() => onClick(sq)}
                    onKeyDown={(e) => onKeyDown(e, sq)}
                    className={`cb-sq ${light ? 'cb-light' : 'cb-dark'} ${isLast ? 'cb-last' : ''} ${selected === sq ? 'cb-selected' : ''} ${checkSquare === sq ? 'cb-check' : ''} ${hint && (hint.from === sq || hint.to === sq) ? (hint.from === sq ? 'cb-hint cb-hint-from' : 'cb-hint') : ''} ${interactive && (canSelect(sq) || target) ? 'cb-live' : ''}`}
                  >
                    {col === 0 && <span className="cb-rank" aria-hidden="true">{sq[1]}</span>}
                    {row === 7 && <span className="cb-file" aria-hidden="true">{sq[0]}</span>}
                    {piece && <Piece type={piece.type} color={piece.color} className={`cb-piece ${dragging?.from === sq ? 'cb-ghosted' : ''}`} />}
                    {target && <span className={target.capture ? 'cb-ring' : 'cb-dot'} aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {dragging && dragPiece && cellSize > 0 && (
        <div className="cb-drag" aria-hidden="true" style={{ width: cellSize, height: cellSize, transform: `translate(${dragging.x - cellSize / 2}px, ${dragging.y - cellSize / 2}px)` }}>
          <Piece type={dragPiece.type} color={dragPiece.color} className="cb-piece" />
        </div>
      )}
    </div>
  );
}
