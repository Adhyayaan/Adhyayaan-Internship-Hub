import { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import { SudokuCell, type CellView } from './SudokuCell';

export function SudokuGrid({ cells, paused, selected, onSelect, onResume }: { cells: CellView[]; paused: boolean; selected: number | null; onSelect: (i: number) => void; onResume: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Arrow keys move the selection; keep keyboard focus on the selected square when focus is in the grid.
  useEffect(() => {
    const el = ref.current;
    if (!el || selected === null || !el.contains(document.activeElement)) return;
    el.querySelector<HTMLElement>(`[data-cell="${selected}"]`)?.focus();
  }, [selected]);
  return (
    <div className="sd-grid-wrap">
      <div ref={ref} role="grid" aria-label="Sudoku grid" aria-rowcount={9} aria-colcount={9} className={`sd-grid ${paused ? 'sd-paused' : ''}`} data-testid="sudoku-grid">
        {Array.from({ length: 9 }, (_, r) => (
          <div role="row" key={r} className="contents">
            {cells.slice(r * 9, r * 9 + 9).map((c) => <SudokuCell key={c.index} cell={c} onSelect={onSelect} />)}
          </div>
        ))}
      </div>
      {paused && (
        <div className="sd-pause-cover">
          <p className="font-display text-2xl font-semibold text-primary">Paused</p>
          <p className="text-sm text-muted-foreground">The grid is hidden and the timer has stopped.</p>
          <button type="button" onClick={onResume} data-testid="button-resume"
            className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <Play className="h-4 w-4" />Resume
          </button>
        </div>
      )}
    </div>
  );
}
