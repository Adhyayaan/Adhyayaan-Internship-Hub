import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DIFFICULTIES, formatClock, MODE_LABELS, OPERATIONS, type GameOver } from '@/lib/math-sprint/engine';

export type MathReport = { result: GameOver; elapsedMs: number; personalBest: boolean };
const seconds = (value: number | null) => value === null ? '—' : `${value.toFixed(2)} s`;
const percent = (value: number | null) => value === null ? '—' : `${value}%`;

export function MathReportModal({ report, onClose, onReplay }: { report: MathReport | null; onClose: () => void; onReplay: () => void }) {
  if (!report) return null;
  const { result } = report;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" data-testid="dialog-math-results">
        <DialogHeader>
          <DialogTitle>Mental Math results</DialogTitle>
          <DialogDescription>{DIFFICULTIES[result.difficulty].label} · {MODE_LABELS[result.mode]}</DialogDescription>
        </DialogHeader>
        {result.mode === 'speedrun' && <p className="text-sm font-semibold text-primary">{formatClock(report.elapsedMs, true)} · {report.personalBest ? 'New personal best' : 'Finish time'}</p>}
        <dl className="grid grid-cols-3 gap-2">
          <div><dt className="text-xs text-muted-foreground">Solved</dt><dd className="text-lg font-semibold tabular-nums">{result.solvedCount}</dd></div>
          <div><dt className="text-xs text-muted-foreground">First-try accuracy</dt><dd className="text-lg font-semibold tabular-nums">{percent(result.accuracy)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Average time</dt><dd className="text-lg font-semibold tabular-nums">{seconds(result.avgSecondsPerQuestion)}</dd></div>
        </dl>
        <table className="w-full text-left text-sm">
          <caption className="pb-2 text-left font-semibold text-primary">Performance by operation</caption>
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr><th scope="col" className="pb-2">Operation</th><th scope="col" className="pb-2">Accuracy</th><th scope="col" className="pb-2">Avg. time</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {OPERATIONS.map((operation) => {
              const stats = result.operationBreakdown[operation];
              return (
                <tr key={operation}>
                  <th scope="row" className="py-2 font-medium capitalize">{operation} <span className="text-xs text-muted-foreground">({stats.attempted})</span></th>
                  <td className="tabular-nums">{percent(stats.accuracy)}</td>
                  <td className="tabular-nums">{seconds(stats.avgSecondsPerQuestion)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">Accuracy counts answers solved without a correction. Skips count as misses and are included in average time.</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Done</Button>
          <Button onClick={onReplay}>Play again</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
