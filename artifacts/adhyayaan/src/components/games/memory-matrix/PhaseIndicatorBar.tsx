export function PhaseIndicatorBar({ phase, duration, visible, message }: {
  phase: 'memorize' | 'recall' | 'feedback'; duration: number; visible: boolean; message: string;
}) {
  return (
    <div className="game-matrix-phase space-y-2">
      <div role="status" className="text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground" data-testid="matrix-phase">{phase}</p>
        <p className="mt-1 text-sm font-semibold text-primary">{message}</p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
        {phase === 'memorize' && visible && <div className="matrix-countdown h-full origin-left rounded-full bg-primary/65" style={{ animationDuration: `${duration}ms` }} />}
      </div>
    </div>
  );
}
