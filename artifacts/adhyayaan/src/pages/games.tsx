import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/app/bits';
import { GameProgressPanel } from '@/components/games/GameProgressPanel';
import { Piece } from '@/components/games/chess/pieces';
import { useTitle } from '@/lib/app';

const SUDOKU_PREVIEW = [5, 3, 0, 0, 7, 0, 6, 0, 0, 1, 9, 5, 0, 9, 8, 0, 0, 0];

export default function GamesPage() {
  useTitle('Games');
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader kicker="Games" title="Take a thinking break" sub="Short games that train planning and focus. Nothing here counts toward your course progress." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link href="/games/chess" data-testid="link-game-chess"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="grid h-28 grid-cols-4 overflow-hidden rounded-xl" aria-hidden="true">
            {(['r', 'n', 'b', 'q'] as const).map((p, i) => (
              <span key={p} className={`flex items-center justify-center ${i % 2 ? 'bg-[#B4875F]' : 'bg-[#EEDCBF]'}`}><Piece type={p} color={i % 2 ? 'w' : 'b'} className="h-14 w-14" /></span>
            ))}
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Chess</h2>
            <p className="mt-1 text-sm text-muted-foreground">Play the computer at three levels, or pass and play with a friend. Optional clocks.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Play chess <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
        <Link href="/games/sudoku" data-testid="link-game-sudoku"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="grid h-28 grid-cols-6 grid-rows-3 overflow-hidden rounded-xl border-2 border-primary/70 bg-card font-display text-xl font-semibold text-primary" aria-hidden="true">
            {SUDOKU_PREVIEW.map((d, i) => (
              <span key={i} className={`flex items-center justify-center border-primary/15 ${i % 6 !== 5 ? 'border-r' : ''} ${i < 12 ? 'border-b' : ''} ${i % 6 === 2 ? 'border-r-2 border-r-primary/60' : ''} ${d ? '' : 'bg-secondary/50'}`}>{d || ''}</span>
            ))}
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Sudoku</h2>
            <p className="mt-1 text-sm text-muted-foreground">Fresh puzzles at four levels, with notes, hints that explain themselves, and a timer.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Play Sudoku <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
        <Link href="/games/n-back" data-testid="link-game-nback"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="flex h-28 items-center justify-center gap-5 rounded-xl bg-secondary/50" aria-hidden="true">
            <div className="grid h-20 w-20 grid-cols-3 gap-1">
              {Array.from({ length: 9 }, (_, i) => <span key={i} className={`rounded-[3px] ${i === 5 ? 'bg-[hsl(var(--ledger))]' : 'bg-card border border-border'}`} />)}
            </div>
            <span className="font-display text-4xl font-semibold text-primary">K</span>
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Dual N-Back</h2>
            <p className="mt-1 text-sm text-muted-foreground">Working-memory training: spot when a square or a spoken letter repeats from N steps back.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Start training <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
        <Link href="/games/stroop" data-testid="link-game-stroop"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="grid h-28 place-items-center rounded-xl border border-slate-200 bg-white" aria-hidden="true">
            <span className="text-4xl font-black tracking-tight text-[#1745ad]">RED</span>
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Stroop Color-Word</h2>
            <p className="mt-1 text-sm text-muted-foreground">Pick the ink color under pressure. On Hard, the rule switches between color and word meaning.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Play Stroop <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
        <Link href="/games/memory-matrix" data-testid="link-game-memory-matrix"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="grid h-28 place-items-center rounded-xl bg-secondary/50" aria-hidden="true">
            <div className="grid h-20 w-20 grid-cols-3 gap-1">
              {Array.from({ length: 9 }, (_, index) => (
                <span key={index} className={`rounded-md border ${index === 0 || index === 4 || index === 7 ? 'border-slate-700 bg-slate-700' : 'border-border bg-card'}`} />
              ))}
            </div>
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Memory Matrix</h2>
            <p className="mt-1 text-sm text-muted-foreground">Recall a pattern or a sequence of flashes as the grid grows.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Play Memory Matrix <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
        <Link href="/games/math-sprint" data-testid="link-game-math-sprint"
          className="ink-card group flex flex-col gap-4 p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <div className="grid h-28 place-items-center rounded-xl border border-border bg-secondary/40" aria-hidden="true">
            <span className="font-display text-4xl font-semibold tabular-nums text-primary">12 × 7 = ?</span>
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-primary">Mental Math Sprint</h2>
            <p className="mt-1 text-sm text-muted-foreground">Race the timer or solve 20 equations to beat your best time.</p>
          </div>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-accent">Play Mental Math <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
      </div>
      <GameProgressPanel />
    </div>
  );
}
