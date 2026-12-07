import { useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { Coach, CoachMark, CoachToggle, type CoachMove } from '@/components/app/coach';
import type { Dashboard as DashboardData } from '@workspace/api-client-react';
import { AlertTriangle, ArrowLeft, ArrowRight, RotateCw, CalendarClock, CheckCircle2, ClipboardList, Clock, TrendingUp, Sparkles } from 'lucide-react';
import { useGetDashboard } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorPanel } from '@/components/app/bits';
import { CourseCard } from '@/components/app/course-card';
import { formatHours, formatIndiaDate, ordinal, progressOf, statusLabel, useTitle } from '@/lib/app';

export default function Dashboard() {
  useTitle('Today');
  const q = useGetDashboard();
  const d = q.data;
  // One selected pathway drives both "Your progress" and "Your next step".
  const [focus, setFocus] = useState<string>('');
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Suprabhat' : hour < 17 ? 'Good afternoon' : 'Shubho sandhya';
  const todayLabel = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <div>
      <section className="rise relative mb-6 overflow-hidden rounded-[1.5rem] bg-primary text-primary-foreground md:grid md:h-[260px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]" data-testid="section-today-header">
        <div className="relative h-32 overflow-hidden sm:h-40 md:order-2 md:h-full">
          <img src={`${import.meta.env.BASE_URL}hero.png`} alt="" className="h-full w-full object-cover object-[50%_60%]" />
          <div aria-hidden className="absolute inset-y-0 left-0 hidden w-16 bg-gradient-to-r from-primary to-transparent md:block" />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-primary to-transparent md:hidden" />
        </div>
        <div className="relative flex min-w-0 flex-col justify-center p-5 sm:p-6 md:order-1 md:p-8">
          <div aria-hidden className="alpona-dots absolute inset-0 opacity-20" />
          <div className="relative min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-primary-foreground/65" data-testid="text-today-date">{todayLabel}</p>
            <h1 className="mt-1.5 font-display text-3xl font-semibold leading-tight md:text-[2.6rem]">
              {d?.user ? <>{greet}, <span className="italic text-[hsl(40_88%_62%)]">{d.user.name.split(' ')[0]}</span>.</> : <>{greet}.</>}
            </h1>
            <p className="mt-2 hidden max-w-md text-sm text-primary-foreground/75 sm:block">Continue your lessons or log your work hours. Ask Adhya for help in English, Bangla or Hindi.</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button asChild className="h-auto min-h-11 whitespace-normal bg-accent px-3 hover:bg-accent/90" data-testid="button-hero-log"><Link href="/logbook">Log today's hours</Link></Button>
              <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal border-primary-foreground/30 bg-transparent px-3 text-primary-foreground hover:bg-primary-foreground/10" data-testid="button-hero-ai"><Link href="/my-learning"><Sparkles aria-hidden className="mr-2 hidden h-4 w-4 shrink-0 min-[360px]:block" />Continue learning</Link></Button>
            </div>
          </div>
        </div>
      </section>

      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-2xl bg-secondary" />)}</div>
      ) : q.error || !d ? (
        <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <ProgressOverview d={d} focus={focus} onFocus={setFocus} />

          {d.user && !d.user.assessmentCompletedAt && (
            <section aria-labelledby="today-assessment" className="ink-card mt-6 flex flex-wrap items-center gap-4 p-4 sm:p-6">
              <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><ClipboardList className="h-5 w-5" /></span>
              <div className="min-w-0 grow basis-52">
                <h2 id="today-assessment" className="text-xl font-semibold text-primary">Take your learning assessment</h2>
                <p className="mt-1 text-sm text-muted-foreground">Find study habits to practise and career paths to explore. You can pause and come back later.</p>
              </div>
              <Button asChild className="max-w-full"><Link href="/assessment">Start or resume<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link></Button>
            </section>
          )}

          {d.user && <NextStep d={d} focus={focus} onFocus={setFocus} />}

          <section className="mt-10" aria-labelledby="activity-heading">
            <h2 id="activity-heading" className="mb-4 font-display text-2xl font-semibold text-primary">Recent activity</h2>
            <div className="ink-card p-5">
              {d.activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing yet. Your module ticks, logs and submissions will appear here.</p>
              ) : (
                <ol className="grid gap-x-10 gap-y-4 md:grid-cols-2">
                  {d.activity.map((a) => (
                    <li key={a.id} className="flex min-w-0 gap-3" data-testid={`activity-${a.id}`}>
                      <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />
                      <div className="min-w-0">
                        <p className="break-words text-sm">{a.text}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{formatIndiaDate(a.date)} · {activityLabel[a.type] ?? a.type}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>

          {d.recommendations.length > 0 && (
            <section className="mt-12">
              <div className="mb-4 flex items-end justify-between">
                <h2 className="font-display text-2xl font-semibold text-primary">Worth a look</h2>
                <Link href="/explore" className="text-sm text-accent hover:underline" data-testid="link-explore-more">All internships</Link>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {d.recommendations.map((c, i) => <CourseCard key={c.id} course={c} i={i} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

type NextMove = CoachMove & { hint: string };
type WizardStep = 1 | 2 | 3;

const NEXT_MOVES: NextMove[] = [
  { id: 'plan', level: 'Plan', label: 'Plan my next 5 hours', hint: 'Small blocks starting from your next unfinished module, each ending with a self-check.', request: 'Using my actual progress, plan my next 5 hours as small concrete blocks, starting with the next unfinished module. Include one self-check at the end of each block.' },
  { id: 'gap', level: 'Analyse', label: 'Where am I falling behind?', hint: 'An honest look at modules against hours, and what to put first this week.', request: 'Compare my module progress with my logged hours and tell me honestly where the imbalance is and what to prioritise this week.' },
  { id: 'ready', level: 'Reflect', label: 'Am I ready for the project?', hint: 'What you should be able to explain before the final deliverable, with two questions for you.', request: 'Based on what is done and not done, what should I be able to explain before I start the final deliverable? Ask me two readiness questions.' },
];
const CHOOSE_MOVE: NextMove = { id: 'choose', level: 'Plan', label: 'Help me choose', hint: 'Two questions about your interests and time, then how to choose between internships.', request: 'I have not enrolled in any pathway yet. Ask me two questions about my interests and time, then suggest how to choose between internships for my discipline.' };
const OWN_ID = 'own';

function NextStep({ d, focus, onFocus: setFocus }: { d: DashboardData; focus: string; onFocus: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const many = d.enrollments.length > 1;
  const firstStep: WizardStep = many ? 1 : 2;
  const [step, setStep] = useState<WizardStep>(firstStep);
  const [moveId, setMoveId] = useState<string>('');
  const [askKey, setAskKey] = useState(0);
  const e = d.enrollments.find((x) => x.id === focus) ?? d.enrollments[0];
  const p = e ? progressOf(e) : null;
  const remaining = p && e ? p.mods.filter((m) => !e.completedModules.includes(m.id)) : [];
  const scheduledHours = new Map(e?.pacing.moduleSchedule.map((item) => [item.moduleId, item.estimatedHours]) ?? []);
  const moves = e ? NEXT_MOVES : [CHOOSE_MOVE];
  const move = moves.find((m) => m.id === moveId);
  const own = moveId === OWN_ID;

  const toggle = () => {
    setOpen((o) => !o);
    setStep(firstStep);
    setMoveId('');
  };
  const ask = () => { if (!moveId) return; setAskKey((k) => k + 1); setStep(3); };
  const steps: { n: WizardStep; label: string; value?: string }[] = [
    { n: 1, label: 'Pathway', value: e?.course.title ?? 'Not enrolled yet' },
    { n: 2, label: 'Focus', value: own ? 'Your own question' : move?.label },
    { n: 3, label: 'Coach' },
  ];
  const canVisit = (n: WizardStep) => n < step ? (n !== 1 || many) : n === step;

  return (
    <section className="ink-card rise mt-6 overflow-hidden" data-testid="section-next-step">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 p-4 sm:gap-4 sm:p-5 xl:grid-cols-[auto_minmax(0,1fr)_auto] xl:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-[hsl(40_88%_62%)]"><CoachMark className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Your next step</p>
          <p className="break-words font-display text-lg font-semibold leading-relaxed text-primary" data-testid="text-next-step">
            {!e ? 'Choose a first pathway that fits your discipline.' : remaining.length ? <>Next up in {e.course.title}: <em className="text-accent">{remaining[0].title}</em></> : <>All modules done in {e.course.title}. Time for the project.</>}
          </p>
        </div>
        <div className="col-span-2 min-w-0 xl:col-span-1">
          <CoachToggle open={open} onClick={toggle} label="Plan it with the coach" testId="button-coach-next" />
        </div>
      </div>
      {open && (
        <div className="border-t bg-secondary/30" data-testid="wizard-next-step">
          <ol className="flex items-stretch border-b border-border/70 bg-card/60 px-2 sm:px-4" aria-label="Plan with the coach">
            {steps.map((s, i) => {
              const done = s.n < step;
              const current = s.n === step;
              const clickable = canVisit(s.n) && !current;
              const body = <>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${current ? 'bg-primary text-primary-foreground ring-4 ring-primary/15' : done ? 'bg-[hsl(var(--ledger))] text-white' : 'bg-secondary text-muted-foreground ring-1 ring-border'}`}>
                  {done ? <CheckCircle2 className="h-4 w-4" /> : s.n}
                </span>
                <span className="min-w-0 text-left">
                  <span className={`block whitespace-nowrap text-[11px] font-bold uppercase tracking-wider ${current ? 'text-primary' : 'text-muted-foreground'}`}><span className="hidden sm:inline">Step {s.n} · </span>{s.label}</span>
                  {s.value && (done || current) && s.n !== 3 && <span className="hidden truncate text-xs text-muted-foreground sm:block">{s.value}</span>}
                </span>
              </>;
              return (
                <li key={s.n} className="flex min-w-0 flex-1 items-center last:flex-none" aria-current={current ? 'step' : undefined}>
                  {clickable
                    ? <button type="button" onClick={() => setStep(s.n)} className="flex min-w-0 max-w-[16rem] shrink items-center gap-2.5 rounded-xl px-2 py-3 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`wizard-step-${s.n}`}>{body}</button>
                    : <div className={`flex min-w-0 max-w-[16rem] shrink items-center gap-2.5 px-2 py-3 ${!current && !done ? 'opacity-60' : ''}`} data-testid={`wizard-step-${s.n}`}>{body}</div>}
                  {i < steps.length - 1 && <span aria-hidden className={`mx-1 h-px min-w-3 flex-1 ${done ? 'bg-[hsl(var(--ledger))]' : 'bg-border'}`} />}
                </li>
              );
            })}
          </ol>

          <div className="p-4 sm:p-5">
            {step === 1 && (
              <fieldset>
                <legend className="font-display text-base font-semibold text-primary">Which pathway do you want to plan?</legend>
                <p className="mt-0.5 text-sm text-muted-foreground">The coach reads this pathway’s modules, hours and deliverable.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Pathway to plan">
                  {d.enrollments.map((x) => {
                    const xp = progressOf(x);
                    const next = xp.mods.find((m) => !x.completedModules.includes(m.id));
                    const on = x.id === e?.id;
                    return (
                      <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => setFocus(x.id)} data-testid={`button-focus-${x.id}`}
                        className={`relative rounded-2xl border bg-card p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary shadow-md ring-1 ring-primary' : 'border-border hover:-translate-y-0.5 hover:border-accent/50'}`}>
                        <span className={`absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary' : 'border-border'}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}</span>
                        <span className="block pr-7 font-semibold leading-snug text-primary">{x.course.title}</span>
                        <span className="mt-1 block truncate text-xs text-muted-foreground">{next ? <>Next: {next.title}</> : 'All modules done'}</span>
                        <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-primary/10"><span className="block h-full rounded-full bg-primary" style={{ width: `${xp.mods.length ? Math.round((xp.done / xp.mods.length) * 100) : 0}%` }} /></span>
                        <span className="mt-1.5 block text-[11px] tabular-nums text-muted-foreground">{xp.done}/{xp.mods.length} modules · {formatHours(x.loggedHours)}/{formatHours(x.hours)} h</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {step === 2 && (
              <fieldset>
                <legend className="font-display text-base font-semibold text-primary">What would help most right now?</legend>
                <p className="mt-0.5 text-sm text-muted-foreground">Built from your real progress. It suggests; you decide and tick modules yourself.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="What to ask the coach">
                  {[...moves, { id: OWN_ID, level: 'Ask', label: 'I have my own question', hint: 'Write or say it in English, Bangla or Hindi on the next step.', request: '' } as NextMove].map((m) => {
                    const on = m.id === moveId;
                    return (
                      <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setMoveId(m.id)} data-testid={`wizard-move-${m.id}`}
                        className={`relative flex gap-3 rounded-2xl border bg-card p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary shadow-md ring-1 ring-primary' : 'border-border hover:-translate-y-0.5 hover:border-accent/50'}`}>
                        <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary' : 'border-border'}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}</span>
                        <span className="min-w-0">
                          <span className="inline-flex rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary/70">{m.level}</span>
                          <span className="mt-1.5 block font-semibold text-primary">{m.label}</span>
                          <span className="mt-0.5 block text-sm text-muted-foreground">{m.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {step === 3 && (
              <Coach
                contextKey={`next:${e?.id ?? 'none'}`}
                contextLabel={e ? `${own ? 'Your question' : move?.label ?? 'Next step'} · ${e.course.title}` : 'Choosing a first pathway'}
                courseId={e?.course.id}
                tool="planner"
                moves={moves}
                showMoves={false}
                start={move ? { move, key: askKey } : null}
                focusInput={own}
                getContext={() => e && p ? [
                  `Student: ${d.user?.discipline ?? ''} at ${d.user?.college ?? ''}`,
                  `Internship: ${e.course.title} (${e.hours}-hour pathway, status ${statusLabel(e.status)})`,
                  `Modules done ${p.done}/${p.mods.length}. Hours logged ${e.loggedHours}/${e.hours}.`,
                  `Done: ${p.mods.filter((m) => e.completedModules.includes(m.id)).map((m) => m.title).join('; ') || 'none'}`,
                  `Remaining: ${remaining.map((m) => `${m.title} (${scheduledHours.get(m.id) ?? 0}h planned)`).join('; ') || 'none'}`,
                  `Deliverable: ${e.course.deliverable}`,
                  `Other pathways: ${d.enrollments.filter((x) => x.id !== e.id).map((x) => x.course.title).join('; ') || 'none'}`,
                ].join('\n') : `Student: ${d.user?.discipline ?? ''} at ${d.user?.college ?? ''}. No enrollments yet.`}
                onClose={toggle}
                testId="coach-next"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card/50 px-4 py-3 sm:px-5">
            {step > firstStep
              ? <Button type="button" variant="ghost" onClick={() => setStep((s) => (s - 1) as WizardStep)} data-testid="wizard-back"><ArrowLeft className="mr-1.5 h-4 w-4" />{step === 3 ? 'Change focus' : 'Back'}</Button>
              : <span className="text-xs text-muted-foreground">Step {step} of 3</span>}
            {step === 1 && <Button type="button" onClick={() => setStep(2)} data-testid="wizard-next">Next: choose a focus<ArrowRight className="ml-1.5 h-4 w-4" /></Button>}
            {step === 2 && <Button type="button" onClick={ask} disabled={!moveId} data-testid="wizard-ask">{own ? 'Write my question' : 'Ask the coach'}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>}
            {step === 3 && move && <Button type="button" variant="outline" onClick={() => setAskKey((k) => k + 1)} data-testid="wizard-ask-again"><RotateCw className="mr-1.5 h-4 w-4" />Ask again</Button>}
          </div>
        </div>
      )}
    </section>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

const activityLabel: Record<string, string> = { log: 'Work log', enrollment: 'Joined pathway' };

function indiaToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function daysBetween(fromDateKey: string, toDateKey: string) {
  const from = Date.parse(`${fromDateKey}T00:00:00Z`);
  const to = Date.parse(`${toDateKey}T00:00:00Z`);
  return Number.isNaN(from) || Number.isNaN(to) ? null : Math.round((to - from) / DAY_MS);
}

const paceIcon = { behind: AlertTriangle, ahead: TrendingUp, complete: CheckCircle2, on_track: Clock } as const;

// Meter: the track is a lighter step of the fill's own hue, so the state reads across the whole bar.
const barTone = {
  primary: { fill: 'bg-primary', track: 'bg-primary/15' },
  accent: { fill: 'bg-accent', track: 'bg-accent/20' },
} as const;

function Bar({ value, tone = 'primary', marker, label }: { value: number; tone?: keyof typeof barTone; marker?: number; label: string }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <div className="relative" role="img" aria-label={label}>
      <div className={`h-2 w-full overflow-hidden rounded-full ${barTone[tone].track}`}>
        <div className={`h-full origin-left rounded-full transition-transform duration-700 motion-reduce:transition-none ${barTone[tone].fill}`} style={{ transform: `scaleX(${clamp(value) / 100})` }} />
      </div>
      {marker !== undefined && (
        <span aria-hidden className="absolute -top-1 h-4 w-0.5 rounded-full bg-primary ring-2 ring-card" style={{ left: `calc(${clamp(marker)}% - 1px)` }} />
      )}
    </div>
  );
}

function WeekStrip({ weeks, current }: { weeks: number; current: number | null }) {
  return (
    <div className="flex gap-0.5" role="img" aria-label={current ? `Week ${current} of ${weeks}` : `${weeks}-week plan`}>
      {Array.from({ length: weeks }, (_, i) => {
        const n = i + 1;
        const state = current === null || n > current ? 'bg-primary/15' : n === current ? 'bg-accent' : 'bg-primary';
        return <span key={n} className={`h-2 min-w-0 flex-1 rounded-full ${state}`} />;
      })}
    </div>
  );
}

function Metric({ label, value, unit, sub, children, testId, valueClass = 'text-primary', icon }: { label: string; value: string; unit?: string; sub: ReactNode; children?: ReactNode; testId: string; valueClass?: string; icon?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border bg-card p-4 sm:p-5" data-testid={testId}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 flex flex-wrap items-baseline gap-x-1.5 break-words font-display text-[1.7rem] font-semibold leading-tight sm:text-3xl ${valueClass}`}>
        {icon}{value}{unit && <span className="text-sm font-normal text-muted-foreground">{unit}</span>}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{sub}</p>
      {children && <div className="mt-auto pt-3">{children}</div>}
    </div>
  );
}

const moduleState = {
  done: { swatch: 'bg-primary', label: 'Done' },
  next: { swatch: 'bg-accent', label: 'Next' },
  later: { swatch: 'bg-primary/15', label: 'Later' },
} as const;

function ModulePath({ e }: { e: DashboardData['enrollments'][number] }) {
  const p = progressOf(e);
  const hoursById = new Map(e.pacing.moduleSchedule.map((m) => [m.moduleId, m.estimatedHours]));
  const nextId = p.mods.find((m) => !e.completedModules.includes(m.id))?.id;
  const items = p.mods.map((m, i) => ({
    id: m.id,
    title: m.title,
    n: i + 1,
    hours: hoursById.get(m.id) ?? 1,
    state: (e.completedModules.includes(m.id) ? 'done' : m.id === nextId ? 'next' : 'later') as keyof typeof moduleState,
  }));
  const counts = { done: items.filter((x) => x.state === 'done').length, next: items.filter((x) => x.state === 'next').length, later: items.filter((x) => x.state === 'later').length };
  if (!items.length) return null;
  return (
    <div className="mt-5" data-testid="module-path">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-xs font-medium text-muted-foreground">Module path <span className="font-normal">· width shows planned hours</span></p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {(Object.keys(moduleState) as (keyof typeof moduleState)[]).filter((k) => counts[k] > 0).map((k) => (
            <li key={k} className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-2 w-3 rounded-full ${moduleState[k].swatch}`} />{moduleState[k].label} {counts[k]}</li>
          ))}
        </ul>
      </div>
      <ol className="flex gap-0.5" aria-label={`${counts.done} of ${items.length} modules done`}>
        {items.map((m) => (
          <li key={m.id} className="group relative min-w-[6px]" style={{ flexGrow: m.hours, flexBasis: 0 }}>
            <span tabIndex={0} title={`Module ${m.n}: ${m.title} · about ${formatHours(m.hours)} h · ${moduleState[m.state].label}`}
              className={`block h-2 rounded-full outline-none ring-offset-2 ring-offset-card focus-visible:ring-2 focus-visible:ring-ring ${moduleState[m.state].swatch}`}>
              <span className="sr-only">Module {m.n}: {m.title}, about {formatHours(m.hours)} hours, {moduleState[m.state].label.toLowerCase()}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ProgressOverview({ d, focus, onFocus: setFocus }: { d: DashboardData; focus: string; onFocus: (id: string) => void }) {
  const e = d.enrollments.find((x) => x.id === focus) ?? d.enrollments[0];

  if (!e) {
    return (
      <section aria-labelledby="progress-heading" className="ink-card p-5 sm:p-6" data-testid="section-progress">
        <h2 id="progress-heading" className="font-display text-2xl font-semibold text-primary">Your progress</h2>
        <p className="mt-1 text-sm text-muted-foreground">Join an internship to see your module progress, practical hours and study schedule here.</p>
        <Button asChild className="mt-4 min-h-11" data-testid="button-progress-explore"><Link href="/explore">Explore internships</Link></Button>
      </section>
    );
  }

  const p = progressOf(e);
  const pace = e.pacing;
  const PaceIcon = paceIcon[pace.status as keyof typeof paceIcon] ?? Clock;
  const paceDays = pace.status === 'behind' || pace.status === 'ahead' ? Math.max(1, Math.round(Math.abs(pace.deltaDays))) : null;
  const today = indiaToday();
  const daysLeft = daysBetween(today, pace.targetDate);
  const daysIn = daysBetween(pace.startDate, today);
  const week = daysIn === null ? null : Math.min(pace.durationWeeks, Math.max(1, Math.floor(daysIn / 7) + 1));
  const hoursLeft = Math.max(0, e.hours - e.loggedHours);
  const weeksLeft = daysLeft !== null && daysLeft > 0 ? Math.ceil(daysLeft / 7) : 0;
  const perWeek = weeksLeft > 0 ? Math.ceil(hoursLeft / weeksLeft) : null;
  const totalHours = d.enrollments.reduce((sum, x) => sum + x.loggedHours, 0);
  const totalModules = d.enrollments.reduce((sum, x) => sum + progressOf(x).done, 0);

  return (
    <section aria-labelledby="progress-heading" className="ink-card rise p-4 sm:p-6" data-testid="section-progress">
      <h2 id="progress-heading" className="font-display text-2xl font-semibold text-primary">Your progress</h2>
      <p className="mt-0.5 break-words text-sm text-muted-foreground" data-testid="progress-pathway">
        {e.course.title} · {e.hours}-hour pathway · <span className="text-foreground">{statusLabel(e.status)}</span>
      </p>
      {d.enrollments.length > 1 && (
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto p-1" role="radiogroup" aria-label="Pathway to show">
          {d.enrollments.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === e.id} onClick={() => setFocus(x.id)} data-testid={`button-progress-focus-${x.id}`}
              className={`min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${x.id === e.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-accent'}`}>
              {x.course.title}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Course progress" value={`${pace.completedPercent}%`} sub={`${p.done} of ${p.mods.length} modules done`} testId="metric-course-progress">
          <Bar value={pace.completedPercent} label={`${pace.completedPercent}% of the course done`} />
        </Metric>
        <Metric
          label="Practical hours"
          value={formatHours(e.loggedHours)}
          unit={`of ${e.hours} hrs`}
          sub={hoursLeft === 0 ? 'All required hours logged.' : perWeek ? <>Log about <strong className="font-semibold text-foreground">{perWeek} hrs a week</strong> to finish on time.</> : `${formatHours(hoursLeft)} hours still to log.`}
          testId="metric-hours"
        >
          <Bar value={p.hourPct} tone="accent" label={`${formatHours(e.loggedHours)} of ${e.hours} hours logged`} />
        </Metric>
        <Metric
          label="Study schedule"
          value={paceDays === null ? (pace.status === 'complete' ? 'Done' : 'On track') : String(paceDays)}
          unit={paceDays === null ? undefined : `${paceDays === 1 ? 'day' : 'days'} ${pace.status === 'behind' ? 'behind' : 'ahead'}`}
          valueClass={pace.status === 'behind' ? 'text-destructive' : pace.status === 'ahead' || pace.status === 'complete' ? 'text-[hsl(var(--ledger))]' : 'text-primary'}
          icon={<PaceIcon aria-hidden className="h-5 w-5 shrink-0 self-center" />}
          sub={`Plan for today: ${pace.expectedPercent}%. You: ${pace.completedPercent}%.`}
          testId="metric-schedule"
        >
          <Bar value={pace.completedPercent} tone="accent" marker={pace.expectedPercent} label={`You have done ${pace.completedPercent}%. The plan expects ${pace.expectedPercent}% by today.`} />
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground"><span aria-hidden className="h-3 w-0.5 rounded-full bg-primary" />Where the plan expects you today</p>
        </Metric>
        <Metric
          label="Time left"
          value={daysLeft === null ? '—' : daysLeft >= 0 ? `${daysLeft}` : 'Past'}
          unit={daysLeft !== null && daysLeft >= 0 ? (daysLeft === 1 ? 'day' : 'days') : undefined}
          sub={daysLeft !== null && daysLeft < 0 && pace.status !== 'complete' ? 'Target date has passed. Talk to your guide.' : `Target ${formatIndiaDate(pace.targetDate, true)}`}
          testId="metric-time-left"
        >
          <WeekStrip weeks={pace.durationWeeks} current={week} />
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground"><CalendarClock aria-hidden className="h-3.5 w-3.5 text-accent" />{week ? `Week ${week} of ${pace.durationWeeks}` : `${pace.durationWeeks}-week plan`}</p>
        </Metric>
      </div>

      <ModulePath e={e} />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="min-w-0 space-y-0.5 text-xs text-muted-foreground">
          <p data-testid="progress-totals">
            {d.enrollments.length > 1 ? `All pathways: ${formatHours(totalHours)} hours logged · ${totalModules} modules done` : 'Module progress and logged hours are counted separately.'}
          </p>
          {pace.cohortPercentile !== null && (
            <p data-testid="progress-cohort">Start-day group: around the {ordinal(pace.cohortPercentile)} percentile for this course and pathway.</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="ghost" className="min-h-10 text-primary" data-testid="link-all-learning">
            <Link href="/my-learning">My learning</Link>
          </Button>
          <Button asChild size="sm" className="min-h-10" data-testid="button-progress-study">
            <Link href={`/study/${e.course.id}`}>Open study book<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
