import { memo } from 'react';

export type CellView = {
  index: number; value: number; notes: number; given: boolean; hinted: boolean; wrong: boolean;
  selected: boolean; peer: boolean; same: boolean; noteMatch: number; shake: boolean; hidden: boolean; focusable: boolean;
};

const NOTE_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function describe(c: CellView) {
  const where = `Row ${Math.floor(c.index / 9) + 1}, column ${(c.index % 9) + 1}`;
  if (c.hidden) return `${where}, hidden while paused`;
  if (c.value) return `${where}, ${c.value}${c.given ? ', given' : c.hinted ? ', from a hint' : c.wrong ? ', incorrect' : ''}`;
  const notes = NOTE_DIGITS.filter((d) => c.notes & (1 << d));
  return `${where}, empty${notes.length ? `, notes ${notes.join(' ')}` : ''}`;
}

export const SudokuCell = memo(function SudokuCell({ cell, onSelect }: { cell: CellView; onSelect: (i: number) => void }) {
  const r = Math.floor(cell.index / 9), c = cell.index % 9;
  const cls = [
    'sd-cell',
    c % 3 === 2 && c < 8 ? 'sd-box-r' : '',
    r % 3 === 2 && r < 8 ? 'sd-box-b' : '',
    cell.selected ? 'sd-selected' : cell.wrong && !cell.hidden ? 'sd-wrong' : cell.same && !cell.hidden ? 'sd-same' : cell.peer ? 'sd-peer' : '',
    cell.given ? 'sd-given' : cell.hinted ? 'sd-hinted' : 'sd-entry',
    cell.wrong && !cell.hidden ? 'sd-wrong-text' : '',
    cell.shake ? 'sd-shake' : '',
  ].filter(Boolean).join(' ');
  return (
    <div role="gridcell" className="contents">
      <button type="button" className={cls} data-cell={cell.index} data-testid={`sudoku-cell-${cell.index}`} tabIndex={cell.focusable ? 0 : -1}
        aria-label={describe(cell)} aria-selected={cell.selected} onClick={() => onSelect(cell.index)}>
        {cell.hidden ? null : cell.value ? (
          <span className="sd-value">{cell.value}</span>
        ) : cell.notes ? (
          <span className="sd-notes" aria-hidden="true">
            {NOTE_DIGITS.map((d) => <span key={d} className={cell.noteMatch === d && cell.notes & (1 << d) ? 'sd-note-match' : ''}>{cell.notes & (1 << d) ? d : ''}</span>)}
          </span>
        ) : null}
      </button>
    </div>
  );
});
