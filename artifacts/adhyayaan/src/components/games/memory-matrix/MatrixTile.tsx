import { Check, X } from 'lucide-react';

export type TileState = 'neutral' | 'preview' | 'correct' | 'missed' | 'wrong';

const style: Record<TileState, string> = {
  neutral: 'border-border bg-card text-muted-foreground enabled:hover:border-primary/60',
  preview: 'scale-95 border-slate-700 bg-slate-700 text-white',
  correct: 'border-[#659181] bg-[#d9ebe2] text-[#245746]',
  missed: 'border-[#bb9145] bg-[#f9eac4] text-[#694b16]',
  wrong: 'border-destructive bg-destructive/10 text-destructive',
};

export function MatrixTile({ index, size, state, disabled, tabIndex, onSelect, onFocus }: {
  index: number; size: number; state: TileState; disabled: boolean; tabIndex: number;
  onSelect: () => void; onFocus: () => void;
}) {
  const label = `Row ${Math.floor(index / size) + 1}, column ${index % size + 1}`;
  const detail = state === 'correct' ? ', remembered' : state === 'missed' ? ', missed target' : state === 'wrong' ? ', incorrect selection' : '';
  return (
    <button type="button" disabled={disabled} tabIndex={tabIndex} aria-label={label + detail}
      aria-disabled={state === 'correct' || undefined} onFocus={onFocus} onClick={onSelect}
      data-matrix-tile={index} data-state={state}
      className={`grid aspect-square min-w-0 touch-manipulation select-none place-items-center rounded-[20%] border-2 motion-safe:transition-[transform,background-color,border-color] motion-safe:duration-150 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${style[state]}`}>
      {state === 'correct' && <Check aria-hidden="true" className="h-1/2 w-1/2" />}
      {state === 'wrong' && <X aria-hidden="true" className="h-1/2 w-1/2" />}
      {(state === 'preview' || state === 'missed') && <span className="h-1/4 w-1/4 rounded-full bg-current" aria-hidden="true" />}
    </button>
  );
}
