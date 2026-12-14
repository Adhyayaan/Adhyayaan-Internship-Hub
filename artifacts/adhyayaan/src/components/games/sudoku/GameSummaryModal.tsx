import { Clock3, Lightbulb, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatTime, LEVELS, MISTAKE_LIMIT, type GameOverReport, type MistakeMode } from '@/lib/sudoku/game';

export function GameSummaryModal({ report, mode, open, onOpenChange, onNew }: { report: GameOverReport | null; mode: MistakeMode; open: boolean; onOpenChange: (o: boolean) => void; onNew: () => void }) {
  if (!report) return null;
  const level = LEVELS.find((l) => l.id === report.difficulty)?.label ?? report.difficulty;
  const stats = [
    { icon: Clock3, label: 'Time', value: formatTime(report.timeElapsed * 1000) },
    { icon: XCircle, label: 'Mistakes', value: mode === 'limit' ? `${report.mistakes} of ${MISTAKE_LIMIT}` : String(report.mistakes) },
    { icon: Lightbulb, label: 'Hints', value: String(report.hintsUsed) },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm text-center" data-testid="dialog-sudoku-summary">
        <DialogHeader className="items-center text-center sm:text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">{level} puzzle</p>
          <DialogTitle className="font-display text-3xl text-primary">{report.completed ? 'Puzzle solved' : 'Out of mistakes'}</DialogTitle>
          <DialogDescription>
            {report.completed
              ? report.hintsUsed || report.mistakes ? 'Every square is filled in correctly.' : 'Every square correct, with no mistakes and no hints.'
              : `That was mistake number ${MISTAKE_LIMIT}, so this game is over. Zen mode lets you keep going after mistakes.`}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-3 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-border px-2 py-3">
              <dt className="flex items-center justify-center gap-1 text-xs text-muted-foreground"><s.icon className="h-3.5 w-3.5" aria-hidden="true" />{s.label}</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-foreground">{s.value}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button className="min-h-11 w-full" onClick={onNew} data-testid="button-sudoku-summary-new"><RotateCcw />New {level} puzzle</Button>
          <Button variant="ghost" className="min-h-11 w-full" onClick={() => onOpenChange(false)}>Look at the grid</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
