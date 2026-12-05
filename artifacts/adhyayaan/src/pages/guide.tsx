import { useMemo, type ReactNode } from 'react';
import { Link, useParams } from 'wouter';
import {
  ArrowLeft, ArrowRight, CalendarDays, ChartNoAxesCombined, CheckCircle2, CircleAlert, Clock3, FolderGit2, LockKeyhole,
  MessagesSquare, NotebookPen, ShieldCheck, Users,
} from 'lucide-react';
import {
  getGetGuideDashboardQueryKey, getGetGuideLearningReportQueryKey, getListGuideProjectsQueryKey, getListMentorshipThreadsQueryKey,
  useGetGuideDashboard, useGetGuideLearningReport, useListGuideProjects, useListMentorshipThreads,
  type GuideCourseProgress,
} from '@workspace/api-client-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { useAuth, errMsg, formatHours, useTitle } from '@/lib/app';
import { EmptyPanel, ErrorPanel, PageSkeleton, ReportHeading, ReportView, SkeletonBlock } from '@/components/assessment/parts';
import {
  Avatar, CHART, ChartTip, DAY, Panel, PlanBar, ago, average, dayKey, daysBetween, fromKey, pct, shortDay, startOfToday, summarise,
} from '@/components/guide/insights';

function AccessState({ title, message }: { title: string; message: string }) {
  return <div className="mx-auto max-w-xl p-4 sm:p-8"><EmptyPanel title={title} icon={<LockKeyhole className="h-6 w-6" />}><p>{message}</p><Button asChild variant="outline" className="mt-4"><Link href="/">Go to Adhyayaan</Link></Button></EmptyPanel></div>;
}

/* ------------------------------------------------------------------ */
/* Dashboard pieces                                                    */
/* ------------------------------------------------------------------ */

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
const firstName = (name: string) => name.trim().split(/\s+/).find((part) => !/^(dr|prof|mr|mrs|ms)\.?$/i.test(part)) ?? name;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function QuickLink({ href, icon, label, value, detail, testid }: { href: string; icon: ReactNode; label: string; value: ReactNode; detail: string; testid: string }) {
  return (
    <Link href={href} className="group flex min-w-0 items-center gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4" data-testid={testid}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl sm:h-11 sm:w-11 bg-primary text-primary-foreground transition-transform group-hover:scale-105 motion-reduce:transition-none" aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold leading-tight text-primary sm:truncate sm:text-sm">{label}</span>
        <span className="hidden truncate text-xs text-muted-foreground sm:block">{detail}</span>
      </span>
      <span className="font-display text-xl font-black tabular-nums text-primary">{value}</span>
    </Link>
  );
}

function FocusCard({ tone, icon, title, count, empty, footer, children, testid }: {
  tone: 'coral' | 'navy' | 'teal'; icon: ReactNode; title: string; count: number; empty: string; footer: ReactNode; children: ReactNode; testid: string;
}) {
  const bar = { coral: 'bg-accent', navy: 'bg-primary', teal: 'bg-[hsl(var(--ledger))]' }[tone];
  const chip = { coral: 'bg-accent/10 text-accent', navy: 'bg-primary/10 text-primary', teal: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' }[tone];
  return (
    <section className="relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card" aria-label={title} data-testid={testid}>
      <span className={`absolute inset-x-0 top-0 h-1 ${bar}`} aria-hidden />
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-primary"><span className={`grid h-8 w-8 place-items-center rounded-lg ${chip}`} aria-hidden>{icon}</span>{title}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-black tabular-nums ${chip}`}>{count}</span>
      </div>
      <div className="flex-1 px-2">
        {count ? <ul className="space-y-0.5">{children}</ul> : (
          <p className="mx-2 mb-3 flex items-center gap-2 rounded-xl bg-[hsl(var(--ledger-soft))]/60 px-3 py-4 text-sm font-semibold text-[hsl(var(--ledger))]"><CheckCircle2 className="h-4 w-4 shrink-0" />{empty}</p>
        )}
      </div>
      <div className="border-t border-border px-4 py-2.5">{footer}</div>
    </section>
  );
}

function FocusRow({ href, title, meta, aside, avatar, testid }: { href: string; title: string; meta: ReactNode; aside?: ReactNode; avatar: string; testid?: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={testid}>
        <Avatar name={avatar} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-primary">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{meta}</span>
        </span>
        {aside}
      </Link>
    </li>
  );
}

const footLink = 'inline-flex min-h-9 items-center gap-1 text-xs font-bold text-[hsl(var(--ledger))] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

type CourseHealth = {
  id: string; title: string; learners: number; pathways: number;
  behind: number; steady: number; ahead: number;
  completion: number; expected: number; logged: number; target: number;
  practiceAverage: number | null; lessons: number; checks: number; secure: number;
};

function CourseHealthCard({ course }: { course: CourseHealth }) {
  const slices = [
    { name: 'Behind plan', value: course.behind, color: CHART.coral },
    { name: 'On track or complete', value: course.steady, color: CHART.teal },
    { name: 'Ahead of plan', value: course.ahead, color: CHART.navy },
  ];
  const gap = course.completion - course.expected;
  const hoursPct = course.target ? Math.min(100, (course.logged / course.target) * 100) : 0;
  return (
    <article className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid={`card-course-health-${course.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold leading-snug text-primary sm:text-lg">{course.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{plural(course.learners, 'learner')} · {plural(course.pathways, 'pathway')}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${gap < 0 ? 'bg-accent/10 text-accent' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`}>{gap === 0 ? 'On plan' : `${gap > 0 ? '+' : '−'}${Math.abs(gap)} pts vs plan`}</span>
      </div>
      <div className="mt-4 grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-4">
        <div className="relative h-28 w-28" role="img" aria-label={`${course.behind} behind plan, ${course.steady} on track or complete, ${course.ahead} ahead of plan`}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={slices.filter((s) => s.value)} dataKey="value" nameKey="name" innerRadius={36} outerRadius={54} paddingAngle={slices.filter((s) => s.value).length > 1 ? 3 : 0} stroke="hsl(var(--card))" strokeWidth={2} isAnimationActive={false}>
                {slices.filter((s) => s.value).map((s) => <Cell key={s.name} fill={s.color} />)}
              </Pie>
              <Tooltip content={({ active, payload }) => {
                const s = active ? (payload?.[0]?.payload as (typeof slices)[number] | undefined) : undefined;
                return s ? <ChartTip><p className="font-bold text-primary">{s.name}</p><p>{plural(s.value, 'pathway')}</p></ChartTip> : null;
              }} />
            </PieChart>
          </ResponsiveContainer>
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-center"><span><span className="block font-display text-2xl font-black leading-none text-primary">{course.completion}%</span><span className="text-[10px] font-semibold text-muted-foreground">complete</span></span></span>
        </div>
        <ul className="space-y-1.5 text-xs">
          {slices.map((s) => <li key={s.name} className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-foreground"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />{s.name}</span><span className="font-bold tabular-nums text-primary">{s.value}</span></li>)}
        </ul>
      </div>
      <div className="mt-4 space-y-3">
        <div>
          <div className="mb-1 flex justify-between text-xs"><span className="text-muted-foreground">Module completion</span><span className="font-bold tabular-nums text-primary">{course.completion}% <span className="font-medium text-muted-foreground">/ {course.expected}% expected</span></span></div>
          <PlanBar completion={course.completion} expected={course.expected} />
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs"><span className="text-muted-foreground">Practical hours</span><span className="font-bold tabular-nums text-primary">{formatHours(course.logged)} <span className="font-medium text-muted-foreground">/ {formatHours(course.target)} h</span></span></div>
          <div className="h-2.5 rounded-full bg-secondary" role="img" aria-label={`${Math.round(hoursPct)}% of assigned hours logged`}><div className="h-full rounded-full" style={{ width: `${hoursPct}%`, background: CHART.navy }} /></div>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
        <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Practice avg</dt><dd className="font-display text-base font-black tabular-nums text-primary">{course.practiceAverage === null ? '—' : `${Math.round(course.practiceAverage)}%`}</dd></div>
        <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Lessons read</dt><dd className="font-display text-base font-black tabular-nums text-primary">{course.lessons}</dd></div>
        <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Secure checks</dt><dd className="font-display text-base font-black tabular-nums text-primary">{course.secure}<span className="text-xs font-medium text-muted-foreground">/{course.checks}</span></dd></div>
      </dl>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function GuideDashboardPage() {
  useTitle('Guide dashboard');
  const { user, isLoading: authLoading } = useAuth();
  const enabled = !!user?.isGuide;
  // The same queries as Students overview, so moving between the two pages reuses the data.
  const q = useGetGuideDashboard(undefined, { query: { enabled, queryKey: getGetGuideDashboardQueryKey() } });
  const projects = useListGuideProjects({ query: { enabled, queryKey: getListGuideProjectsQueryKey() } });
  const threadsQuery = useListMentorshipThreads({ query: { enabled, queryKey: getListMentorshipThreadsQueryKey() } });
  const dashboard = q.data;
  const threads = useMemo(() => threadsQuery.data ?? [], [threadsQuery.data]);
  const assignments = useMemo(() => projects.data?.assignments ?? [], [projects.data]);

  const summaries = useMemo(() => (dashboard?.learners ?? []).map((learner) => summarise(learner, assignments, threads)), [dashboard, assignments, threads]);
  const checkIns = summaries.filter((s) => s.flags.length).sort((a, b) => b.flags.length - a.flags.length || a.learner.name.localeCompare(b.learner.name));
  const inbox = threads.filter((t) => t.unreadCount > 0).sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  const unread = inbox.reduce((n, t) => n + t.unreadCount, 0);
  const submissions = assignments.flatMap((a) => a.targets.filter((t) => t.latestSubmission).map((t) => ({ assignment: a, target: t, submission: t.latestSubmission! })))
    .sort((a, b) => b.submission.submittedAt.localeCompare(a.submission.submittedAt));
  const recentSubmissions = submissions.filter((s) => Date.now() - new Date(s.submission.submittedAt).getTime() < 14 * DAY);
  const reviewCount = recentSubmissions.length;

  const logs = useMemo(() => summaries.flatMap((s) => s.logs.map((log) => ({ ...log, learner: s.learner }))).sort((a, b) => b.date.localeCompare(a.date)), [summaries]);
  const today = startOfToday();
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * DAY);
    const key = dayKey(d);
    const dayLogs = logs.filter((l) => l.date.slice(0, 10) === key);
    return { label: d.toLocaleDateString('en-IN', { weekday: 'short' }), date: shortDay(d), hours: Math.round(dayLogs.reduce((n, l) => n + l.hours, 0) * 10) / 10, learners: new Set(dayLogs.map((l) => l.learner.id)).size };
  });
  const weekHours = weekDays.reduce((n, d) => n + d.hours, 0);
  const weekEntries = logs.filter((l) => daysBetween(fromKey(l.date), today) < 7);
  const weekLearners = new Set(weekEntries.map((l) => l.learner.id)).size;

  const courses = useMemo<CourseHealth[]>(() => {
    const groups = new Map<string, { title: string; learners: Set<string>; entries: GuideCourseProgress[] }>();
    for (const learner of dashboard?.learners ?? []) for (const c of learner.courses) {
      const g = groups.get(c.courseId) ?? { title: c.courseTitle, learners: new Set<string>(), entries: [] };
      g.learners.add(learner.id); g.entries.push(c); groups.set(c.courseId, g);
    }
    return [...groups.entries()].map(([id, g]) => {
      const practiced = g.entries.filter((e) => e.practiceAverage !== null);
      return {
        id, title: g.title, learners: g.learners.size, pathways: g.entries.length,
        behind: g.entries.filter((e) => e.pacing.status === 'behind').length,
        steady: g.entries.filter((e) => e.pacing.status === 'on_track' || e.pacing.status === 'complete').length,
        ahead: g.entries.filter((e) => e.pacing.status === 'ahead').length,
        completion: Math.round(average(g.entries.map((e) => e.pacing.completedPercent)) ?? 0),
        expected: Math.round(average(g.entries.map((e) => e.pacing.expectedPercent)) ?? 0),
        logged: g.entries.reduce((n, e) => n + e.loggedHours, 0),
        target: g.entries.reduce((n, e) => n + e.hours, 0),
        practiceAverage: average(practiced.map((e) => e.practiceAverage!)),
        lessons: g.entries.reduce((n, e) => n + e.lessonsRead, 0),
        checks: g.entries.reduce((n, e) => n + e.studyChecks, 0),
        secure: g.entries.reduce((n, e) => n + e.secureChecks, 0),
      };
    }).sort((a, b) => b.learners - a.learners || a.title.localeCompare(b.title));
  }, [dashboard]);

  if (authLoading) return <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8"><PageSkeleton /></div>;
  if (!user) return <AccessState title="Sign in to view your learners" message="Guide accounts can view progress for learners assigned to them." />;
  if (!user.isGuide) return <AccessState title="Guide access required" message="This dashboard is only available to guide accounts. Ask an administrator if you need guide access." />;

  const summaryLine = !dashboard ? 'Loading your learners…'
    : !summaries.length ? 'No learners are assigned to you yet.'
      : [checkIns.length ? `${plural(checkIns.length, 'learner')} could use a check-in` : 'No one is flagged for a check-in',
        unread ? `${plural(unread, 'unread message')}` : 'your inbox is clear',
        reviewCount ? `${plural(reviewCount, 'project submission')} in the last two weeks` : ''].filter(Boolean).join(' · ') + '.';

  return <div className="mx-auto min-h-[70dvh] w-full space-y-7">
    <header className="rise relative overflow-hidden rounded-[1.4rem] border border-primary/10 bg-primary text-primary-foreground shadow-sm">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(hsl(var(--turmeric)/.5)_1.2px,transparent_1.3px)] [background-size:20px_20px] [mask-image:linear-gradient(to_left,black,transparent_70%)]" aria-hidden />
      <div className="relative grid gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.15em] text-[hsl(var(--turmeric))]"><CalendarDays className="h-4 w-4" />{today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="mt-3 font-display text-3xl font-black leading-tight sm:text-[2.55rem]">{greeting()}, {firstName(user.name)}.</h1>
          <p className="mt-2 text-sm leading-relaxed text-primary-foreground/80" data-testid="text-guide-summary">{summaryLine}</p>
        </div>
        {dashboard && summaries.length > 0 && <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: 'Learners', short: 'Learners', value: summaries.length },
            { label: 'Hours this week', short: 'Hrs / week', value: formatHours(weekHours) },
            { label: 'Avg completion', short: 'Avg done', value: pct(average(summaries.filter((s) => s.completion !== null).map((s) => s.completion!))) },
          ].map((m) => <div key={m.label} className="min-w-0 rounded-xl border border-primary-foreground/15 bg-primary-foreground/[.06] px-3 py-2.5 sm:min-w-28">
            <dt className="truncate text-[10px] font-bold uppercase tracking-wide text-primary-foreground/70"><span className="sm:hidden" aria-hidden>{m.short}</span><span className="sr-only sm:not-sr-only">{m.label}</span></dt>
            <dd className="font-display text-2xl font-black tabular-nums">{m.value}</dd>
          </div>)}
        </dl>}
      </div>
      <div className="relative flex h-1.5" aria-hidden><span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" /></div>
    </header>

    <nav aria-label="Guide shortcuts" className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
      <QuickLink href="/guide/students" icon={<ChartNoAxesCombined className="h-5 w-5" />} label="Students overview" detail="Full learner profiles" value={summaries.length} testid="link-quick-students" />
      <QuickLink href="/guide/logbook" icon={<NotebookPen className="h-5 w-5" />} label="Learner logbooks" detail="Entries in the last 7 days" value={weekEntries.length} testid="link-quick-logbook" />
      <QuickLink href="/guide/projects" icon={<FolderGit2 className="h-5 w-5" />} label="Projects" detail="Submissions, last 14 days" value={reviewCount} testid="link-quick-projects" />
      <QuickLink href="/mentorship" icon={<MessagesSquare className="h-5 w-5" />} label="Mentorship" detail="Unread messages" value={unread} testid="link-quick-mentorship" />
    </nav>

    {q.isLoading ? <div className="space-y-4" aria-busy="true" aria-label="Loading your dashboard">{[0, 1].map((i) => <SkeletonBlock key={i} className="h-56" />)}</div>
      : q.isError || !dashboard ? <ErrorPanel title="We could not load your learners" message={errMsg(q.error)} onRetry={() => q.refetch()} />
        : !summaries.length ? <EmptyPanel title="No learners assigned yet" icon={<Users className="h-6 w-6" />}><p>Your assigned learners will appear here when the programme team adds them.</p></EmptyPanel>
          : <>
            <section aria-labelledby="focus-heading" className="space-y-4">
              <div><p className="text-xs font-bold uppercase tracking-[.14em] text-accent">01 / Today</p><h2 id="focus-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">What needs you</h2></div>
              <div className="grid gap-4 lg:grid-cols-3">
                <FocusCard testid="focus-checkins" tone="coral" icon={<CircleAlert className="h-4 w-4" />} title="Check-ins" count={checkIns.length} empty="Nobody is flagged right now."
                  footer={<Link href="/guide/students" className={footLink}>Open Students overview <ArrowRight className="h-3.5 w-3.5" /></Link>}>
                  {checkIns.slice(0, 5).map((s) => <FocusRow key={s.learner.id} href={`/guide/students/${s.learner.id}`} avatar={s.learner.name} title={s.learner.name} meta={s.flags[0]!.label}
                    aside={s.flags.length > 1 ? <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent">+{s.flags.length - 1}</span> : undefined} testid={`focus-checkin-${s.learner.id}`} />)}
                </FocusCard>
                <FocusCard testid="focus-inbox" tone="navy" icon={<MessagesSquare className="h-4 w-4" />} title="Unread messages" count={inbox.length} empty="You're up to date with every learner."
                  footer={<Link href="/mentorship" className={footLink}>Open Mentorship <ArrowRight className="h-3.5 w-3.5" /></Link>}>
                  {inbox.slice(0, 5).map((t) => <FocusRow key={t.enrollmentId} href={`/mentorship/${t.enrollmentId}`} avatar={t.studentName} title={t.studentName} meta={t.lastMessagePreview ?? t.courseTitle}
                    aside={<span className="flex shrink-0 flex-col items-end gap-1"><span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">{t.unreadCount}</span><span className="text-[10px] text-muted-foreground">{ago(t.lastMessageAt)}</span></span>} />)}
                </FocusCard>
                <FocusCard testid="focus-reviews" tone="teal" icon={<FolderGit2 className="h-4 w-4" />} title="New submissions" count={reviewCount} empty="No project submissions in the last two weeks."
                  footer={<Link href="/guide/projects" className={footLink}>Open Projects <ArrowRight className="h-3.5 w-3.5" /></Link>}>
                  {recentSubmissions.slice(0, 5).map(({ assignment, target, submission }) => {
                    const score = submission.evaluation?.overallScore ?? null;
                    return <FocusRow key={target.id} href="/guide/projects" avatar={target.learnerName} title={target.learnerName} meta={`${assignment.title} · ${ago(submission.submittedAt)}`}
                      aside={submission.evaluationStatus === 'pending' ? <span className="shrink-0 rounded-full bg-[hsl(var(--turmeric)/.25)] px-2 py-0.5 text-[10px] font-bold text-primary">Reviewing</span>
                        : submission.evaluationStatus === 'failed' ? <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent">Review failed</span>
                          : score !== null ? <span className="shrink-0 text-right"><span className="block font-display text-lg font-black leading-none tabular-nums text-primary">{score}</span><span className="text-[9px] font-semibold uppercase text-muted-foreground">AI score</span></span> : undefined} />;
                  })}
                </FocusCard>
              </div>
            </section>

            <section aria-labelledby="courses-heading" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div><p className="text-xs font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">02 / Courses</p><h2 id="courses-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">Course health</h2></div>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block h-3 w-[3px] rounded-full bg-primary" aria-hidden />Marker: where the course plan expects learners today</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">{courses.map((c) => <CourseHealthCard key={c.id} course={c} />)}</div>
              <p className="text-xs text-muted-foreground">Pace compares progress with each course plan. It is a prompt for a check-in, not a measure of ability.</p>
            </section>

            <section aria-labelledby="activity-heading" className="space-y-4">
              <div><p className="text-xs font-bold uppercase tracking-[.14em] text-primary/70">03 / Activity</p><h2 id="activity-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">What your learners did</h2></div>
              <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
                <Panel kicker="Logbook" title="Latest entries" icon={<NotebookPen className="h-4 w-4" />}
                  action={<Link href="/guide/logbook" className={footLink}>All logbooks <ArrowRight className="h-3.5 w-3.5" /></Link>}>
                  {logs.length ? <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[19px] before:top-2 before:w-px before:bg-border">
                    {logs.slice(0, 5).map((log) => <li key={log.id} className="relative flex gap-3">
                      <Link href={`/guide/students/${log.learner.id}`} className="relative z-10 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open ${log.learner.name}`}><Avatar name={log.learner.name} /></Link>
                      <div className="min-w-0 flex-1 rounded-xl bg-background/70 p-3">
                        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs"><span className="font-bold text-primary">{log.learner.name}</span><span className="text-muted-foreground">{ago(log.date)} · {formatHours(log.hours)} h</span></p>
                        <p className="mt-1 line-clamp-2 text-sm text-foreground">{log.activity}</p>
                        <p className="mt-1 truncate text-[11px] text-muted-foreground">{log.courseTitle}</p>
                      </div>
                    </li>)}
                  </ol> : <p className="rounded-xl bg-secondary/50 p-4 text-sm text-muted-foreground">No logbook entries yet.</p>}
                </Panel>
                <Panel kicker="Last 7 days" title="This week" icon={<Clock3 className="h-4 w-4" />}>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    {[['Hours', formatHours(weekHours)], ['Entries', weekEntries.length], ['Active', `${weekLearners}/${summaries.length}`]].map(([k, v]) => <div key={k as string} className="rounded-xl bg-secondary/60 px-2 py-2.5"><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt><dd className="font-display text-lg font-black tabular-nums text-primary">{v}</dd></div>)}
                  </dl>
                  {weekHours ? <div className="mt-4 h-48 w-full" role="img" aria-label={`Hours logged each day: ${weekDays.map((d) => `${d.label} ${d.hours} hours`).join('; ')}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={weekDays} margin={{ top: 8, right: 0, bottom: 0, left: -24 }} barCategoryGap="24%">
                        <CartesianGrid vertical={false} stroke={CHART.grid} />
                        <XAxis dataKey="label" tick={{ fill: CHART.ink, fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fill: CHART.ink, fontSize: 10 }} axisLine={false} tickLine={false} />
                        <Tooltip cursor={{ fill: 'hsl(var(--secondary) / .5)' }} content={({ active, payload }) => {
                          const d = active ? (payload?.[0]?.payload as (typeof weekDays)[number] | undefined) : undefined;
                          return d ? <ChartTip><p className="font-bold text-primary">{d.label}, {d.date}</p><p>{formatHours(d.hours)} hours · {plural(d.learners, 'learner')}</p></ChartTip> : null;
                        }} />
                        <Bar dataKey="hours" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div> : <p className="mt-4 rounded-xl bg-secondary/50 p-4 text-center text-sm text-muted-foreground">No hours logged in the last 7 days.</p>}
                </Panel>
              </div>
            </section>
            {(projects.isError || threadsQuery.isError) && <p className="text-xs text-muted-foreground" role="status">Some project or mentorship details could not be loaded, so those lists may be incomplete.</p>}
          </>}
  </div>;
}

export function GuideLearningReportPage() {
  const { learnerId = '', reportId = '' } = useParams<{ learnerId: string; reportId: string }>();
  useTitle('Guide learning report');
  const { user, isLoading: authLoading } = useAuth();
  const q = useGetGuideLearningReport(learnerId, reportId, { query: { enabled: !!user?.isGuide && !!learnerId && !!reportId, queryKey: getGetGuideLearningReportQueryKey(learnerId, reportId) } });
  if (authLoading) return <div className="mx-auto max-w-4xl p-4 sm:p-8"><PageSkeleton /></div>;
  if (!user) return <AccessState title="Sign in to open this report" message="Only guide accounts can use audited report access." />;
  if (!user.isGuide) return <AccessState title="Guide access required" message="This report is only available to an authorised guide." />;
  return <main className="mx-auto max-w-4xl space-y-5 p-4 pb-24 sm:p-8">
    <Link href="/guide" className="inline-flex min-h-11 items-center text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-guide"><ArrowLeft className="mr-2 h-4 w-4" />Guide dashboard</Link>
    {q.isLoading ? <PageSkeleton /> : q.isError || !q.data ? <ErrorPanel title="We could not open this report" message={errMsg(q.error)} onRetry={() => q.refetch()} /> : <>
      <ReportHeading report={q.data} kicker="Learner report" />
      <aside className="flex gap-3 rounded-xl border-l-4 border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft))] p-4 text-sm" data-testid="notice-audited-guide-report"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[hsl(var(--ledger))]" /><p><strong>Audited guide access.</strong> Opening this report is recorded. Use it to support the learner, not to rank or label them.</p></aside>
      <ReportView report={q.data} audience="guide" />
    </>}
  </main>;
}
