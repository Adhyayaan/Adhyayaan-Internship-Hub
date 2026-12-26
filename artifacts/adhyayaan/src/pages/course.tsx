import { useState, type ReactNode } from 'react';
import { Coach, CoachToggle } from '@/components/app/coach';
import { MODULE_MOVES, moduleContext } from '@/components/app/coach-prompt';
import type { Course, Module } from '@workspace/api-client-react';
import { Link, useLocation, useParams } from 'wouter';
import {
  ArrowRight, BookOpenText, CalendarDays, Check, ChevronDown, ChevronRight, Clock3, Dumbbell, FileWarning, Layers, Loader2, MapPin, Target,
} from 'lucide-react';
import { useEnroll, useGetCourse, useListEnrollments, getListEnrollmentsQueryKey } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel } from '@/components/app/bits';
import { toneFor } from '@/components/app/course-card';
import { authHref, errMsg, fmtINR, formatHours, pathwayModulePlan, useAuth, useInvalidateAll, useTitle } from '@/lib/app';
import { estimateIndiaTargetDate, formatIndiaDate } from '@/lib/date-format';
import { CourseReadiness } from '@/components/study/course-readiness';

export default function CoursePage() {
  const { id } = useParams<{ id: string }>();
  const q = useGetCourse(id);
  const { user } = useAuth();
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const enroll = useEnroll();
  const inval = useInvalidateAll();
  const [, nav] = useLocation();
  const { toast } = useToast();
  const [hours, setHours] = useState<60 | 120>(60);
  useTitle(q.data?.title ?? 'Internship blueprint');

  if (q.isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4"><Skeleton className="h-72 rounded-[1.75rem] bg-secondary" /><Skeleton className="h-96 rounded-2xl bg-secondary" /></div>
        <Skeleton className="h-[26rem] rounded-2xl bg-secondary" />
      </div>
    );
  }
  if (q.error || !q.data) return <ErrorPanel error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const existing = enr.data?.find((e) => e.course.id === c.id);
  const track = existing ? (existing.hours as 60 | 120) : hours;
  const mods = pathwayModulePlan(c, track);
  const weeks = existing?.pacing.durationWeeks ?? (track === 60 ? 8 : 16);
  const estimatedDeadline = existing?.pacing.targetDate ?? estimateIndiaTargetDate(hours);

  const doEnroll = async () => {
    if (!user) return nav(authHref('login', `/courses/${c.id}`));
    try {
      await enroll.mutateAsync({ data: { courseId: c.id, hours } });
      await inval();
      toast({ title: 'Pathway started', description: `${c.title} · ${hours} hours. Free learning preview.` });
      nav('/my-learning');
    } catch (e) {
      toast({ title: 'Could not enroll', description: errMsg(e), variant: 'destructive' });
    }
  };

  return (
    <div>
      <nav aria-label="Breadcrumb" className="mb-4 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/explore" className="rounded hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-back">Explore</Link>
        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate text-foreground">{c.title}</span>
      </nav>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:gap-x-8">
          <section className={`rise relative min-w-0 lg:col-start-1 lg:row-start-1 overflow-hidden rounded-[1.75rem] p-6 sm:p-8 md:p-10 ${toneFor(c.category)}`}>
            <div className="alpona-dots absolute inset-0 opacity-20" aria-hidden />
            <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
            <div className="relative">
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-black/15 px-2.5 py-1 font-mono tracking-wider">Course {c.id}</span>
                <span className="rounded-full bg-black/10 px-2.5 py-1">{c.category}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2.5 py-1"><MapPin className="h-3 w-3" aria-hidden />{c.mode}</span>
              </p>
              <h1 className="mt-4 max-w-3xl font-display text-[clamp(1.9rem,5vw,3.25rem)] font-semibold leading-[1.06]" data-testid="text-course-title">{c.title}</h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed opacity-85 md:text-lg">{c.description}</p>
              {c.disciplines.length > 0 && (
                <p className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="opacity-75">Suits</span>
                  {c.disciplines.map((d) => <span key={d} className="rounded-full border border-current/25 px-2.5 py-0.5 font-medium">{d}</span>)}
                </p>
              )}
              <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-black/10 sm:grid-cols-4">
                <Stat icon={<Layers className="h-4 w-4" />} label="Modules" value={String(mods.length)} />
                <Stat icon={<Clock3 className="h-4 w-4" />} label="Pathway" value={`${track} hrs`} />
                <Stat icon={<CalendarDays className="h-4 w-4" />} label="Duration" value={`${weeks} weeks`} />
                <Stat icon={<Target className="h-4 w-4" />} label="Recommended" value={`${c.hours} hrs`} />
              </dl>
            </div>
          </section>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <section className="ink-card overflow-hidden" aria-labelledby="pathway-title">
            <div className="border-b bg-secondary/40 px-5 py-4">
              <h2 id="pathway-title" className="font-display text-lg font-semibold text-primary">{existing ? 'Your pathway' : 'Choose your pathway'}</h2>
              <p className="text-xs text-muted-foreground">{existing ? `You joined the ${existing.hours}-hour track.` : 'Both tracks lead to the same deliverable.'}</p>
            </div>
            <div className="p-5">
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pathway length">
                {([60, 120] as const).map((h) => {
                  const on = track === h;
                  return (
                    <button key={h} type="button" role="radio" aria-checked={on} onClick={() => setHours(h)} disabled={!!existing} data-testid={`button-hours-${h}`}
                      className={`relative rounded-2xl border-2 p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default ${on ? 'border-accent bg-accent/5' : 'border-border hover:border-primary/30 disabled:opacity-50'}`}>
                      {on && <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-foreground"><Check className="h-3 w-3" strokeWidth={3} /></span>}
                      <span className="block font-display text-3xl font-semibold leading-none text-primary">{h}<span className="ml-1 text-sm font-medium text-muted-foreground">hrs</span></span>
                      <span className="mt-1.5 block text-xs text-muted-foreground">{h === 60 ? 8 : 16} weeks · {fmtINR(h === 60 ? 500 : 1000)}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-secondary/60 p-3.5" data-testid="track-estimated-deadline">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-card text-accent" aria-hidden><CalendarDays className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{existing ? 'Your target date' : 'Finish by, if you start today'}</p>
                  <p className="font-display text-lg font-semibold leading-tight text-primary" data-testid="text-track-deadline">{formatIndiaDate(estimatedDeadline, true)}</p>
                </div>
              </div>
              {existing ? (
                <div className="mt-4 space-y-2">
                  <Button asChild className="h-12 w-full gap-2 rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-go-learning">
                    <Link href={`/study/${c.id}`}><BookOpenText className="h-4 w-4" />Continue the study book</Link>
                  </Button>
                  <Button asChild variant="outline" className="h-11 w-full rounded-xl" data-testid="button-open-my-learning">
                    <Link href={`/my-learning#pathway-${c.id}`}>Track progress in My learning</Link>
                  </Button>
                </div>
              ) : (
                <Button onClick={doEnroll} disabled={enroll.isPending} className="mt-4 h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-enroll">
                  {enroll.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {user ? `Start free ${hours}-hour preview` : 'Sign in to enroll'}
                </Button>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Fees are indicative programme fees only. Nothing is charged here, and enrolling is not institutional approval.</p>
            </div>
          </section>

          <QuickLink href={`/study/${c.id}`} testId="link-course-study" icon={<BookOpenText className="h-5 w-5" />} tone="bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]"
            kicker={existing?.assignedGuide ? 'Your course book' : 'Opens after enrolment'} title="Read the study book" sub={existing?.assignedGuide ? 'Chapters, activities and teach-backs with Adhya. Reading is separate from internship hours.' : 'Chapters, activities and teach-backs open once you enroll and a guide is assigned to you.'} />
          <QuickLink href={`/practice?course=${c.id}`} testId="link-course-practice" icon={<Dumbbell className="h-5 w-5" />} tone="bg-[hsl(var(--turmeric)/.3)] text-primary"
            kicker="Adaptive practice" title="Test yourself" sub="Choose your level and question count. Sign-in required." />
        </aside>

        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
          {(c.draft || c.extendedDraft) && (
            <details className="group rounded-2xl border border-dashed border-accent/50 bg-accent/5 px-4 py-3 text-sm" data-testid="status-draft">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <FileWarning className="h-4 w-4 shrink-0 text-accent" aria-hidden />Draft blueprint: module notes are still being written
                <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-2 pl-6 leading-relaxed text-muted-foreground">These modules come from planning workbooks, not finished teaching material.{c.extendedDraft && ' The extended 120-hour track is also a draft.'} Open the coach inside any module to go deeper on it.</p>
            </details>
          )}

          <section className="ink-card flex gap-4 p-5 sm:p-6" aria-labelledby="deliverable-title">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[hsl(var(--turmeric)/.3)] text-primary" aria-hidden><Target className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h2 id="deliverable-title" className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">What you will make</h2>
              <p className="mt-1.5 whitespace-pre-line leading-relaxed text-foreground">{c.deliverable}</p>
            </div>
          </section>

          <CourseReadiness courseId={c.id} />

          <section aria-labelledby="plan-title">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="plan-title" className="font-display text-2xl font-semibold text-primary">Module plan</h2>
                <p className="text-sm text-muted-foreground">{mods.length} modules across {weeks} weeks on the {track}-hour pathway{existing ? ' you joined' : ''}. Open one to see what it covers.</p>
              </div>
            </div>
            <ol className="relative space-y-2.5">
              <span aria-hidden className="absolute bottom-6 left-[1.4rem] top-6 w-px bg-border sm:left-[1.65rem]" />
              {mods.map(({ module: m, estimatedHours, startWeek, endWeek }, i) => (
                <ModuleRow key={m.id} course={c} m={m} index={i} hours={track} estimatedHours={estimatedHours} startWeek={startWeek} endWeek={endWeek} />
              ))}
            </ol>
          </section>
        </div>

      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="bg-black/[.06] px-4 py-3 backdrop-blur-[1px]">
      <dt className="flex items-center gap-1.5 text-xs opacity-75"><span aria-hidden>{icon}</span>{label}</dt>
      <dd className="mt-0.5 font-display text-xl font-semibold">{value}</dd>
    </div>
  );
}

function QuickLink({ href, testId, icon, tone, kicker, title, sub }: { href: string; testId: string; icon: ReactNode; tone: string; kicker: string; title: string; sub: string }) {
  return (
    <Link href={href} data-testid={testId}
      className="ink-card lift group flex items-start gap-3.5 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone}`} aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{kicker}</span>
        <span className="mt-0.5 flex items-center gap-1 font-display text-base font-semibold text-primary">{title}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden /></span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{sub}</span>
      </span>
    </Link>
  );
}

function ModuleRow({ course, m, index, hours, estimatedHours, startWeek, endWeek }: {
  course: Course; m: Module; index: number; hours: number; estimatedHours: number; startWeek: number; endWeek: number;
}) {
  const [open, setOpen] = useState(false);
  const [coach, setCoach] = useState(false);
  return (
    <li className="relative" data-testid={`module-${m.id}`}>
      <div className={`ink-card overflow-hidden transition-shadow ${open ? 'shadow-md' : ''}`}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="flex w-full items-center gap-3 px-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-4 sm:px-4">
          <span className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 font-mono text-xs font-bold transition-colors sm:h-10 sm:w-10 ${open ? 'border-accent bg-accent text-accent-foreground' : 'border-border bg-card text-primary'}`}>{String(index + 1).padStart(2, '0')}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-snug text-foreground">{m.title}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="rounded-full bg-secondary px-2 py-0.5 font-medium text-foreground/80">{m.type}</span>
              <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" aria-hidden />{formatHours(estimatedHours)} hrs</span>
              <span>Week {startWeek}{endWeek === startWeek ? '' : `–${endWeek}`}</span>
            </span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {open && (
          <div className="border-t bg-secondary/20 px-4 pb-4 pt-3 text-sm leading-relaxed text-muted-foreground sm:pl-[4.25rem]">
            <p className="whitespace-pre-line">{m.content || 'No draft notes for this module yet.'}</p>
            <div className="mt-4 space-y-3">
              <CoachToggle open={coach} onClick={() => setCoach((o) => !o)} label="Think this module through" testId={`button-coach-${m.id}`} />
              {coach && (
                <Coach
                  contextKey={`course:${course.id}:${m.id}:${hours}`}
                  contextLabel={m.title}
                  courseId={course.id}
                  moves={MODULE_MOVES}
                  getContext={() => moduleContext(course, m, hours)}
                  intro="Pick a way in. The coach asks before it tells, so expect a question back."
                  onClose={() => setCoach(false)}
                  testId={`coach-${m.id}`}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
