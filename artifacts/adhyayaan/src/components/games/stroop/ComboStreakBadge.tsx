import { multiplier } from '@/lib/stroop/engine';

export function ComboStreakBadge({ streak }: { streak: number }) {
  return (
    <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold tabular-nums text-primary" data-testid="stroop-combo">
      {streak} streak · ×{multiplier(streak)}
    </span>
  );
}
