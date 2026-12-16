import { BONUS_EVERY, type Mode } from '@/lib/math-sprint/engine';

export function StreakProgressBar({ streak, mode }: { streak: number; mode: Mode }) {
  const progress = streak > 0 && streak % BONUS_EVERY === 0 ? BONUS_EVERY : streak % BONUS_EVERY;
  return (
    <div className="game-math-streak flex items-center gap-3">
      <p className="shrink-0 text-xs font-semibold tabular-nums text-primary" data-testid="math-streak">{streak} in a row</p>
      {mode === 'sprint' && (
        <>
          <div className="grid flex-1 grid-cols-5 gap-1" aria-hidden="true">
            {Array.from({ length: BONUS_EVERY }, (_, index) => (
              <span key={index} className={`h-1.5 rounded-full ${index < progress ? 'bg-[hsl(var(--ledger))]' : 'bg-secondary'}`} />
            ))}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">+2s every {BONUS_EVERY}</span>
        </>
      )}
    </div>
  );
}
