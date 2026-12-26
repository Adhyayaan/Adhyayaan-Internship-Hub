import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import {
  AlertCircle, ArrowRight, BookOpenText, CalendarDays, Check, ClipboardPen, Clock3, Dumbbell, Flag, Loader2, Lock,
  Compass, MessagesSquare, NotebookPen, TrendingUp, UserRound, Users,
} from 'lucide-react';
import { Coach, CoachToggle } from '@/components/app/coach';
import { MODULE_MOVES, moduleContext } from '@/components/app/coach-prompt';
import { useQuery } from '@tanstack/react-query';
import { readerOptions, outlineOptions } from '@/lib/study-queries';
import { savedLanguage } from '@/lib/study-cache';
import { useListEnrollments, useUpdateEnrollment, getListEnrollmentsQueryKey, type Enrollment } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { CardSkeletons, Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { errMsg, formatHours, formatIndiaDate, ordinal, pacingLabel, progressOf, statusLabel, useAuth, useInvalidateAll, useTitle } from '@/lib/app';

/* Each pathway gets one brand colour so it is easy to recognise in the switcher and on its own card.
   Turmeric is only a fill; text on or beside it stays navy for contrast. */
type Tone = 'ledger' | 'accent' | 'primary' | 'turmeric';
const TONES: Tone[] = ['ledger', 'accent', 'primary', 'turmeric'];
const TONE: Record<Tone, { fill: string; soft: string; text: string; ring: string }> = {
  ledger: { fill: 'bg-[hsl(var(--ledger))]', soft: 'bg-[hsl(var(--ledger-soft))]', text: 'text-[hsl(var(--ledger))]', ring: 'hsl(var(--ledger))' },
  accent: { fill: 'bg-accent', soft: 'bg-accent/10', text: 'text-accent', ring: 'hsl(var(--accent))' },
  primary: { fill: 'bg-primary', soft: 'bg-primary/[.07]', text: 'text-primary', ring: 'hsl(var(--primary))' },
  turmeric: { fill: 'bg-[hsl(var(--turmeric))]', soft: 'bg-[hsl(var(--turmeric)/.2)]', text: 'text-primary', ring: 'hsl(var(--turmeric))' },
};
const toneOf = (i: number) => TONES[i % TONES.length]!;
const clampPct = (n: number) => Math.max(0, Math.min(100, n));

function ProgressRing({ value, tone, size = 64, label }: { value: number; tone: Tone; size?: number; label: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="hsl(var(--secondary))" strokeWidth="7" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={TONE[tone].ring} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - clampPct(value) / 100)} className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
      </svg>
      <span className="absolute font-display text-sm font-black text-primary" aria-hidden>{Math.round(value)}%</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Pathway switcher                                                    */
/* ------------------------------------------------------------------ */

function PathwaySwitcher({ items, selected, onSelect }: { items: Enrollment[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="Choose a pathway">
      {items.map((e, i) => {
        const tone = toneOf(i);
        const p = progressOf(e);
        const active = e.id === selected;
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => onSelect(e.id)}
            aria-pressed={active}
            data-testid={`button-select-pathway-${e.id}`}
            className={`group flex min-h-11 min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 text-left transition-[border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? 'border-primary shadow-[0_10px_24px_-16px_hsl(var(--primary)/.7)]' : 'border-border hover:border-primary/40'}`}
          >
            <ProgressRing value={p.modulePct} tone={tone} size={48} label={`${p.modulePct}% of modules complete`} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-primary">{e.course.title}</span>
              <span className="block text-xs text-muted-foreground">{e.hours}-hour pathway · {pacingLabel(e.pacing.status, e.pacing.deltaDays)}</span>
            </span>
            {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-label="Selected" />}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One pathway                                                         */
/* ------------------------------------------------------------------ */

function Pathway({ e, tone, userId }: { e: Enrollment; tone: Tone; userId: string }) {
  const upd = useUpdateEnrollment();
  const inval = useInvalidateAll();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [coachFor, setCoachFor] = useState<string | null>(null);
  const p = progressOf(e);
  const locked = statusLabel(e.status) === 'Awaiting mentor review';
  const moduleSchedule = new Map(e.pacing.moduleSchedule.map((item) => [item.moduleId, item]));
  const nextId = p.mods.find((m) => !e.completedModules.includes(m.id))?.id;
  // Reading progress in the course's study book, when it has one.
  const reader = useQuery({ ...readerOptions(e.course.id, userId, e.assignedGuide?.id), enabled: !!e.assignedGuide });
  const book = useQuery({
    ...outlineOptions(reader.data ?? { courseId: e.course.id, editionId: '' }, userId, savedLanguage(e.course.id, reader.data?.availableLanguages ?? [])),
    enabled: !!reader.data && !!e.assignedGuide,
  });
  const bookLessons = book.data?.modules.flatMap((m) => m.lessons) ?? [];
  const readIds = new Set(reader.data?.progress.filter((x) => x.read).map((x) => x.lessonId) ?? []);
  const bookRead = bookLessons.filter((l) => readIds.has(l.id)).length;
  const nextLesson = bookLessons.find((l) => !readIds.has(l.id));
  const studyHref = nextLesson && bookRead > 0 ? `/study/${e.course.id}/${nextLesson.id}` : `/study/${e.course.id}`;

  const toggle = async (id: string) => {
    const next = e.completedModules.includes(id) ? e.completedModules.filter((x) => x !== id) : [...e.completedModules, id];
    setBusy(id);
    try {
      await upd.mutateAsync({ id: e.id, data: { completedModules: next } });
      await inval();
    } catch (err) {
      toast({ title: 'Could not update module', description: errMsg(err), variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id={`pathway-${e.course.id}`} className="rise scroll-mt-24 space-y-6" data-testid={`pathway-${e.id}`} aria-labelledby={`pathway-title-${e.id}`}>
      {/* Pathway header */}
      <div className="ink-card overflow-hidden">
        <div className={`h-1.5 ${TONE[tone].fill}`} aria-hidden />
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
              <span className={`rounded-full px-2.5 py-0.5 ${TONE[tone].soft} ${TONE[tone].text}`}>{e.course.category}</span>
              <span>{e.hours}-hour pathway</span><span className="font-bold text-primary">{statusLabel(e.status)}</span>
            </p>
            <h2 id={`pathway-title-${e.id}`} className="mt-2 font-display text-[clamp(1.5rem,5vw,2rem)] font-semibold leading-tight">
              <Link href={`/courses/${e.course.id}`} className="text-primary underline-offset-4 hover:underline" data-testid={`link-course-${e.id}`}>{e.course.title}</Link>
            </h2>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden />Started {formatIndiaDate(e.pacing.startDate, true)}</span>
              <span className="inline-flex items-center gap-1.5"><Flag className="h-4 w-4" aria-hidden />Target {formatIndiaDate(e.pacing.targetDate, true)}</span>
            </p>
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`assigned-guide-${e.id}`}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--turmeric)/.3)] text-primary" aria-hidden><UserRound className="h-5 w-5" /></span>
                {e.assignedGuide ? (
                  <p className="min-w-0 text-sm">
                    <span className="block text-xs text-muted-foreground">Your Internship Guide</span>
                    <span className="block font-semibold text-primary">{e.assignedGuide.name}</span>
                    <span className="block break-all text-xs text-muted-foreground">{e.assignedGuide.email}</span>
                  </p>
                ) : <p className="text-sm text-muted-foreground">A guide has not been assigned yet. The programme team can match one when available.</p>}
              </div>
              <Button asChild size="sm" variant="outline" className="min-h-10 shrink-0" data-testid={`button-mentorship-${e.id}`}>
                <Link href={`/mentorship/${e.id}`}><MessagesSquare className="mr-2 h-4 w-4" />{e.assignedGuide ? 'Message your guide' : 'Open guide conversation'}</Link>
              </Button>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 lg:w-72">
            <div className="rounded-xl border border-border bg-background/60 p-3 text-center">
              <ProgressRing value={p.modulePct} tone={tone} label={`${p.modulePct}% of modules complete`} />
              <dt className="mt-1 text-xs text-muted-foreground">Modules</dt>
              <dd className="font-semibold text-primary">{p.done} of {p.mods.length}</dd>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-3 text-center">
              <ProgressRing value={p.hourPct} tone="accent" label={`${p.hourPct}% of internship hours logged`} />
              <dt className="mt-1 text-xs text-muted-foreground">Hours logged</dt>
              <dd className="font-semibold text-primary">{formatHours(e.loggedHours)} of {e.hours}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {/* The study book is the main learning action. */}
          <div className="relative overflow-hidden rounded-2xl bg-[hsl(var(--ledger))] p-5 text-primary-foreground sm:flex sm:items-center sm:justify-between sm:gap-5 sm:p-6" data-testid={`card-study-action-${e.id}`}>
            <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(hsl(var(--primary-foreground)/.35)_1.2px,transparent_1.3px)] [background-size:18px_18px]" aria-hidden />
            <div className="relative flex min-w-0 items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-foreground text-[hsl(var(--ledger))]" aria-hidden><BookOpenText className="h-6 w-6" /></span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-primary-foreground/80">{bookLessons.length ? `Study book · ${bookRead} of ${bookLessons.length} lessons read` : 'Your study book is ready'}</p>
                <p className="font-display text-xl font-semibold">{nextLesson && bookRead > 0 ? `Up next: ${nextLesson.title}` : 'Read with Adhya, chapter by chapter'}</p>
                {bookLessons.length > 0 ? (
                  <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-primary-foreground/20" role="img" aria-label={`${bookRead} of ${bookLessons.length} lessons read`}>
                    <div className="h-full origin-left rounded-full bg-primary-foreground" style={{ transform: `scaleX(${bookRead / bookLessons.length})` }} />
                  </div>
                ) : <p className="mt-0.5 text-sm text-primary-foreground/80">Reading is your personal study record, separate from internship hours.</p>}
              </div>
            </div>
            <Button asChild className="relative mt-4 min-h-11 w-full shrink-0 bg-primary-foreground text-[hsl(var(--ledger))] hover:bg-primary-foreground/90 sm:mt-0 sm:w-auto" data-testid={`button-study-primary-${e.id}`}>
              <Link href={studyHref}>{bookRead > 0 ? 'Continue reading' : 'Open study book'} <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          </div>

          {/* Modules */}
          <div className="ink-card overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border px-5 py-4 sm:px-6">
              <div>
                <h3 className="font-display text-xl font-semibold text-primary">Modules</h3>
                <p className="text-sm text-muted-foreground">Tick a module once you could explain it to a classmate.</p>
              </div>
              <p className="text-sm font-semibold text-primary">{p.done} of {p.mods.length} done</p>
            </div>
            {locked && (
              <p className="flex items-start gap-2 border-b border-border bg-secondary/60 px-5 py-3 text-sm sm:px-6" role="status">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />Modules are locked while your guide reviews your project.
              </p>
            )}
            <ol className="relative py-2">
              {p.mods.map((m, i) => {
                const done = e.completedModules.includes(m.id);
                const isNext = m.id === nextId;
                const schedule = moduleSchedule.get(m.id);
                const last = i === p.mods.length - 1;
                return (
                  <li key={m.id} className="relative">
                    {/* Line that joins this step to the next one. */}
                    {!last && <span className={`absolute left-[2.15rem] top-10 h-[calc(100%-1.5rem)] w-0.5 sm:left-[2.65rem] ${done ? TONE[tone].fill : 'bg-border'}`} aria-hidden />}
                    <div className={`relative mx-2 flex flex-wrap items-center gap-2 rounded-xl sm:mx-3 sm:flex-nowrap ${isNext ? `${TONE[tone].soft} ring-1 ring-inset ring-primary/10` : 'hover:bg-secondary/50'}`}>
                      <button onClick={() => toggle(m.id)} disabled={!!busy || locked} data-testid={`button-module-${m.id}`}
                        aria-pressed={done}
                        className="group flex min-w-0 basis-full items-start gap-3 rounded-xl px-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed sm:flex-1 sm:basis-auto sm:gap-4 sm:px-4">
                        <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${done ? `border-transparent ${TONE[tone].fill} ${tone === 'turmeric' ? 'text-primary' : 'text-primary-foreground'}` : isNext ? 'border-primary bg-card text-primary' : 'border-border bg-card text-muted-foreground group-hover:border-primary'}`}>
                          {busy === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : done ? <Check className="h-4 w-4" strokeWidth={3} /> : <span className="text-xs font-bold">{i + 1}</span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          {isNext && <span className="mb-0.5 block text-xs font-bold text-accent">Up next</span>}
                          <span className={`block font-semibold ${done ? 'text-muted-foreground' : 'text-foreground'}`}>{m.title}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {m.type} · {formatHours(schedule?.estimatedHours ?? 0)} planned hrs · Week {schedule?.startWeek ?? 1}{schedule && schedule.endWeek !== schedule.startWeek ? `–${schedule.endWeek}` : ''}
                            {schedule && <> · {formatIndiaDate(schedule.startDate)}–{formatIndiaDate(schedule.endDate)}</>}
                          </span>
                        </span>
                      </button>
                      <div className="ml-14 pb-3 sm:ml-0 sm:pb-0 sm:pr-3">
                        <CoachToggle size="sm" open={coachFor === m.id} onClick={() => setCoachFor((x) => (x === m.id ? null : m.id))} label="Coach" testId={`button-coach-${e.id}-${m.id}`} />
                      </div>
                    </div>
                    {coachFor === m.id && (
                      <div className="relative z-10 px-4 pb-4 md:px-6">
                        <Coach
                          contextKey={`learn:${e.id}:${m.id}`}
                          contextLabel={m.title}
                          courseId={e.course.id}
                          moves={MODULE_MOVES}
                          getContext={() => moduleContext(e.course, m, e.hours, `Student marked this module as ${done ? 'done' : 'not yet done'}. Modules done: ${p.done}/${p.mods.length}. Hours logged: ${e.loggedHours}/${e.hours}.`)}
                          intro="Use this before you tick the module: can you explain it back?"
                          onClose={() => setCoachFor(null)}
                          testId={`coach-${e.id}-${m.id}`}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-20">
          <PacePanel e={e} tone={tone} />
          <nav className="ink-card p-5" aria-label={`Next actions for ${e.course.title}`}>
            <h3 className="font-display text-lg font-semibold text-primary">Keep going</h3>
            <ul className="mt-3 space-y-2">
              <ActionLink href="/logbook" icon={<NotebookPen className="h-5 w-5" />} tone="ledger" title="Log hours" sub="Record today's practical work" testId={`button-log-${e.id}`} />
              <ActionLink href={`/practice?course=${e.course.id}`} icon={<Dumbbell className="h-5 w-5" />} tone="turmeric" title="Adaptive practice" sub="Questions matched to your level" testId={`button-practice-${e.id}`} />
              <ActionLink href="/projects" icon={<ClipboardPen className="h-5 w-5" />} tone="accent" title="Project & reflection" sub="Work on your final deliverable" testId={`button-project-${e.id}`} />
            </ul>
          </nav>
        </aside>
      </div>
    </section>
  );
}

function ActionLink({ href, icon, tone, title, sub, testId }: { href: string; icon: ReactNode; tone: Tone; title: string; sub: string; testId: string }) {
  return (
    <li>
      <Link href={href} data-testid={testId}
        className="group flex min-h-11 items-center gap-3 rounded-xl border border-border bg-background/60 p-3 transition-colors hover:border-primary/40 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE[tone].soft} ${TONE[tone].text}`} aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-primary">{title}</span>
          <span className="block text-xs text-muted-foreground">{sub}</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
      </Link>
    </li>
  );
}

function PacePanel({ e, tone }: { e: Enrollment; tone: Tone }) {
  const behind = e.pacing.status === 'behind';
  const status = pacingLabel(e.pacing.status, e.pacing.deltaDays);
  const done = clampPct(e.pacing.completedPercent);
  const expected = clampPct(e.pacing.expectedPercent);
  return (
    <section className="ink-card p-5" data-testid={`pace-detail-${e.id}`} aria-labelledby={`pace-title-${e.id}`}>
      <h3 id={`pace-title-${e.id}`} className="font-display text-lg font-semibold text-primary">Your {e.pacing.durationWeeks}-week plan</h3>
      <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${behind ? 'bg-accent/10 text-accent' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`} data-testid={`pace-detail-status-${e.id}`}>
        {behind ? <AlertCircle className="h-4 w-4" aria-hidden /> : <TrendingUp className="h-4 w-4" aria-hidden />}{status}
      </p>
      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold text-primary">{e.pacing.completedPercent}% complete</span>
          <span className="text-xs text-muted-foreground">{e.pacing.expectedPercent}% expected by today</span>
        </div>
        <div className="relative mt-2 h-3 rounded-full bg-secondary" role="img" aria-label={`${e.pacing.completedPercent}% complete, ${e.pacing.expectedPercent}% expected by today`}>
          <div className={`h-full origin-left rounded-full ${TONE[tone].fill} motion-safe:transition-transform motion-safe:duration-700`} style={{ transform: `scaleX(${done / 100})` }} />
          {/* Marker for where the plan expects the learner to be today. */}
          <span className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded-full bg-primary ring-2 ring-card" style={{ left: `${expected}%` }} aria-hidden />
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block h-3 w-1 rounded-full bg-primary" aria-hidden />Expected by today</p>
      </div>
      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-3"><dt className="flex items-center gap-1.5 text-muted-foreground"><Clock3 className="h-4 w-4" aria-hidden />Module hours</dt><dd className="font-semibold text-primary">{formatHours(e.pacing.completedHours)} of {e.pacing.totalHours}</dd></div>
        <div className="flex justify-between gap-3"><dt className="flex items-center gap-1.5 text-muted-foreground"><CalendarDays className="h-4 w-4" aria-hidden />Target date</dt><dd className="font-semibold text-primary">{formatIndiaDate(e.pacing.targetDate, true)}</dd></div>
      </dl>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        The estimate is based on modules you have marked complete. It is not the same as practical hours in your logbook.
      </p>
      <p className="mt-3 flex gap-2 rounded-lg bg-secondary/60 p-3 text-xs leading-relaxed text-muted-foreground" data-testid={`cohort-detail-${e.id}`}>
        <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        {e.pacing.cohortPercentile !== null
          ? <span>Your completion is around the <strong className="text-primary">{ordinal(e.pacing.cohortPercentile)} percentile</strong> among learners in this course and pathway who enrolled on the same day.</span>
          : <span>A peer comparison appears when at least five learners match this course, pathway and enrolment date.</span>}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function MyLearning() {
  useTitle('My learning');
  const { user, isLoading } = useAuth();
  const q = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const [selected, setSelected] = useState<string | null>(null);
  const items = q.data ?? [];
  const current = items.find((e) => e.id === selected) ?? items[0];

  // A #pathway-<courseId> link opens that pathway and scrolls to it.
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash || !q.data) return;
    const match = q.data.find((e) => `pathway-${e.course.id}` === hash);
    if (match) setSelected(match.id);
    const frame = window.requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    return () => window.cancelAnimationFrame(frame);
  }, [q.data]);

  const choose = (id: string) => {
    setSelected(id);
    const e = items.find((x) => x.id === id);
    if (e) window.history.replaceState(null, '', `#pathway-${e.course.id}`);
  };

  return (
    <div>
      <header className="rise mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.2em] text-accent">My learning</p>
          <h1 className="font-display text-[clamp(1.75rem,4vw,2.4rem)] font-semibold leading-tight text-primary">Your pathways</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Tick a module once you could teach it back to a classmate: understand, apply, analyse.</p>
        </div>
        {user && <Button asChild variant="outline" className="min-h-10 shrink-0 gap-2 rounded-full" data-testid="button-explore-more"><Link href="/explore"><Compass className="h-4 w-4" />Explore internships</Link></Button>}
      </header>
      {isLoading ? <CardSkeletons n={2} h="h-64" /> : !user ? <SignInWall what="track your pathways" /> : q.isLoading ? <CardSkeletons n={2} h="h-64" /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : !items.length || !current ? (
        <Empty title="No pathways yet" body="Pick an internship blueprint and a 60 or 120 hour track to begin." action={<Button asChild data-testid="button-empty-explore"><Link href="/explore">Explore internships</Link></Button>} />
      ) : (
        <>
          {items.length > 1 && <PathwaySwitcher items={items} selected={current.id} onSelect={choose} />}
          <Pathway userId={user.id} key={current.id} e={current} tone={toneOf(items.indexOf(current))} />
        </>
      )}
    </div>
  );
}
