import type { Problem } from '@/lib/math-sprint/engine';

export function EquationDisplay({ problem, answer, wrong }: { problem: Problem; answer: string; wrong: boolean }) {
  const expression = problem.expression.includes('?') ? problem.expression : `${problem.expression} = ?`;
  return (
    <div className={`game-math-equation grid min-h-36 content-center justify-items-center gap-3 rounded-2xl border bg-card px-3 py-5 text-center shadow-sm sm:min-h-48 ${wrong ? 'border-destructive/60' : 'border-border'}`}>
      <p aria-live="polite" aria-atomic="true" data-testid="math-equation"
        className="font-display text-[clamp(1.55rem,6vw,3rem)] font-bold leading-tight text-primary tabular-nums">{expression}</p>
      <output aria-label="Your answer" data-testid="math-answer" className="min-w-28 rounded-lg bg-secondary px-4 py-1.5 font-mono text-xl font-semibold tabular-nums text-primary">
        {answer || <span className="text-sm font-normal text-muted-foreground">Your answer</span>}
      </output>
    </div>
  );
}
