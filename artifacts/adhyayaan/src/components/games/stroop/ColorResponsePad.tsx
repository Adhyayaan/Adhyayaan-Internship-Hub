import { COLORS, type Color } from '@/lib/stroop/engine';

export function ColorResponsePad({ locked, onAnswer }: { locked: boolean; onAnswer: (color: Color) => void }) {
  return (
    <div role="group" aria-label="Color responses" className="game-stroop-pad grid grid-cols-2 gap-2 sm:grid-cols-4">
      {COLORS.map((color, index) => (
        <button key={color.id} type="button" aria-disabled={locked} aria-keyshortcuts={`${index + 1} ${color.key.toUpperCase()}`}
          onClick={() => { if (!locked) onAnswer(color.id); }} data-testid={`stroop-answer-${color.id}`}
          className="flex min-h-16 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 text-left text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default">
          <span className="flex items-center gap-2"><span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-sm" style={{ backgroundColor: color.ink }} />{color.label}</span>
          <kbd aria-hidden="true" className="text-xs font-normal text-muted-foreground">{index + 1}/{color.key.toUpperCase()}</kbd>
        </button>
      ))}
    </div>
  );
}
