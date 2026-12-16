import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MatrixTile, type TileState } from './MatrixTile';

export function MatrixBoard({ size, target, preview, selected, wrongTile, phase, onSelect }: {
  size: number; target: readonly number[]; preview: readonly number[]; selected: readonly number[];
  wrongTile: number | null; phase: 'memorize' | 'recall' | 'feedback'; onSelect: (tile: number) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(0);
  const recalling = phase === 'recall';
  const focusTile = (i: number) => grid.current?.querySelector<HTMLButtonElement>(`[data-matrix-tile="${i}"]`)?.focus({ preventScroll: true });

  useLayoutEffect(() => {
    if (recalling) {
      setFocused(0);
      grid.current?.querySelector<HTMLButtonElement>('[data-matrix-tile="0"]')?.focus({ preventScroll: true });
    }
  }, [recalling]);

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!recalling) return;
    const row = Math.floor(focused / size), column = focused % size;
    let next: number;
    switch (event.key) {
      case 'ArrowUp': next = row > 0 ? focused - size : focused; break;
      case 'ArrowDown': next = row < size - 1 ? focused + size : focused; break;
      case 'ArrowLeft': next = column > 0 ? focused - 1 : focused; break;
      case 'ArrowRight': next = column < size - 1 ? focused + 1 : focused; break;
      case 'Home': next = 0; break;
      case 'End': next = size * size - 1; break;
      default: return;
    }
    event.preventDefault();
    focusTile(next);
  };

  return (
    <div ref={grid} role="group" aria-label={`${size} by ${size} memory board`} data-testid="matrix-board" data-phase={phase}
      onKeyDown={navigate}
      className={`game-matrix-board mx-auto grid aspect-square w-full max-w-[29rem] rounded-2xl border border-border bg-secondary/45 ${phase === 'memorize' ? 'pointer-events-none' : ''}`}
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gap: size > 4 ? 'clamp(4px, 1vw, 8px)' : 'clamp(6px, 1.4vw, 12px)', padding: size > 4 ? 'clamp(6px, 1.4vw, 12px)' : 'clamp(10px, 2vw, 16px)' }}>
      {Array.from({ length: size * size }, (_, index) => {
        let state: TileState = 'neutral';
        if (preview.includes(index)) state = 'preview';
        else if (selected.includes(index)) state = 'correct';
        else if (phase === 'feedback' && index === wrongTile) state = 'wrong';
        else if (phase === 'feedback' && target.includes(index)) state = 'missed';
        return (
          <MatrixTile key={index} index={index} size={size} state={state} disabled={!recalling}
            tabIndex={recalling && focused === index ? 0 : -1} onFocus={() => setFocused(index)} onSelect={() => onSelect(index)} />
        );
      })}
    </div>
  );
}
