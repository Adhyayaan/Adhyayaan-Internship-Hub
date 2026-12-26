import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { Coach, CoachMark, CoachToggle } from '@/components/app/coach';
import type { CoachMove } from '@/components/app/coach-prompt';
import type { Dashboard as DashboardData, Enrollment } from '@workspace/api-client-react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock, FolderOpen, RotateCw, TrendingUp, UserRound } from 'lucide-react';
import {
  getListLogsQueryKey, getListPracticeQueryKey, useGetDashboard, useListLogs, useListPractice, useListStudentProjectAssignments,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorPanel } from '@/components/app/bits';
import { formatHours, formatIndiaDate, ordinal, progressOf, statusLabel, useTitle } from '@/lib/app';
import { lifeStageLabel } from '@/lib/life-stage';
import { BlockError, Delta, EmptyBlock, KpiCard, KpiSkeleton, Panel, Segmented, Sparkline, TargetBar } from '@/components/dashboard/parts';
import { PaceChart, PeriodHoursChart, PlanDonut } from '@/components/dashboard/charts';
import { WelcomeBanner } from '@/components/dashboard/welcome';
import { StudyBookFeature } from '@/components/dashboard/study-feature';
import { LearnedTodayBanner } from '@/components/dashboard/learned-today-banner';
import { ProfileNudge } from '@/components/learning-profile/nudge';
import { CourseMatches } from '@/components/learning-profile/course-matches';
import { ActivityHeatmap, AssignmentList, ConceptList, ModuleScheduleTable, RecommendationList } from '@/components/dashboard/insights';
import {
  activeDaysBetween, conceptAccuracy, moduleRows, type ModuleRow, cumulativeVsPace, daysBetween, hoursBetween, indiaToday, pctChange, periodBuckets, periodFor, planComposition,
  practiceMeanBetween, practiceTrend, scoredAttempts, toDateKey, type LogPoint, type Period, type RangeKey, type ScoredAttempt,
} from '@/components/dashboard/metrics';

const RANGES: { value: RangeKey; label: string; long: string }[] = [
  { value: '7d', label: '7D', long: 'last 7 days' },
  { value: '30d', label: '30D', long: 'last 30 days' },
  { value: '90d', label: '90D', long: 'last 90 days' },
  { value: 'all', label: 'Pathway', long: 'since the pathway started' },
];

export default function Dashboard() {
  useTitle('Today');
  const q = useGetDashboard();
  const d = q.data;
  // One selected pathway and one date range drive every number, chart and the coach.
  const [focus, setFocus] = useState<string>('');
  const [range, setRange] = useState<RangeKey>('30d');
  const today = indiaToday();
  const e = d ? d.enrollments.find((x) => x.id === focus) ?? d.enrollments[0] : undefined;
  const period = periodFor(range, today, e ? toDateKey(e.pacing.startDate) : today);
  const rows = useMemo(() => (e ? moduleRows(e, today) : []), [e, today]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <Header d={d} e={e} rows={rows} loading={q.isLoading} today={today} range={range} onRange={setRange} onFocus={setFocus} />
      {q.isLoading ? (
        <div className="space-y-4"><KpiSkeleton /><Skeleton className="h-[360px] rounded-lg bg-secondary" /></div>
      ) : q.error || !d ? (
        <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Body d={d} e={e} rows={rows} today={today} period={period} />
      )}
    </div>
  );
}

function Header({ d, e, rows, loading, today, range, onRange, onFocus }: { d?: DashboardData; e?: Enrollment; rows: ModuleRow[]; loading: boolean; today: string; range: RangeKey; onRange: (r: RangeKey) => void; onFocus: (id: string) => void }) {
  const firstName = d?.user?.name.trim().split(/\s+/)[0] || null;
  const target = e ? toDateKey(e.pacing.targetDate) : '';
  const daysLeft = target ? daysBetween(today, target) : null;
  const daysIn = e ? daysBetween(toDateKey(e.pacing.startDate), today) : null;
  const week = e && daysIn !== null ? Math.min(e.pacing.durationWeeks, Math.max(1, Math.floor(daysIn / 7) + 1)) : null;
  const many = (d?.enrollments.length ?? 0) > 1;
  const upNext = rows.find((r) => r.next);
  // The study book sits beside the greeting; while the dashboard loads, a placeholder keeps the row from jumping.
  const study = e
    ? <StudyBookFeature courseId={e.course.id} courseTitle={e.course.title} upNext={upNext ? `Module ${upNext.n} · ${upNext.title}` : undefined} />
    : loading ? <Skeleton className="min-h-[200px] rounded-2xl bg-secondary" /> : null;

  return (
    <header className="space-y-4" data-testid="section-today-header">
      <div className={`grid gap-4 ${study ? 'today-top-split lg:grid-cols-2' : ''}`}>
        <WelcomeBanner firstName={firstName} week={week} weeks={e ? e.pacing.durationWeeks : null} daysLeft={e && e.pacing.status !== 'complete' ? daysLeft : null} />
        {study}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {e ? (
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground" data-testid="progress-pathway">
            <span className="font-semibold text-primary">{e.course.title}</span>
            <span aria-hidden>·</span><span>{e.hours}-hour pathway</span>
            <span aria-hidden>·</span><span>{statusLabel(e.status)}</span>
            {target && <><span aria-hidden>·</span><span className="tabular-nums">Target {formatIndiaDate(target, true)}</span></>}
          </p>
        ) : <span />}
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          {e && <Segmented<RangeKey> value={range} onChange={onRange} label="Date range" testId="range-dashboard" options={RANGES.map(({ value, label }) => ({ value, label }))} />}
          {many && e && (
            <Select value={e.id} onValueChange={onFocus}>
              <SelectTrigger className="h-9 w-full min-w-0 bg-white sm:w-56" aria-label="Pathway to show" data-testid="select-pathway"><SelectValue /></SelectTrigger>
              <SelectContent>{d!.enrollments.map((x) => <SelectItem key={x.id} value={x.id} data-testid={`button-progress-focus-${x.id}`}>{x.course.title}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <div className="ml-auto flex gap-2 lg:ml-0">
            <Button asChild size="sm" className="h-9 border border-accent/30 bg-accent/10 text-[hsl(12_78%_36%)] shadow-none hover:border-accent/45 hover:bg-accent/15" data-testid="button-hero-log"><Link href="/logbook">Log hours</Link></Button>
          </div>
        </div>
      </div>
    </header>
  );
}

const rangeLong = (p: Period) => RANGES.find((r) => r.value === p.key)!.long;

/** Learning-profile and Reels prompts side by side; each hides itself when it has nothing to say, and the other takes the full width. */
function Prompts({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 empty:hidden lg:flex-row [&>*]:min-w-0 lg:[&>*]:flex-1" data-testid="section-today-prompts">{children}</div>;
}

function Body({ d, e, rows, today, period }: { d: DashboardData; e?: Enrollment; rows: ModuleRow[]; today: string; period: Period }) {
  const signedIn = !!d.user;
  const logsQ = useListLogs({ query: { enabled: signedIn, queryKey: getListLogsQueryKey() } });
  const practiceQ = useListPractice({ query: { enabled: signedIn && !!e, queryKey: getListPracticeQueryKey() } });
  const projectsQ = useListStudentProjectAssignments({ query: { enabled: signedIn && !!e } });
  const logs: LogPoint[] = logsQ.data ?? [];
  const [coachOpen, setCoachOpen] = useState(false);
  const scored = useMemo(() => (e ? scoredAttempts((practiceQ.data ?? []) as ScoredAttempt[], e.course.id) : []), [practiceQ.data, e]);
  const many = d.enrollments.length > 1;
  const link = (href: string, text: string, testId?: string) => <Link href={href} className="text-sm font-medium text-accent hover:underline" data-testid={testId}>{text}</Link>;

  const assessment = d.user ? <ProfileNudge /> : null;

  if (!e) {
    return (
      <>
        {/* With no internship yet, choosing one is the next step, so the profile-based suggestions lead. */}
        <Prompts>{assessment}{d.user && <LearnedTodayBanner />}</Prompts>
        {d.user ? <CourseMatches /> : (
          <Panel title="No pathway yet" sub="Join an internship to track module progress, practical hours and your study schedule here." testId="section-progress">
            <Button asChild className="min-h-11" data-testid="button-progress-explore"><Link href="/explore">Explore internships</Link></Button>
          </Panel>
        )}
        {d.user && <NextStepCard e={undefined} open={coachOpen} onToggle={() => setCoachOpen((o) => !o)} today={today} />}
        {d.user && coachOpen && <CoachWizard d={d} e={undefined} onClose={() => setCoachOpen(false)} />}
        {!d.user && d.recommendations.length > 0 && <Panel title="Worth a look" aside={link('/explore', 'All internships', 'link-explore-more')}><RecommendationList courses={d.recommendations} /></Panel>}
      </>
    );
  }

  const logsBlock = (node: ReactNode, h: string) => logsQ.isLoading ? <Skeleton className={`${h} rounded-lg bg-secondary`} /> : logsQ.isError ? <BlockError what="your work logs" onRetry={() => logsQ.refetch()} /> : node;

  return (
    <>
      <section aria-label="Key numbers" data-testid="section-progress">
        <Kpis e={e} logs={logs} logsState={logsQ} scored={scored} practiceLoading={practiceQ.isLoading} today={today} period={period} />
      </section>
      <Prompts>{assessment}{d.user && <LearnedTodayBanner />}</Prompts>

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8" title="Practical hours vs. plan" sub={`Cumulative hours logged against the pace needed for ${e.hours} h by ${formatIndiaDate(toDateKey(e.pacing.targetDate), true)}`} testId="section-pace" labelledBy="pace-heading">
          {logsBlock(<PaceChart points={cumulativeVsPace(logs, e.id, toDateKey(e.pacing.startDate), e.pacing.durationWeeks, e.hours, today)} today={today} totalHours={e.hours} courseTitle={e.course.title} period={period} />, 'h-[300px]')}
        </Panel>
        <div className="grid gap-4 lg:col-span-4">
          {d.user && <NextStepCard e={e} open={coachOpen} onToggle={() => setCoachOpen((o) => !o)} today={today} />}
          <Panel title="Plan composition" sub="Planned hours by module status" testId="section-plan" labelledBy="plan-heading">
            {rows.length ? <PlanDonut slices={planComposition(rows)} totalHours={rows.reduce((s, r) => s + r.hours, 0)} /> : <EmptyBlock>No module schedule yet.</EmptyBlock>}
          </Panel>
        </div>
      </div>

      {d.user && coachOpen && <CoachWizard d={d} e={e} onClose={() => setCoachOpen(false)} />}

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8" title={period.days <= 31 ? 'Hours per day' : 'Hours per week'} sub={`${many ? 'All pathways' : e.course.title} · ${rangeLong(period)}`} testId="section-weekly" labelledBy="weekly-heading">
          {logsBlock(<PeriodHoursChart logs={logs} period={period} focusId={e.id} planPerDay={e.hours / (e.pacing.durationWeeks * 7)} hasOthers={many} />, 'h-[240px]')}
        </Panel>
        <Panel className="lg:col-span-4" title="Logging consistency" sub={`${many ? 'All pathways · ' : ''}last 12 weeks`} testId="section-activity" labelledBy="activity-heading" aside={link('/logbook', 'Logbook', 'link-logbook')}>
          {logsBlock(<ActivityHeatmap logs={logs} today={today} />, 'h-[240px]')}
        </Panel>
      </div>

      <Panel title="Module schedule" sub={`${rows.length} modules · planned window and status`} testId="section-modules" labelledBy="modules-heading" aside={link('/my-learning', 'My learning', 'link-all-learning')}>
        <ModuleScheduleTable rows={rows} />
      </Panel>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel className="flex flex-col" title="Practice by concept" sub="Accuracy, weakest first" testId="section-concepts" labelledBy="concepts-heading" aside={link('/practice', 'Practice')}>
          {practiceQ.isLoading ? <Skeleton className="h-40 rounded-lg bg-secondary" />
            : practiceQ.isError ? <BlockError what="practice results" onRetry={() => practiceQ.refetch()} />
              : (() => {
                const concepts = conceptAccuracy(scored);
                return concepts.length ? <ConceptList concepts={concepts} /> : <EmptyBlock action={<Button asChild size="sm" variant="outline"><Link href="/practice">Start a practice check</Link></Button>}>Finish a practice check to see which concepts need more work.</EmptyBlock>;
              })()}
        </Panel>
        <Panel className="flex flex-col" title="Project briefs" sub="Assigned by your guide" testId="section-assignments" labelledBy="assignments-heading" aside={link('/projects', 'Projects')}>
          {projectsQ.isLoading ? <Skeleton className="h-24 rounded-lg bg-secondary" />
            : projectsQ.isError ? <BlockError what="project briefs" onRetry={() => projectsQ.refetch()} />
              : projectsQ.data?.length ? <AssignmentList items={projectsQ.data} today={today} showCourse={many} />
                : <EmptyBlock compact icon={<FolderOpen className="h-5 w-5" strokeWidth={1.6} />}>No project briefs from your guide yet.</EmptyBlock>}
        </Panel>
        {d.recommendations.length > 0 && (
          <Panel className="flex flex-col" title="Worth a look" aside={link('/explore', 'All internships', 'link-explore-more')}>
            <RecommendationList courses={d.recommendations} limit={3} fill />
          </Panel>
        )}
      </div>
    </>
  );
}

const paceIcon = { behind: AlertTriangle, ahead: TrendingUp, complete: CheckCircle2, on_track: Clock } as const;

/** Change badge for a period comparison: percentage when there is a baseline, nothing otherwise. */
function PeriodDelta({ current, previous, unit }: { current: number; previous: number | null; unit: string }) {
  const change = pctChange(current, previous);
  if (change === null) return null;
  return <Delta value={change} text={`${change > 0 ? '+' : ''}${change}%`} label={`${Math.abs(change)}% ${change >= 0 ? 'more' : 'fewer'} ${unit} than the previous period`} />;
}

function Kpis({ e, logs, logsState, scored, practiceLoading, today, period }: {
  e: Enrollment; logs: LogPoint[]; logsState: { isLoading: boolean; isError: boolean }; scored: ScoredAttempt[]; practiceLoading: boolean; today: string; period: Period;
}) {
  const pace = e.pacing;
  const p = progressOf(e);
  const target = toDateKey(pace.targetDate);
  const daysLeft = target ? daysBetween(today, target) : null;
  const hoursLeft = Math.max(0, e.hours - e.loggedHours);
  const weeksLeft = daysLeft !== null && daysLeft > 0 ? Math.ceil(daysLeft / 7) : 0;
  const perWeek = weeksLeft > 0 ? Math.ceil(hoursLeft / weeksLeft) : null;
  const planDiff = pace.completedPercent - pace.expectedPercent;
  const PaceIcon = paceIcon[pace.status as keyof typeof paceIcon] ?? Clock;
  const paceDays = pace.status === 'behind' || pace.status === 'ahead' ? Math.max(1, Math.round(Math.abs(pace.deltaDays))) : null;
  const logsReady = !logsState.isLoading && !logsState.isError;
  const prevLabel = period.prevFrom ? `previous ${period.days} days` : null;

  const cumulative = useMemo(() => cumulativeVsPace(logs, e.id, toDateKey(pace.startDate), pace.durationWeeks, e.hours, today).flatMap((pt) => (pt.actual === null ? [] : [pt.actual])), [logs, e.id, pace.startDate, pace.durationWeeks, e.hours, today]);
  const hoursNow = hoursBetween(logs, period.from, period.to, e.id);
  const hoursPrev = period.prevFrom && period.prevTo ? hoursBetween(logs, period.prevFrom, period.prevTo, e.id) : null;
  const daysNow = activeDaysBetween(logs, period.from, period.to, e.id);
  const daysPrev = period.prevFrom && period.prevTo ? activeDaysBetween(logs, period.prevFrom, period.prevTo, e.id) : null;
  const bars = useMemo(() => periodBuckets(logs, period, e.id).buckets.map((b) => b.focus), [logs, period, e.id]);
  const practiceNow = practiceMeanBetween(scored, period.from, period.to);
  const practicePrev = practiceMeanBetween(scored, period.prevFrom, period.prevTo);
  const practiceDiff = practiceNow && practicePrev ? practiceNow.mean - practicePrev.mean : null;
  const trend = practiceTrend(scored);
  const waiting = (v: string) => (logsState.isLoading ? '…' : logsState.isError ? '—' : v);

  const cards = [
    <KpiCard key="progress" testId="metric-course-progress" label="Course progress" value={`${pace.completedPercent}%`}
      delta={<Delta value={planDiff} text={`${planDiff > 0 ? '+' : ''}${planDiff} pts`} label={`${Math.abs(planDiff)} percentage points ${planDiff >= 0 ? 'ahead of' : 'behind'} the plan`} />}
      context={`vs plan ${pace.expectedPercent}% · ${p.done}/${p.mods.length} modules`}
      visual={<TargetBar value={pace.completedPercent} marker={pace.expectedPercent} label={`You have done ${pace.completedPercent}%. The plan expects ${pace.expectedPercent}% by today.`} />} />,
    <KpiCard key="hours" testId="metric-hours" label="Practical hours" value={formatHours(e.loggedHours)} unit={`/ ${e.hours} h`}
      context={hoursLeft === 0 ? 'All required hours logged' : perWeek ? <>Need <strong className="font-semibold text-foreground">{perWeek} h/wk</strong> to finish</> : `${formatHours(hoursLeft)} h still to log`}
      visual={cumulative.length >= 2 ? <Sparkline values={cumulative} label={`Cumulative hours logged since the start: now ${formatHours(e.loggedHours)} of ${e.hours}`} /> : <TargetBar value={p.hourPct} label={`${formatHours(e.loggedHours)} of ${e.hours} hours logged`} />} />,
    <KpiCard key="schedule" testId="metric-schedule" label="Study schedule"
      value={<span className="inline-flex items-center gap-1.5"><PaceIcon aria-hidden className="h-5 w-5 shrink-0" />{paceDays === null ? (pace.status === 'complete' ? 'Done' : 'On track') : paceDays}</span>}
      unit={paceDays === null ? undefined : `${paceDays === 1 ? 'day' : 'days'} ${pace.status === 'behind' ? 'behind' : 'ahead'}`}
      valueClass={pace.status === 'behind' ? 'text-[hsl(12_70%_40%)]' : pace.status === 'ahead' || pace.status === 'complete' ? 'text-[hsl(var(--ledger))]' : 'text-primary'}
      context={pace.cohortPercentile !== null ? <span data-testid="progress-cohort">{ordinal(pace.cohortPercentile)} percentile in start-day group</span> : `${formatHours(pace.completedHours)} h of modules done vs ${formatHours(pace.expectedHours)} h planned`} />,
    <KpiCard key="period-hours" testId="metric-week" label="Hours logged" value={waiting(formatHours(hoursNow))} unit={logsReady ? 'h' : undefined}
      delta={logsReady ? <PeriodDelta current={hoursNow} previous={hoursPrev} unit="hours" /> : undefined}
      context={!logsReady ? (logsState.isError ? 'Logs unavailable' : 'Loading logs') : prevLabel && hoursPrev !== null ? `vs ${formatHours(hoursPrev)} h ${prevLabel}` : `${formatHours(Math.round((hoursNow / period.days) * 10) / 10)} h/day average`}
      visual={logsReady ? <Sparkline variant="bars" values={bars} label={`Hours logged per ${period.days <= 31 ? 'day' : 'week'} in this period: ${bars.map((h) => formatHours(h)).join(', ')}`} /> : undefined} />,
    <KpiCard key="active-days" testId="metric-active-days" label="Active days" value={waiting(String(daysNow))} unit={logsReady ? `/ ${period.days}` : undefined}
      delta={logsReady ? <PeriodDelta current={daysNow} previous={daysPrev} unit="active days" /> : undefined}
      context={!logsReady ? '' : prevLabel && daysPrev !== null ? `vs ${daysPrev} ${prevLabel}` : `${Math.round((daysNow / period.days) * 100)}% of days with a log`}
      visual={logsReady ? <TargetBar value={(daysNow / period.days) * 100} label={`${daysNow} of ${period.days} days had a work log`} /> : undefined} />,
    <KpiCard key="practice" testId="metric-practice" label="Practice score"
      value={practiceLoading ? '…' : practiceNow ? `${practiceNow.mean}%` : '—'}
      unit={practiceNow ? `${practiceNow.count} ${practiceNow.count === 1 ? 'check' : 'checks'}` : undefined}
      delta={practiceDiff !== null ? <Delta value={practiceDiff} text={`${practiceDiff > 0 ? '+' : ''}${practiceDiff} pts`} label={`${Math.abs(practiceDiff)} points ${practiceDiff >= 0 ? 'higher' : 'lower'} than the previous period`} /> : undefined}
      context={practiceLoading ? 'Loading practice' : !practiceNow ? (trend.count ? 'No checks in this period' : <Link href="/practice" className="text-accent hover:underline">No scored practice yet</Link>) : practicePrev ? `vs ${practicePrev.mean}% ${prevLabel}` : 'No checks in the previous period'}
      visual={trend.series.length >= 2 ? <Sparkline values={trend.series} label={`Scores of the last ${trend.series.length} practice checks: ${trend.series.join('%, ')}%`} /> : undefined} />,
  ];

  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{cards.map((c, i) => <div key={i} className="flex min-w-0 [&>*]:flex-1">{c}</div>)}</div>;
}

type NextMove = CoachMove & { hint: string };
type WizardStep = 1 | 2;

const NEXT_MOVES: NextMove[] = [
  { id: 'plan', level: 'Plan', label: 'Plan my next 5 hours', hint: 'Small blocks starting from your next unfinished module, each ending with a self-check.', request: 'Using my actual progress, plan my next 5 hours as small concrete blocks, starting with the next unfinished module. Include one self-check at the end of each block.' },
  { id: 'gap', level: 'Analyse', label: 'Where am I falling behind?', hint: 'An honest look at modules against hours, and what to put first this week.', request: 'Compare my module progress with my logged hours and tell me honestly where the imbalance is and what to prioritise this week.' },
  { id: 'ready', level: 'Reflect', label: 'Am I ready for the project?', hint: 'What you should be able to explain before the final deliverable, with two questions for you.', request: 'Based on what is done and not done, what should I be able to explain before I start the final deliverable? Ask me two readiness questions.' },
];
const CHOOSE_MOVE: NextMove = { id: 'choose', level: 'Plan', label: 'Help me choose', hint: 'Two questions about your interests and time, then how to choose between internships.', request: 'I have not enrolled in any pathway yet. Ask me two questions about my interests and time, then suggest how to choose between internships for my discipline.' };
const OWN_ID = 'own';

function NextStepCard({ e, open, onToggle, today }: { e?: Enrollment; open: boolean; onToggle: () => void; today: string }) {
  const p = e ? progressOf(e) : null;
  const next = p && e ? p.mods.find((m) => !e.completedModules.includes(m.id)) : undefined;
  const sched = e && next ? e.pacing.moduleSchedule.find((m) => m.moduleId === next.id) : undefined;
  const index = e && next ? e.pacing.moduleSchedule.findIndex((m) => m.moduleId === next.id) + 1 : 0;
  const end = sched ? toDateKey(sched.endDate) : '';
  const left = end ? daysBetween(today, end) : null;
  return (
    <section className="min-w-0 rounded-lg border border-border bg-white p-4 sm:p-5" data-testid="section-next-step" aria-labelledby="next-step-heading">
      <p id="next-step-heading" className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><CoachMark className="h-4 w-4 text-accent" />Next step</p>
      <p className="mt-1.5 break-words text-base font-semibold leading-snug text-primary" data-testid="text-next-step">
        {!e ? 'Choose a first pathway that fits your discipline.' : next ? next.title : <>All modules done in {e.course.title}. Time for the project.</>}
      </p>
      {e && next && sched && (
        <dl className="mt-3 grid grid-cols-3 gap-2 border-y border-border/70 py-2.5 text-xs">
          <div className="min-w-0"><dt className="text-muted-foreground">Module</dt><dd className="font-semibold tabular-nums text-foreground">{index}/{p!.mods.length}</dd></div>
          <div className="min-w-0"><dt className="text-muted-foreground">Planned</dt><dd className="font-semibold tabular-nums text-foreground">{formatHours(sched.estimatedHours)} h</dd></div>
          <div className="min-w-0"><dt className="text-muted-foreground">Window ends</dt>
            <dd className={`font-semibold tabular-nums ${left !== null && left < 0 ? 'text-[hsl(12_70%_40%)]' : 'text-foreground'}`}>{formatIndiaDate(end)}{left !== null && left < 0 ? ' · late' : ''}</dd></div>
        </dl>
      )}
      {e?.assignedGuide && (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound aria-hidden className="h-3.5 w-3.5" />Guide <span className="font-medium text-foreground">{e.assignedGuide.name}</span>
          <Link href={`/mentorship/${e.id}`} className="ml-auto text-accent hover:underline">Message</Link></p>
      )}
      <div className="mt-3 grid gap-2">
        {e && next && <Button asChild size="sm" className="h-9 w-full" data-testid="button-next-study"><Link href={`/study/${e.course.id}`}>Continue module<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link></Button>}
        <CoachToggle open={open} onClick={onToggle} label="Plan it with the coach" testId="button-coach-next" size="sm" />
      </div>
    </section>
  );
}

function CoachWizard({ d, e, onClose }: { d: DashboardData; e?: Enrollment; onClose: () => void }) {
  const [step, setStep] = useState<WizardStep>(1);
  const [moveId, setMoveId] = useState<string>('');
  const [askKey, setAskKey] = useState(0);
  const p = e ? progressOf(e) : null;
  const remaining = p && e ? p.mods.filter((m) => !e.completedModules.includes(m.id)) : [];
  const scheduledHours = new Map(e?.pacing.moduleSchedule.map((item) => [item.moduleId, item.estimatedHours]) ?? []);
  const studentLine = `Student: ${[lifeStageLabel(d.user?.lifeStage ?? ''), d.user?.discipline, d.user?.college].filter(Boolean).join(', ')}`;
  const moves = e ? NEXT_MOVES : [CHOOSE_MOVE];
  const move = moves.find((m) => m.id === moveId);
  const own = moveId === OWN_ID;
  const ask = () => { if (!moveId) return; setAskKey((k) => k + 1); setStep(2); };
  const steps: { n: WizardStep; label: string; value?: string }[] = [
    { n: 1, label: 'Focus', value: own ? 'Your own question' : move?.label },
    { n: 2, label: 'Coach' },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-white" data-testid="wizard-next-step" aria-label="Plan with the coach">
      <ol className="flex items-stretch border-b border-border/70 px-2 sm:px-4" aria-label="Plan with the coach">
        {steps.map((s, i) => {
          const done = s.n < step;
          const current = s.n === step;
          const body = <>
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors ${current ? 'bg-primary text-primary-foreground ring-4 ring-primary/15' : done ? 'bg-[hsl(var(--ledger))] text-white' : 'bg-secondary text-muted-foreground ring-1 ring-border'}`}>
              {done ? <CheckCircle2 className="h-4 w-4" /> : s.n}
            </span>
            <span className="min-w-0 text-left">
              <span className={`block whitespace-nowrap text-[11px] font-bold uppercase tracking-wider ${current ? 'text-primary' : 'text-muted-foreground'}`}><span className="hidden sm:inline">Step {s.n} · </span>{s.label}</span>
              {s.value && (done || current) && s.n !== 2 && <span className="hidden truncate text-xs text-muted-foreground sm:block">{s.value}</span>}
            </span>
          </>;
          return (
            <li key={s.n} className="flex min-w-0 flex-1 items-center last:flex-none" aria-current={current ? 'step' : undefined}>
              {done
                ? <button type="button" onClick={() => setStep(s.n)} className="flex min-w-0 max-w-[16rem] shrink items-center gap-2.5 rounded-lg px-2 py-3 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`wizard-step-${s.n}`}>{body}</button>
                : <div className={`flex min-w-0 max-w-[16rem] shrink items-center gap-2.5 px-2 py-3 ${!current ? 'opacity-60' : ''}`} data-testid={`wizard-step-${s.n}`}>{body}</div>}
              {i < steps.length - 1 && <span aria-hidden className={`mx-1 h-px min-w-3 flex-1 ${done ? 'bg-[hsl(var(--ledger))]' : 'bg-border'}`} />}
            </li>
          );
        })}
      </ol>

      <div className="p-4 sm:p-5">
        {step === 1 && (
          <fieldset>
            <legend className="text-base font-semibold text-primary">What would help most right now?</legend>
            <p className="mt-0.5 text-sm text-muted-foreground">{e ? <>For <strong className="font-medium text-foreground">{e.course.title}</strong>. </> : null}Built from your real progress. It suggests; you decide and tick modules yourself.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="radiogroup" aria-label="What to ask the coach">
              {[...moves, { id: OWN_ID, level: 'Ask', label: 'I have my own question', hint: 'Write or say it in English, Bangla or Hindi on the next step.', request: '' } as NextMove].map((m) => {
                const on = m.id === moveId;
                return (
                  <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setMoveId(m.id)} data-testid={`wizard-move-${m.id}`}
                    className={`relative flex gap-3 rounded-lg border bg-white p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/40'}`}>
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary' : 'border-border'}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}</span>
                    <span className="min-w-0">
                      <span className="inline-flex rounded bg-primary/8 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary/70">{m.level}</span>
                      <span className="mt-1.5 block font-semibold text-primary">{m.label}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{m.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {step === 2 && (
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
              studentLine,
              `Internship: ${e.course.title} (${e.hours}-hour pathway, status ${statusLabel(e.status)})`,
              `Modules done ${p.done}/${p.mods.length}. Hours logged ${e.loggedHours}/${e.hours}.`,
              `Done: ${p.mods.filter((m) => e.completedModules.includes(m.id)).map((m) => m.title).join('; ') || 'none'}`,
              `Remaining: ${remaining.map((m) => `${m.title} (${scheduledHours.get(m.id) ?? 0}h planned)`).join('; ') || 'none'}`,
              `Deliverable: ${e.course.deliverable}`,
              `Other pathways: ${d.enrollments.filter((x) => x.id !== e.id).map((x) => x.course.title).join('; ') || 'none'}`,
            ].join('\n') : `${studentLine}. No enrollments yet.`}
            onClose={onClose}
            testId="coach-next"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-3 sm:px-5">
        {step > 1
          ? <Button type="button" variant="ghost" size="sm" onClick={() => setStep(1)} data-testid="wizard-back"><ArrowLeft className="mr-1.5 h-4 w-4" />Change focus</Button>
          : <span className="text-xs text-muted-foreground">Step {step} of 2</span>}
        {step === 1 && <Button type="button" size="sm" onClick={ask} disabled={!moveId} data-testid="wizard-ask">{own ? 'Write my question' : 'Ask the coach'}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>}
        {step === 2 && move && <Button type="button" size="sm" variant="outline" onClick={() => setAskKey((k) => k + 1)} data-testid="wizard-ask-again"><RotateCw className="mr-1.5 h-4 w-4" />Ask again</Button>}
      </div>
    </section>
  );
}
