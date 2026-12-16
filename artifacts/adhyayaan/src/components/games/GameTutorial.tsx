import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, GraduationCap, Lightbulb, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { loadOnboarding, saveOnboarding, type GameId } from '@/lib/games/onboarding';

export type TutorialStep = { title: string; body: ReactNode; visual?: ReactNode };

export function useGameTutorial(game: GameId) {
  const [preferences, setPreferences] = useState(() => loadOnboarding(game));
  const [open, setOpen] = useState(!preferences.seen);
  const update = (next: typeof preferences) => {
    setPreferences(next);
    saveOnboarding(game, next);
  };
  const onOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value && !preferences.seen) update({ ...preferences, seen: true });
  };
  return {
    open,
    onOpenChange,
    onFinish: () => onOpenChange(false),
    bar: { tips: preferences.tips, onTips: (tips: boolean) => update({ ...preferences, tips }), onLearn: () => setOpen(true) },
  };
}

/** A short step-by-step lesson. Arrow keys move between steps. */
export function GameTutorial({ title, steps, open, onOpenChange, onFinish, finishLabel = 'Start playing' }: {
  title: string; steps: TutorialStep[]; open: boolean; onOpenChange: (o: boolean) => void; onFinish: () => void; finishLabel?: string;
}) {
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const step = steps[i]!;
  const last = i === steps.length - 1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto" data-testid="dialog-tutorial"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && !last) { e.preventDefault(); setI(i + 1); }
          if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); setI(i - 1); }
        }}>
        <DialogHeader>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">{title} · Step {i + 1} of {steps.length}</p>
          <DialogTitle className="font-display text-2xl text-primary" data-testid="tutorial-title">{step.title}</DialogTitle>
          <DialogDescription className="sr-only">Lesson step {i + 1} of {steps.length}</DialogDescription>
        </DialogHeader>
        {step.visual && <div className="rounded-xl bg-secondary/50 p-3" aria-hidden="true">{step.visual}</div>}
        <div className="space-y-2 text-sm leading-relaxed">{step.body}</div>
        <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
          {steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-6 bg-primary' : 'w-1.5 bg-border'}`} />)}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" className="min-h-11" onClick={() => (i === 0 ? onOpenChange(false) : setI(i - 1))} data-testid="button-tutorial-back">
            {i === 0 ? 'Skip' : <><ArrowLeft />Back</>}
          </Button>
          {last ? (
            <Button className="min-h-11" onClick={onFinish} data-testid="button-tutorial-finish"><Play />{finishLabel}</Button>
          ) : (
            <Button className="min-h-11" onClick={() => setI(i + 1)} data-testid="button-tutorial-next">Next<ArrowRight /></Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "How to play" button and the beginner-tips switch, shown above each game. */
export function LearnBar({ tips, onTips, onLearn, tipsLabel = 'Beginner tips' }: { tips: boolean; onTips: (on: boolean) => void; onLearn: () => void; tipsLabel?: string }) {
  return (
    <div className="game-learn-bar mb-4 flex flex-wrap gap-2">
      <Button variant="outline" className="min-h-11 rounded-full" onClick={onLearn} data-testid="button-how-to-play"><GraduationCap />How to play</Button>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 text-sm">
        <Lightbulb className="h-4 w-4 text-[hsl(var(--turmeric))]" aria-hidden="true" />
        <span className="font-medium">{tipsLabel}</span>
        <Switch checked={tips} onCheckedChange={onTips} data-testid="switch-beginner-tips" />
      </label>
    </div>
  );
}

/** A tip from the coach, shown during play. */
export function CoachTip({ children, tone = 'tip' }: { children: ReactNode; tone?: 'tip' | 'warn' | 'good' }) {
  return (
    <p className={`game-coach flex items-start gap-2 rounded-xl border p-3 text-sm leading-relaxed ${tone === 'warn' ? 'border-destructive/25 bg-destructive/5' : 'border-border bg-secondary/50'}`} role="status" data-testid="coach-tip">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
