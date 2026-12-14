import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { CHART } from '@/components/guide/insights';

export { CHART };

/** One surface style for every dashboard block: 1px border, 12px radius, no heavy shadow. */
export function Panel({ title, sub, aside, children, className = '', testId, labelledBy }: {
  title?: ReactNode; sub?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; testId?: string; labelledBy?: string;
}) {
  return (
    <section className={`min-w-0 rounded-lg border border-border bg-white p-4 sm:p-5 ${className}`} data-testid={testId} aria-labelledby={labelledBy}>
      {(title || aside) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title && <h2 id={labelledBy} className="text-base font-semibold leading-tight text-primary">{title}</h2>}
            {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
          </div>
          {aside && <div className="flex shrink-0 flex-wrap items-center gap-2">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export type DeltaTone = 'good' | 'bad' | 'neutral';
const deltaClass: Record<DeltaTone, string> = {
  good: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]',
  bad: 'bg-accent/10 text-[hsl(12_70%_40%)]',
  neutral: 'bg-secondary text-muted-foreground',
};

/** A change badge: arrow + signed text, so direction never depends on colour alone. */
export function Delta({ value, text, goodWhenUp = true, label }: { value: number; text: string; goodWhenUp?: boolean; label?: string }) {
  const tone: DeltaTone = value === 0 ? 'neutral' : (value > 0) === goodWhenUp ? 'good' : 'bad';
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${deltaClass[tone]}`} role={label ? 'img' : undefined} aria-label={label}>
      <Icon aria-hidden className="h-3.5 w-3.5" />{text}
    </span>
  );
}

/** Compact trend line. Only rendered when there is real history to draw. */
export function Sparkline({ values, label, variant = 'line' }: { values: number[]; label: string; variant?: 'line' | 'bars' }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...values, 0) || 1;
  const min = variant === 'bars' ? 0 : Math.min(...values, 0);
  const span = max - min || 1;
  const y = (v: number) => h - 2 - ((v - min) / span) * (h - 4);
  if (variant === 'bars') {
    const step = w / values.length;
    return (
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-8 w-full" role="img" aria-label={label}>
        {values.map((v, i) => {
          const top = v > 0 ? Math.min(y(v), h - 3) : h - 1;
          return <rect key={i} x={i * step + 1} y={top} width={Math.max(1, step - 2)} height={h - top} rx={1} fill={v > 0 ? CHART.navy : 'hsl(var(--border))'} />;
        })}
      </svg>
    );
  }
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (w - 4) + 2},${y(v)}`);
  const [lx, ly] = pts[pts.length - 1].split(',').map(Number);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-8 w-full overflow-visible" role="img" aria-label={label}>
      <polyline points={pts.join(' ')} fill="none" stroke={CHART.navy} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r={2.5} fill={CHART.navy} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Progress meter with an optional plan marker. The value is always also given as text elsewhere. */
export function TargetBar({ value, marker, label }: { value: number; marker?: number; label: string }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <div className="relative py-1" role="img" aria-label={label}>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${clamp(value)}%` }} />
      </div>
      {marker !== undefined && <span aria-hidden className="absolute top-0 h-3.5 w-0.5 rounded-full bg-[hsl(var(--ledger))] ring-2 ring-card" style={{ left: `calc(${clamp(marker)}% - 1px)` }} />}
    </div>
  );
}

export function KpiCard({ label, value, unit, delta, context, visual, testId, valueClass = 'text-primary' }: {
  label: string; value: ReactNode; unit?: ReactNode; delta?: ReactNode; context?: ReactNode; visual?: ReactNode; testId: string; valueClass?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border bg-white p-4" data-testid={testId}>
      <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1.5 flex flex-wrap items-baseline gap-x-1.5 font-display text-[28px] font-bold leading-none tabular-nums sm:text-[32px] ${valueClass}`}>
        {value}{unit && <span className="text-sm font-medium text-muted-foreground">{unit}</span>}
      </p>
      <div className="mt-2 flex min-h-[22px] flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">{delta}{context && <span className="min-w-0">{context}</span>}</div>
      {visual && <div className="mt-auto pt-3">{visual}</div>}
    </div>
  );
}

export function KpiSkeleton() {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[140px] rounded-lg bg-secondary" />)}</div>;
}

/** A small radio group for ranges and filters. */
export function Segmented<T extends string>({ value, onChange, options, label, testId }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; testId: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-border bg-secondary/60 p-0.5" data-testid={testId}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} data-testid={`${testId}-${o.value}`}
            className={`min-h-8 rounded-md px-2.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-primary'}`}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Inline failure for a secondary data block, so one failed request never blanks the page. */
export function BlockError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2.5 text-sm text-muted-foreground" role="status">
      <span>Could not load {what}.</span>
      <Button type="button" size="sm" variant="ghost" className="min-h-9" onClick={onRetry}>Try again</Button>
    </div>
  );
}

export function EmptyBlock({ children, action, icon, compact = false }: { children: ReactNode; action?: ReactNode; icon?: ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-lg bg-secondary/50 px-4 text-center text-sm text-muted-foreground ${compact ? 'flex-1 gap-2 py-5' : 'gap-3 py-8'}`}>
      {icon && <span className="grid h-9 w-9 place-items-center rounded-full bg-white text-muted-foreground ring-1 ring-border" aria-hidden>{icon}</span>}
      <p className="max-w-xs">{children}</p>
      {action}
    </div>
  );
}

export function LegendKey({ items }: { items: { label: string; swatch: ReactNode }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {items.map((i) => <li key={i.label} className="inline-flex items-center gap-1.5">{i.swatch}{i.label}</li>)}
    </ul>
  );
}

export const lineSwatch = (color: string, dashed = false) => <svg aria-hidden width="16" height="8"><line x1="1" y1="4" x2="15" y2="4" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '3 2' : undefined} strokeLinecap="round" /></svg>;
export const boxSwatch = (className: string) => <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${className}`} />;
