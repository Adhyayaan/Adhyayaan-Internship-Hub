import { Delete } from 'lucide-react';

const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', 'Backspace'];

export function NumericKeypad({ onKey }: { onKey: (key: string) => void }) {
  return (
    <div role="group" aria-label="Numeric keypad" className="mx-auto grid w-full max-w-md grid-cols-3 gap-2">
      {keys.map((key) => (
        <button key={key} type="button" onClick={() => onKey(key)} aria-keyshortcuts={key === '-' ? 'Minus' : key}
          aria-label={key === 'Backspace' ? 'Delete last digit' : key === '-' ? 'Toggle minus sign' : key}
          data-testid={`math-key-${key}`}
          className="grid min-h-12 touch-manipulation place-items-center rounded-xl border border-border bg-card text-lg font-semibold tabular-nums text-primary hover:bg-secondary active:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-14">
          {key === 'Backspace' ? <Delete aria-hidden="true" className="h-5 w-5" /> : key === '-' ? '−' : key}
        </button>
      ))}
    </div>
  );
}
