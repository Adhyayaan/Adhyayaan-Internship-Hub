import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyPanel, SkeletonBlock } from '@/components/assessment/parts';
import { authHref, useAuth } from '@/lib/app';

/** Shared pieces for the Superadmin workspace pages. */

export const num = (value: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value);
export const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** Loading, signed-out and wrong-role states. Returns null when the page may render. */
export function SuperadminGate({ next }: { next: string }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-8" aria-busy="true" data-testid="status-superadmin-loading"><SkeletonBlock className="h-44 rounded-[1.4rem]" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-28" />)}</div><SkeletonBlock className="h-72" /></div>;
  if (!user) return <div className="mx-auto max-w-xl p-4 sm:p-8"><EmptyPanel title="Sign in to continue" icon={<ShieldCheck className="h-6 w-6" />}><p>This workspace is restricted to trusted platform operators.</p><Button asChild className="mt-3"><Link href={authHref('login', next)} data-testid="link-superadmin-login">Sign in</Link></Button></EmptyPanel></div>;
  if (!user.isSuperadmin) return <div className="mx-auto max-w-xl p-4 sm:p-8"><EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>Your account does not have platform operator access. Superadmin controls are not available to ordinary admins.</p><Button asChild variant="outline" className="mt-3"><Link href={user.isGuide ? '/guide' : user.isAdmin ? '/admin' : '/'} data-testid="link-superadmin-home">Return to your workspace</Link></Button></EmptyPanel></div>;
  return null;
}

export type HeroStat = { label: string; short?: string; value: ReactNode; testid?: string };

/** The navy page header shared by the workspace pages: kicker, title, a one-line summary and up to three headline numbers. */
export function OpsHero({ kicker, icon, title, summary, stats, actions, testid }: {
  kicker: string; icon: ReactNode; title: string; summary: ReactNode; stats?: HeroStat[]; actions?: ReactNode; testid?: string;
}) {
  return (
    <header className="rise relative overflow-hidden rounded-[1.4rem] border border-primary/10 bg-primary text-primary-foreground shadow-sm">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(hsl(var(--turmeric)/.5)_1.2px,transparent_1.3px)] [background-size:20px_20px] [mask-image:linear-gradient(to_left,black,transparent_70%)]" aria-hidden />
      <div className="relative grid gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.15em] text-[hsl(var(--turmeric))]">{icon}{kicker}</p>
          <h1 className="mt-3 font-display text-3xl font-black leading-tight sm:text-[2.55rem]" data-testid={testid}>{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-primary-foreground/80" data-testid={testid ? `${testid}-summary` : undefined}>{summary}</p>
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
        </div>
        {stats && stats.length > 0 && <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {stats.map((m) => <div key={m.label} className="min-w-0 rounded-xl border border-primary-foreground/15 bg-primary-foreground/[.06] px-3 py-2.5 sm:min-w-28" data-testid={m.testid}>
            <dt className="truncate text-[10px] font-bold uppercase tracking-wide text-primary-foreground/70"><span className="sm:hidden" aria-hidden>{m.short ?? m.label}</span><span className="sr-only sm:not-sr-only">{m.label}</span></dt>
            <dd className="font-display text-2xl font-black tabular-nums">{m.value}</dd>
          </div>)}
        </dl>}
      </div>
      <div className="relative flex h-1.5" aria-hidden><span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" /></div>
    </header>
  );
}

/** A light button for the navy hero. */
export function HeroLink({ href, icon, children, testid }: { href: string; icon: ReactNode; children: ReactNode; testid: string }) {
  return <Link href={href} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-primary-foreground/20 bg-primary-foreground/[.08] px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--turmeric))]" data-testid={testid}>{icon}{children}</Link>;
}

export function SectionHead({ index, kicker, title, id, aside }: { index: string; kicker: string; title: string; id: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.14em] text-accent">{index} / {kicker}</p><h2 id={id} className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">{title}</h2></div>
      {aside}
    </div>
  );
}

/** A labelled horizontal meter. The value text always sits beside the bar so colour is never the only cue. */
export function Meter({ label, value, percent, tone = 'navy', size = 'md' }: { label: ReactNode; value: ReactNode; percent: number; tone?: 'navy' | 'teal' | 'coral'; size?: 'sm' | 'md' }) {
  const bar = { navy: 'bg-primary', teal: 'bg-[hsl(var(--ledger))]', coral: 'bg-accent' }[tone];
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 text-xs"><span className="min-w-0 truncate text-muted-foreground">{label}</span><span className="shrink-0 font-semibold tabular-nums text-primary">{value}</span></div>
      <div className={`mt-1.5 overflow-hidden rounded-full bg-secondary ${size === 'sm' ? 'h-1.5' : 'h-2'}`} role="img" aria-label={`${typeof label === 'string' ? label : ''} ${clamped}%`.trim()}>
        <div className={`h-full rounded-full ${bar} transition-[width] duration-700 motion-reduce:transition-none`} style={{ width: `${clamped > 0 ? Math.max(clamped, 2) : 0}%` }} />
      </div>
    </div>
  );
}

/** Two-part bar: active then completed, with a 2px gap between the fills. */
export function SplitBar({ active, completed, label }: { active: number; completed: number; label: string }) {
  const total = active + completed;
  return (
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={label}>
      {active > 0 && <span className="h-full rounded-full bg-primary" style={{ width: `${(active / total) * 100}%` }} />}
      {completed > 0 && <span className="h-full rounded-full bg-[hsl(var(--ledger))]" style={{ width: `${(completed / total) * 100}%` }} />}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; className: string }[] }) {
  return <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">{items.map((item) => <li key={item.label} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${item.className}`} aria-hidden />{item.label}</li>)}</ul>;
}

/** Filter chips with counts; behaves as a radio group. */
export function FilterChips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; count?: number; tone?: 'coral' }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = option.value === value;
        return <button key={option.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(option.value)}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-primary hover:border-primary/40'}`}
          data-testid={`filter-${option.value}`}>
          {option.label}
          {option.count !== undefined && <span className={`rounded-full px-1.5 py-px text-[10px] tabular-nums ${on ? 'bg-primary-foreground/20' : option.tone === 'coral' && option.count > 0 ? 'bg-accent/10 text-accent' : 'bg-secondary text-muted-foreground'}`}>{num(option.count)}</span>}
        </button>;
      })}
    </div>
  );
}

export function Pager({ page, pages, onPage, busy, testid }: { page: number; pages: number; onPage: (page: number) => void; busy?: boolean; testid: string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <span className="text-sm text-muted-foreground" data-testid={`text-${testid}-page`}>Page {page} of {pages}</span>
      <div className="flex gap-2">
        <Button variant="outline" className="min-h-11" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)} data-testid={`button-${testid}-prev`}>Previous</Button>
        <Button variant="outline" className="min-h-11" disabled={page >= pages || busy} onClick={() => onPage(page + 1)} data-testid={`button-${testid}-next`}>Next</Button>
      </div>
    </div>
  );
}
