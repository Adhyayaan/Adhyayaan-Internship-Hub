import { ArrowDown, ArrowRight, ArrowUp, Ear, Grid3x3, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ChannelScore, SessionReport, Verdict } from '@/lib/nback/engine';

function ChannelCard({ title, icon: Icon, score }: { title: string; icon: typeof Ear; score: ChannelScore }) {
  return (
    <div className="rounded-xl border border-border p-3 text-left" data-testid={`report-${title.startsWith('Visual') ? 'position' : 'audio'}`}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{title}</p>
      <p className="mt-1 font-mono text-3xl font-semibold text-primary">{score.accuracy}%</p>
      <dl className="mt-2 grid grid-cols-3 gap-1 text-center text-xs">
        <div><dt className="text-muted-foreground">Hits</dt><dd className="font-semibold text-foreground">{score.hits}/{score.matches}</dd></div>
        <div><dt className="text-muted-foreground">False alarm</dt><dd className="font-semibold text-foreground">{score.falseAlarms}</dd></div>
        <div><dt className="text-muted-foreground">Missed</dt><dd className="font-semibold text-foreground">{score.misses}</dd></div>
      </dl>
    </div>
  );
}

export function PerformanceReportModal({ open, onOpenChange, report, position, audio, verdict, adaptive, onAgain }: {
  open: boolean; onOpenChange: (o: boolean) => void; report: SessionReport | null; position: ChannelScore | null; audio: ChannelScore | null;
  verdict: Verdict | null; adaptive: boolean; onAgain: () => void;
}) {
  if (!report || !verdict) return null;
  const Arrow = verdict.change === 'up' ? ArrowUp : verdict.change === 'down' ? ArrowDown : ArrowRight;
  const nextN = adaptive ? verdict.next : report.nLevel;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto" data-testid="dialog-nback-report">
        <DialogHeader className="items-center text-center sm:text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">{report.nLevel}-back · {Math.floor(report.duration / 60)}:{String(report.duration % 60).padStart(2, '0')}</p>
          <DialogTitle className="font-display text-3xl text-primary">Score {report.overallScore}%</DialogTitle>
          <DialogDescription>Accuracy is hits divided by hits, misses and false alarms, so guessing does not help.</DialogDescription>
        </DialogHeader>
        <div className={`grid gap-2 ${position && audio ? 'sm:grid-cols-2' : ''}`}>
          {position && <ChannelCard title="Visual working memory" icon={Grid3x3} score={position} />}
          {audio && <ChannelCard title="Auditory working memory" icon={Ear} score={audio} />}
        </div>
        <p className={`flex items-start gap-2 rounded-xl p-3 text-sm ${verdict.change === 'up' ? 'bg-[hsl(var(--ledger)/.1)] text-[hsl(var(--ledger))]' : verdict.change === 'down' ? 'bg-accent/10 text-accent' : 'bg-secondary text-foreground'}`} data-testid="report-verdict">
          <Arrow className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{verdict.message}{!adaptive && verdict.change !== 'stay' ? ' Adaptive mode is off, so change N yourself if you agree.' : ''}</span>
        </p>
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button className="min-h-11 w-full" onClick={onAgain} data-testid="button-nback-again"><Play />Next session at {nextN}-back</Button>
          <Button variant="ghost" className="min-h-11 w-full" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
