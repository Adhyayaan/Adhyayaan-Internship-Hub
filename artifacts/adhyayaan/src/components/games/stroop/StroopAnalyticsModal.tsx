import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MODE_LABELS, type summarize } from '@/lib/stroop/engine';

export type StroopReport = ReturnType<typeof summarize> & { answered: number; elapsedMs: number };
const timeLabel = (ms: number | null) => ms === null ? '—' : `${ms} ms`;

export function StroopAnalyticsModal({ report, onClose }: { report: StroopReport | null; onClose: () => void }) {
  if (!report) return null;
  const { result, answered, correct, elapsedMs, congruentMs, incongruentMs } = report;
  const metrics = [
    { label: 'Score', value: String(result.score) },
    { label: 'Accuracy', value: `${result.accuracy}% (${correct}/${answered})` },
    { label: 'Best streak', value: String(result.bestStreak) },
    { label: 'Average reaction', value: timeLabel(result.avgReactionMs) },
    { label: 'Congruent trials', value: timeLabel(congruentMs) },
    { label: 'Incongruent trials', value: timeLabel(incongruentMs) },
  ];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" data-testid="dialog-stroop-results">
        <DialogHeader>
          <DialogTitle>Stroop results</DialogTitle>
          <DialogDescription>
            {MODE_LABELS[result.mode]} · {answered} answered
            {result.mode === 'precision' ? ` · ${(elapsedMs / 1000).toFixed(1)}s including penalties` : ''}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-2">
          {metrics.map(({ label, value }) => (
            <div key={label} className="rounded-lg border border-border p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-semibold tabular-nums text-primary">{value}</dd>
            </div>
          ))}
          <div className="col-span-2 rounded-lg bg-secondary p-3">
            <dt className="text-sm font-semibold text-primary">Stroop interference</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums text-primary" data-testid="stroop-interference">
              {timeLabel(result.interferenceMs)}
            </dd>
            <dd className="mt-1 text-xs text-muted-foreground">
              {result.interferenceMs === null
                ? 'Answer both trial types correctly to measure interference.'
                : 'Average reaction time on conflicting trials minus matching trials. Reaction times use correct answers.'}
            </dd>
          </div>
        </dl>
        <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
