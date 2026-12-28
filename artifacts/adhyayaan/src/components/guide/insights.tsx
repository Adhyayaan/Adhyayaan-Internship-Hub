import type { ReactNode } from 'react';
import {
  CheckCircle2, CircleAlert, Clock3, FolderGit2, MessagesSquare, NotebookPen, Sparkles, Target, TrendingDown, TrendingUp,
} from 'lucide-react';
import { formatHours } from '@/lib/app';
import { DAY, dayKey, initials, shortDay, startOfToday, type FlagKind, type Pace } from './summary';

export * from './summary';

/** Shared pieces for the guide dashboard and Students overview. The pure rules live in summary.ts. */

export const FLAG_ICON: Record<FlagKind, typeof CircleAlert> = { behind: TrendingDown, quiet: NotebookPen, unread: MessagesSquare, overdue: FolderGit2, failed: Sparkles };

/* ------------------------------------------------------------------ */
/* Chart colours                                                       */
/* ------------------------------------------------------------------ */

/**
 * Brand hues, brightened for chart marks so each clears the lightness, chroma, colour-blind and
 * contrast checks on the card surface (validated with the dataviz palette script). Text stays in
 * the normal text tokens; every coloured mark also carries a label or icon.
 */
export const CHART = { navy: '#3a4aa8', teal: '#009486', coral: '#e5532e', grid: 'hsl(var(--border))', ink: 'hsl(var(--muted-foreground))' };

export const PACE: Record<Pace, { label: string; color: string; chip: string; icon: typeof TrendingUp }> = {
  behind: { label: 'Behind plan', color: CHART.coral, chip: 'bg-accent/10 text-accent', icon: TrendingDown },
  on_track: { label: 'On track', color: CHART.teal, chip: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', icon: Target },
  complete: { label: 'Complete', color: CHART.teal, chip: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', icon: CheckCircle2 },
  ahead: { label: 'Ahead of plan', color: CHART.navy, chip: 'bg-primary/10 text-primary', icon: TrendingUp },
  none: { label: 'No pathway', color: CHART.ink, chip: 'bg-secondary text-muted-foreground', icon: Clock3 },
};

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

export function PaceChip({ pace }: { pace: Pace }) {
  const { label, chip, icon: Icon } = PACE[pace];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${chip}`}><Icon className="h-3 w-3" aria-hidden />{label}</span>;
}

/** Completion bar with a marker where the plan expects the learner to be today. */
export function PlanBar({ completion, expected, size = 'md', behind: behindOverride }: { completion: number | null; expected: number | null; size?: 'sm' | 'md'; /** Use the plan's own verdict instead of comparing the two numbers. */ behind?: boolean }) {
  const behind = behindOverride ?? (completion !== null && expected !== null && completion < expected);
  return (
    <div className={`relative w-full rounded-full bg-secondary ${size === 'sm' ? 'h-1.5' : 'h-2.5'}`} role="img"
      aria-label={completion === null ? 'No pathway progress' : `${Math.round(completion)}% complete, ${Math.round(expected ?? 0)}% expected by now`}>
      <div className="h-full rounded-full" style={{ width: `${completion ?? 0}%`, background: behind ? CHART.coral : CHART.teal }} />
      {expected !== null && <span className="absolute top-1/2 h-[calc(100%+6px)] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card" style={{ left: `${expected}%` }} aria-hidden />}
    </div>
  );
}

export function Kpi({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: ReactNode; detail: ReactNode; tone: 'navy' | 'teal' | 'coral' | 'turmeric' }) {
  const toneClass = { navy: 'bg-primary/10 text-primary', teal: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', coral: 'bg-accent/10 text-accent', turmeric: 'bg-[hsl(var(--turmeric)/.25)] text-primary' }[tone];
  const bar = { navy: 'bg-primary', teal: 'bg-[hsl(var(--ledger))]', coral: 'bg-accent', turmeric: 'bg-[hsl(var(--turmeric))]' }[tone];
  return (
    <div className="relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4">
      <span className={`absolute inset-x-0 top-0 h-1 ${bar}`} aria-hidden />
      <div className="flex items-center gap-2">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${toneClass}`} aria-hidden>{icon}</span>
        <p className="min-w-0 text-xs font-semibold leading-tight text-muted-foreground">{label}</p>
      </div>
      <p className="mt-3 font-display text-[1.75rem] font-black leading-none tabular-nums text-primary">{value}</p>
      <div className="mt-1.5 text-xs text-muted-foreground">{detail}</div>
    </div>
  );
}

export function Panel({ title, kicker, icon, action, children, className = '' }: { title: string; kicker?: string; icon: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary" aria-hidden>{icon}</span>
          <div className="min-w-0">
            {kicker && <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">{kicker}</p>}
            <h3 className="font-display text-base font-bold text-primary sm:text-lg">{title}</h3>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ChartTip({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">{children}</div>;
}

export function Avatar({ name, selected = false, size = 'md' }: { name: string; selected?: boolean; size?: 'md' | 'lg' }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-display font-black ${size === 'lg' ? 'h-20 w-20 border-4 border-card text-2xl shadow-lg sm:h-24 sm:w-24 sm:text-3xl' : 'h-10 w-10 text-sm'} ${selected ? 'bg-[hsl(var(--turmeric))] text-primary' : size === 'lg' ? 'bg-[hsl(var(--turmeric))] text-primary' : 'bg-primary text-primary-foreground'}`} aria-hidden>
      {initials(name)}
    </span>
  );
}

export const HEAT_WEEKS = 12;
/** Twelve weeks of logbook days, Monday rows first, oldest week on the left. */
export function ActivityHeatmap({ logs }: { logs: { date: string; hours: number }[] }) {
  const today = startOfToday();
  const byDay = new Map<string, number>();
  for (const log of logs) byDay.set(log.date.slice(0, 10), (byDay.get(log.date.slice(0, 10)) ?? 0) + log.hours);
  const lastMonday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
  const firstMonday = new Date(lastMonday.getTime() - (HEAT_WEEKS - 1) * 7 * DAY);
  const shade = (h: number) => (h <= 0 ? 'bg-secondary' : h < 1.5 ? 'bg-[hsl(var(--ledger))]/30' : h < 3 ? 'bg-[hsl(var(--ledger))]/60' : 'bg-[hsl(var(--ledger))]');
  return (
    <div>
      <div className="flex gap-1" role="img" aria-label={`Logbook activity over the last ${HEAT_WEEKS} weeks: ${byDay.size} days with entries.`}>
        <div className="mr-1 grid grid-rows-7 gap-1 text-[9px] font-semibold leading-none text-muted-foreground" aria-hidden>
          {['M', '', 'W', '', 'F', '', ''].map((d, i) => <span key={i} className="flex h-3.5 items-center sm:h-4">{d}</span>)}
        </div>
        {Array.from({ length: HEAT_WEEKS }, (_, w) => (
          <div key={w} className="grid flex-1 grid-rows-7 gap-1">
            {Array.from({ length: 7 }, (_, d) => {
              const date = new Date(firstMonday.getTime() + (w * 7 + d) * DAY);
              const future = date > today;
              const hours = byDay.get(dayKey(date)) ?? 0;
              return <span key={d} className={`h-3.5 rounded-[4px] sm:h-4 ${future ? 'bg-transparent' : shade(hours)}`} title={future ? undefined : `${shortDay(date)}: ${hours ? `${formatHours(hours)} h` : 'no entry'}`} />;
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>{shortDay(firstMonday)}</span>
        <span className="inline-flex items-center gap-1" aria-hidden>Less {['bg-secondary', 'bg-[hsl(var(--ledger))]/30', 'bg-[hsl(var(--ledger))]/60', 'bg-[hsl(var(--ledger))]'].map((c) => <i key={c} className={`h-2.5 w-2.5 rounded-[3px] ${c}`} />)} More</span>
        <span>Today</span>
      </div>
    </div>
  );
}
