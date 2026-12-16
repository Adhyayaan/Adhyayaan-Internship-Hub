import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MODE_LABELS, type GameOver } from '@/lib/memory-matrix/engine';

export function MatrixSummaryModal({ result, onClose, onReplay }: { result: GameOver | null; onClose: () => void; onReplay: () => void }) {
  if (!result) return null;
  const minutes = Math.floor(result.duration / 60);
  const seconds = String(result.duration % 60).padStart(2, '0');
  const stats = [
    ['Highest level', result.maxLevel],
    ['Most tiles remembered', result.maxTiles],
    ['Pattern accuracy', `${result.accuracy}%`],
    ['Session time', `${minutes}:${seconds}`],
  ];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" data-testid="dialog-matrix-results">
        <DialogHeader>
          <DialogTitle>Memory Matrix results</DialogTitle>
          <DialogDescription>{MODE_LABELS[result.mode]}. Accuracy is the share of patterns you recalled completely.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-2">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-card p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-primary">{value}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Done</Button>
          <Button onClick={onReplay}>Play again</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
