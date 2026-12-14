import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import {
  ArrowRight, Bookmark, BookmarkCheck, BookOpenCheck, CalendarClock, Check, ClipboardList, ExternalLink, FileCheck2, GraduationCap,
  IndianRupee, LayoutDashboard, MapPin, Search, ShieldCheck, UserRound, Users, X, type LucideIcon,
} from 'lucide-react';
import {
  getListJobhuntApplicationsQueryKey, getListJobhuntSavedJobsQueryKey, useListJobhuntApplications, useListJobhuntSavedJobs,
} from '@workspace/api-client-react';
import type { CareerJob } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CHART } from '@/components/guide/insights';

/* ------------------------------------------------------------------ */
/* Labels and dates                                                     */
/* ------------------------------------------------------------------ */

export const labelFor = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const dateFor = (date?: string | null) => date ? new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not stated';
export const shortDate = (date: string) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const textOr = (value?: string | null) => value || 'Not stated';

export const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export function daysUntil(date: string, today = todayInIndia()) {
  return Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export const lifecycleLabel = (value: CareerJob['lifecycle']) => ({
  upcoming: 'Opening soon', open: 'Applications open', closed: 'Applications closed', exam_announced: 'Exam or selection update',
  completed: 'Result or process completed', cancelled: 'Cancelled', archived: 'Archived', unknown: 'Dates not confirmed',
}[value] ?? 'Dates not confirmed');

export const eligibilityLabel = (status: CareerJob['eligibility']['status']) => ({
  eligible: 'You can apply', potentially_eligible: 'Likely eligible', additional_information_required: 'Add details to confirm',
  manual_verification_required: 'Check the notice', future_eligibility: 'After your course', not_eligible: 'Not eligible',
}[status] ?? labelFor(status));

export const STATUS_LABELS: Record<string, string> = {
  interested: 'Interested', planning: 'Planning', started: 'Started form', applied: 'Applied', admit_card_available: 'Admit card available',
  exam_completed: 'Exam completed', result_awaited: 'Result awaited', shortlisted: 'Shortlisted', selected: 'Selected',
  not_selected: 'Not selected', withdrawn: 'Withdrawn',
};

/** Tracker stages grouped into the four phases of an application. */
export const PHASES = [
  { id: 'considering', label: 'Considering', statuses: ['interested', 'planning'] },
  { id: 'applying', label: 'Applying', statuses: ['started', 'applied'] },
  { id: 'exam', label: 'Exam', statuses: ['admit_card_available', 'exam_completed', 'result_awaited'] },
  { id: 'outcome', label: 'Outcome', statuses: ['shortlisted', 'selected', 'not_selected', 'withdrawn'] },
] as const;

/* ------------------------------------------------------------------ */
/* Frame and navigation                                                 */
/* ------------------------------------------------------------------ */

const NAV: { href: string; label: string; icon: LucideIcon; match: (loc: string) => boolean; count?: 'saved' | 'tracked' }[] = [
  { href: '/jobhunt', label: 'Overview', icon: LayoutDashboard, match: (loc) => loc === '/jobhunt' },
  { href: '/jobhunt/jobs', label: 'Discover', icon: Search, match: (loc) => loc.startsWith('/jobhunt/jobs') || loc === '/jobhunt/recommended' },
  { href: '/jobhunt/saved', label: 'Saved', icon: Bookmark, match: (loc) => loc === '/jobhunt/saved', count: 'saved' },
  { href: '/jobhunt/syllabus', label: 'Syllabus', icon: BookOpenCheck, match: (loc) => loc.startsWith('/jobhunt/syllabus') || loc.startsWith('/jobhunt/exams') },
  { href: '/jobhunt/applications', label: 'Tracker', icon: ClipboardList, match: (loc) => loc === '/jobhunt/applications', count: 'tracked' },
  { href: '/jobhunt/profile', label: 'Profile', icon: UserRound, match: (loc) => loc.startsWith('/jobhunt/profile') || loc === '/jobhunt/onboarding' },
];

/** JobHunt's own section navigation, so every page is one tap from the others. */
export function JobHuntNav() {
  const [loc] = useLocation();
  const saved = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey(), staleTime: 30_000 } });
  const tracked = useListJobhuntApplications({ query: { queryKey: getListJobhuntApplicationsQueryKey(), staleTime: 30_000 } });
  const counts = { saved: saved.data?.savedJobs.length, tracked: tracked.data?.applications.length };
  return <nav aria-label="JobHunt sections" className="jh-nav sticky top-0 z-20 -mx-4 mb-6 bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:mx-0 sm:px-0" data-testid="nav-jobhunt">
    <ul className="grid grid-cols-6 border-b border-border sm:flex sm:gap-1">
      {NAV.map((item) => {
        const active = item.match(loc);
        const count = item.count ? counts[item.count] : undefined;
        const Icon = item.icon;
        return <li key={item.href} className="min-w-0 sm:shrink-0">
          <Link href={item.href} aria-current={active ? 'page' : undefined} data-testid={`nav-jobhunt-${item.label.toLowerCase()}`}
            className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-t-md px-0.5 text-[10px] font-semibold min-[360px]:text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-12 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm ${active ? 'text-primary after:absolute after:inset-x-1.5 after:bottom-0 after:h-[3px] after:rounded-full after:bg-accent sm:after:inset-x-3' : 'text-muted-foreground hover:bg-secondary/70 hover:text-primary'}`}>
            <span className="relative">
              <Icon className="h-[18px] w-[18px] shrink-0 sm:h-4 sm:w-4" aria-hidden />
              {!!count && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 tabular-nums text-white sm:hidden">{count}</span>}
            </span>
            <span className="max-w-full truncate">{item.label}</span>
            {!!count && <span className={`hidden rounded-full px-1.5 text-[11px] font-bold tabular-nums sm:inline ${active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary'}`}>{count}</span>}
          </Link>
        </li>;
      })}
    </ul>
  </nav>;
}

export function PageFrame({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  return <div className="mx-auto min-w-0 max-w-6xl pb-10">{nav && <JobHuntNav />}{children}</div>;
}

/** A compact page title: JobHunt pages put the work first, not a hero. The kicker is the section's place in JobHunt. */
export function SectionTitle({ kicker, title, sub, aside }: { kicker: string; title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return <header className="mb-6 flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
    <div className="min-w-0 max-w-2xl">
      <p className="text-xs font-semibold text-accent">{kicker}</p>
      <h1 className="mt-1 font-display text-[1.75rem] font-bold leading-tight text-primary sm:text-3xl">{title}</h1>
      {sub && <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{sub}</p>}
    </div>
    {aside && <div className="flex shrink-0 flex-wrap gap-2">{aside}</div>}
  </header>;
}

/** A labelled section inside a JobHunt page. */
export function SectionHeading({ title, sub, aside, id }: { title: ReactNode; sub?: ReactNode; aside?: ReactNode; id?: string }) {
  return <div className="mb-3 flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2">
    <div className="min-w-0"><h2 id={id} className="font-display text-xl font-bold text-primary">{title}</h2>{sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}</div>
    {aside}
  </div>;
}

export function LoadingRows({ count = 3 }: { count?: number }) {
  return <div className="space-y-3" aria-label="Loading">{Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-32 rounded-2xl bg-secondary" />)}</div>;
}

export function EmptyNotice({ title, body, href, action }: { title: string; body: string; href?: string; action?: string }) {
  return <div className="jobhunt-panel relative overflow-hidden p-7 sm:p-10" data-testid="status-catalogue-empty">
    <div className="absolute right-5 top-5 hidden text-accent/60 sm:block"><FileCheck2 className="h-12 w-12" /></div>
    <h2 className="max-w-xl font-display text-2xl font-bold text-primary">{title}</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{body}</p>
    {href && action && <Button asChild className="mt-5 min-h-11"><Link href={href} data-testid="link-empty-next">{action}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
  </div>;
}

/* ------------------------------------------------------------------ */
/* Chips                                                                */
/* ------------------------------------------------------------------ */

/** Days left to apply. Urgency is said in words and an icon, never by colour alone. */
export function DeadlineChip({ date, lifecycle }: { date?: string | null; lifecycle?: CareerJob['lifecycle'] }) {
  if (!date) return <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" aria-hidden />{lifecycle === 'upcoming' ? 'Opening date not stated' : 'Last date not stated'}</span>;
  const left = daysUntil(date);
  const urgent = left >= 0 && left <= 7;
  const text = left < 0 ? `Closed ${shortDate(date)}` : left === 0 ? 'Closes today' : left === 1 ? 'Closes tomorrow' : `${left} days left · ${shortDate(date)}`;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${urgent ? 'bg-accent/10 text-[hsl(12_70%_38%)]' : left < 0 ? 'bg-secondary text-muted-foreground' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`} data-testid="status-deadline">
    <CalendarClock className="h-3.5 w-3.5" aria-hidden />{text}
  </span>;
}

const MATCH_TONE: Record<CareerJob['match']['label'], { ring: string; chip: string }> = {
  'Excellent match': { ring: 'hsl(var(--ledger))', chip: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' },
  'Good match': { ring: 'hsl(var(--ledger))', chip: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' },
  'Fair match': { ring: 'hsl(var(--turmeric))', chip: 'bg-[hsl(var(--turmeric))]/15 text-foreground' },
  'Low match': { ring: 'hsl(var(--muted-foreground))', chip: 'bg-secondary text-muted-foreground' },
  'Not eligible': { ring: 'hsl(var(--destructive))', chip: 'bg-destructive/10 text-destructive' },
};

/** The profile match score as a ring with its label. */
export function MatchBadge({ match, size = 'md', showCaption = true }: { match: CareerJob['match']; size?: 'sm' | 'md' | 'lg'; showCaption?: boolean }) {
  const tone = MATCH_TONE[match.label];
  const r = size === 'lg' ? 26 : size === 'md' ? 20 : 15, w = size === 'sm' ? 4 : size === 'lg' ? 6 : 5, box = (r + w) * 2, c = 2 * Math.PI * r;
  return <div className="flex items-center gap-2.5" data-testid="status-job-match">
    <div className="relative shrink-0" style={{ width: box, height: box }} role="img" aria-label={`${match.checked ? 'Profile match' : 'Estimated profile match'} ${match.score} out of 100: ${match.label}`}>
      <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} aria-hidden className="-rotate-90">
        <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="hsl(var(--secondary))" strokeWidth={w} />
        <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke={tone.ring} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${(match.score / 100) * c} ${c}`} strokeOpacity={match.checked ? 1 : 0.55} />
      </svg>
      <span className={`absolute inset-0 grid place-items-center font-display font-bold tabular-nums text-foreground ${size === 'lg' ? 'text-lg' : size === 'md' ? 'text-sm' : 'text-[11px]'}`} aria-hidden>{match.score}</span>
    </div>
    {showCaption && <div className="min-w-0"><p className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${tone.chip}`}>{match.label}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{match.checked ? 'Profile match' : 'Estimated · not read yet'}</p></div>}
  </div>;
}

export function VerificationChip({ job }: { job: CareerJob }) {
  return job.verificationState === 'verified'
    ? <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--ledger-soft))] px-2.5 py-1 text-xs font-bold text-[hsl(var(--ledger))]"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Reviewed</span>
    : <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground">{job.noticeReading ? 'Read by AI' : 'Indexed'}</span>;
}

/* ------------------------------------------------------------------ */
/* Notice card                                                          */
/* ------------------------------------------------------------------ */

/** Up to two letters standing for the recruiting authority, taken from its own name. */
export function authorityInitials(authority: string) {
  const words = authority.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]{2,}$/.test(w));
  const skip = new Set(['and', 'the', 'for', 'of']);
  const letters = words.filter((w) => !skip.has(w.toLowerCase())).map((w) => w[0]!.toUpperCase());
  return (letters.slice(0, 2).join('') || authority.slice(0, 2)).toUpperCase();
}

const ELIGIBILITY_TONE: Record<string, string> = {
  eligible: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]',
  not_eligible: 'bg-destructive/10 text-destructive',
};

/** The student's eligibility for a notice, in words and an icon. */
export function EligibilityChip({ status }: { status: CareerJob['eligibility']['status'] }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${ELIGIBILITY_TONE[status] ?? 'bg-secondary text-foreground'}`}>
    {status === 'not_eligible' ? <X className="h-3.5 w-3.5" aria-hidden /> : status === 'eligible' ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
    {eligibilityLabel(status)}
  </span>;
}

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <li className="inline-flex min-w-0 items-center gap-1.5"><Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden /><span className="min-w-0 truncate">{children}</span></li>;
}

/**
 * One notice in a list, laid out like a job-board row: who is hiring, the post, the facts a student
 * scans for, then the actions. The title leads to the full notice; the actions sit above that link.
 */
export function JobCard({ job, onSave, saving = false, footer }: { job: CareerJob; onSave?: () => void; saving?: boolean; footer?: ReactNode }) {
  const date = job.lifecycle === 'upcoming' ? job.openDate : job.closeDate;
  const place = job.locations.length ? job.locations.slice(0, 2).join(', ') + (job.locations.length > 2 ? ` +${job.locations.length - 2}` : '') : job.state || 'All India';
  const qualification = job.requiredQualificationLevels.length ? job.requiredQualificationLevels.map(labelFor).join(' or ') : '';
  return <article className="jobhunt-panel jh-card group relative min-w-0 p-4 sm:px-5" data-testid={`card-job-${job.id}`}>
    <div className="flex min-w-0 items-start gap-3 sm:gap-4">
      <span className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/[0.07] font-display text-sm font-bold text-primary min-[400px]:grid" aria-hidden>{authorityInitials(job.authority)}</span>
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 break-words font-display text-[1.05rem] font-bold leading-snug text-primary sm:text-lg" title={job.title}>
          <Link href={`/jobhunt/jobs/${job.id}`} className="after:absolute after:inset-0 after:rounded-[1.15rem] hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring" data-testid={`link-job-details-${job.id}`}>{job.title}</Link>
        </h3>
        <p className="mt-0.5 truncate text-sm font-medium text-foreground/80">{job.authority}</p>
      </div>
      <div className="flex shrink-0 flex-col items-center">
        <MatchBadge match={job.match} size="sm" showCaption={false} />
        <p className="mt-1 max-w-[4.5rem] text-center text-[11px] font-semibold leading-tight text-muted-foreground" aria-hidden>{job.match.label}</p>
      </div>
    </div>

    <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 min-[400px]:pl-14 sm:pl-[3.75rem]">
      <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-foreground/80" aria-label="Key facts">
        <Fact icon={MapPin}>{place}</Fact>
        {job.vacancies ? <Fact icon={Users}>{job.vacancies.toLocaleString('en-IN')} {job.vacancies === 1 ? 'vacancy' : 'vacancies'}</Fact> : null}
        {qualification ? <Fact icon={GraduationCap}>{qualification}</Fact> : null}
        {job.payRange ? <Fact icon={IndianRupee}>{job.payRange.replace(/^₹\s*/, '')}</Fact> : null}
      </ul>
      <div className="flex flex-wrap items-center gap-1.5">
        {date || job.lifecycle === 'open' || job.lifecycle === 'upcoming' ? <DeadlineChip date={date} lifecycle={job.lifecycle} /> : null}
        <span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground" data-testid={`status-job-lifecycle-${job.id}`}>{lifecycleLabel(job.lifecycle)}</span>
        <EligibilityChip status={job.eligibility.status} />
      </div>
    </div>

    <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/70 pt-2.5 min-[400px]:ml-14 sm:ml-[3.75rem]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">{job.verificationState === 'verified' ? <><ShieldCheck className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" aria-hidden />Reviewed by our team</> : job.noticeReading ? 'Details read by AI' : 'Details not checked yet'}</span>
        <a href={job.officialNoticeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline" data-testid={`link-job-official-notice-${job.id}`}>Official notice<ExternalLink className="h-3.5 w-3.5" aria-hidden /><span className="sr-only"> (opens in a new tab)</span></a>
      </div>
      <div className="flex items-center gap-2">
        {footer}
        {onSave && <Button type="button" variant={job.saved ? 'secondary' : 'outline'} size="sm" className="min-h-10 px-3.5" onClick={onSave} disabled={saving} aria-pressed={job.saved} aria-label={job.saved ? `Remove ${job.title} from saved` : `Save ${job.title}`} data-testid={`button-save-job-${job.id}`}>
          {job.saved ? <BookmarkCheck className="mr-1.5 h-4 w-4" /> : <Bookmark className="mr-1.5 h-4 w-4" />}{saving ? 'Saving…' : job.saved ? 'Saved' : 'Save'}
        </Button>}
      </div>
    </div>
  </article>;
}

/* ------------------------------------------------------------------ */
/* Charts: one series each, in one hue, with a hover and focus tooltip  */
/* ------------------------------------------------------------------ */

export type BarDatum = { key: string; label: string; value: number; detail: string };

/** Vertical bars over time or ordered buckets. Each column is a focusable target taller than its bar. */
export function ColumnChart({ data, label, height = 160 }: { data: BarDatum[]; label: string; height?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const ticks = [max, Math.round(max / 2)].filter((v, i, all) => v > 0 && all.indexOf(v) === i);
  return <figure className="min-w-0" aria-label={label}>
    <div className="relative flex gap-2" style={{ height }}>
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {ticks.map((tick) => <div key={tick} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${(1 - tick / max) * 100}%` }}>
          <span className="absolute -top-2 left-0 bg-white pr-1 text-[10px] tabular-nums text-muted-foreground">{tick}</span>
        </div>)}
        <div className="absolute inset-x-0 bottom-0 border-t border-border" />
      </div>
      <div className="ml-6 flex flex-1 items-end gap-1.5">
        {data.map((d) => <div key={d.key} tabIndex={0} role="img" aria-label={`${d.label}: ${d.detail}`}
          onMouseEnter={() => setActive(d.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(d.key)} onBlur={() => setActive(null)}
          className="relative flex h-full flex-1 cursor-default items-end rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <div className="w-full rounded-t-[4px] transition-[height] duration-500 motion-reduce:transition-none" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 3 : 0, background: active === d.key ? CHART.navy : `${CHART.navy}cc` }} />
          {active === d.key && <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max max-w-[11rem] -translate-x-1/2 rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground shadow">{d.label}<br /><strong className="tabular-nums">{d.detail}</strong></div>}
        </div>)}
      </div>
    </div>
    <div className="ml-6 mt-1.5 flex gap-1.5" aria-hidden>{data.map((d, i) => <span key={d.key} className="flex-1 truncate text-center text-[10px] text-muted-foreground">{i % 2 === 0 || data.length <= 6 ? d.label : ''}</span>)}</div>
  </figure>;
}

/** Horizontal bars for a ranked or ordered list, labelled directly with their values. */
export function BarList({ rows, label, total }: { rows: BarDatum[]; label: string; total?: number }) {
  const max = total ?? Math.max(1, ...rows.map((row) => row.value));
  return <ul className="space-y-2.5" aria-label={label}>
    {rows.map((row) => <li key={row.key} className="group" title={`${row.label}: ${row.detail}`}>
      <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate text-foreground">{row.label}</span><span className="shrink-0 font-semibold tabular-nums text-primary">{row.value.toLocaleString('en-IN')}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <div className="h-full rounded-full transition-[width] duration-500 group-hover:opacity-100 motion-reduce:transition-none" style={{ width: `${max ? (row.value / max) * 100 : 0}%`, background: CHART.navy, opacity: 0.85 }} />
      </div>
    </li>)}
  </ul>;
}
