import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import {
  Activity, ArrowLeft, ArrowRight, BookOpenCheck, Brain, CalendarClock, ChartNoAxesCombined, CircleAlert,
  Clock3, ExternalLink, FileText, FolderGit2, GraduationCap, Mail, MessagesSquare, NotebookPen, Search, ShieldCheck,
  Sparkles, Target, TrendingDown, TrendingUp, Users,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';
import {
  getGetGuideDashboardQueryKey, getListGuideProjectsQueryKey, getListMentorshipThreadsQueryKey,
  useGetGuideDashboard, useListGuideProjects, useListMentorshipThreads,
  type GuideCourseProgress,
} from '@workspace/api-client-react';
import { useAuth, errMsg, formatHours, ordinal, pacingLabel, useTitle } from '@/lib/app';
import { EmptyPanel, ErrorPanel, PageSkeleton, fmtDate } from '@/components/assessment/parts';
import {
  Avatar, ChartTip, CHART, DAY, Kpi, PACE, PaceChip, Panel, PlanBar, ago, average, dayKey, daysBetween, fromKey, pct, shortDay, startOfToday,
  summarise, weeklyHours, WEEKS, type Pace, type ProjectRow, type Summary,
} from '@/components/guide/insights';

/* ------------------------------------------------------------------ */
/* Cohort                                                              */
/* ------------------------------------------------------------------ */

function CohortPulse({ summaries, onSelect }: { summaries: Summary[]; onSelect: (id: string) => void }) {
  const withPathways = summaries.filter((s) => s.completion !== null);
  const avgCompletion = average(withPathways.map((s) => s.completion!));
  const avgExpected = average(withPathways.map((s) => s.expected!));
  const allLogs = summaries.flatMap((s) => s.logs);
  const weeks = weeklyHours(allLogs);
  const thisWeek = weeks.at(-1)!.hours;
  const lastWeek = weeks.at(-2)!.hours;
  const activeThisWeek = summaries.filter((s) => s.lastLog && daysBetween(fromKey(s.lastLog), startOfToday()) < 7).length;
  const scores = summaries.flatMap((s) => s.projectScores);
  const assigned = summaries.reduce((n, s) => n + s.projects.length, 0);
  const submitted = summaries.reduce((n, s) => n + s.projects.filter((p) => p.target.latestSubmission).length, 0);
  const attention = summaries.filter((s) => s.flags.length).length;
  const points = summaries.flatMap((s) => s.learner.courses.map((c) => ({
    id: s.learner.id, name: s.learner.name, course: c.courseTitle,
    x: c.pacing.expectedPercent, y: c.pacing.completedPercent, status: c.pacing.status as Pace,
  })));
  const series = (['behind', 'on_track', 'ahead', 'complete'] as Pace[]).map((status) => ({ status, data: points.filter((p) => p.status === status) })).filter((s) => s.data.length);

  return (
    <section aria-labelledby="cohort-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">01 / Cohort pulse</p>
          <h2 id="cohort-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">How your learners are moving</h2>
        </div>
        <p className="text-xs text-muted-foreground">Signals for support, not a ranking.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi tone="navy" icon={<Users className="h-4 w-4" />} label="Assigned learners" value={summaries.length} detail={`${summaries.reduce((n, s) => n + s.learner.courses.length, 0)} pathways`} />
        <Kpi tone="teal" icon={<Target className="h-4 w-4" />} label="Average completion" value={pct(avgCompletion)} detail={avgExpected === null ? 'No pathways yet' : `${Math.round(avgExpected)}% expected by now`} />
        <Kpi tone="turmeric" icon={<Activity className="h-4 w-4" />} label="Hours this week" value={formatHours(thisWeek)}
          detail={<span className="inline-flex items-center gap-1">{thisWeek >= lastWeek ? <TrendingUp className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" /> : <TrendingDown className="h-3.5 w-3.5 text-accent" />}{formatHours(lastWeek)} last week · {activeThisWeek} active</span>} />
        <Kpi tone="navy" icon={<FolderGit2 className="h-4 w-4" />} label="Project reviews" value={scores.length ? `${Math.round(average(scores)!)}` : '—'} detail={assigned ? `avg AI score · ${submitted}/${assigned} submitted` : 'No projects assigned'} />
        <div className="col-span-2 lg:col-span-1"><Kpi tone="coral" icon={<CircleAlert className="h-4 w-4" />} label="Need a check-in" value={attention} detail={attention ? 'see flags in the roster' : 'nothing flagged'} /></div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel kicker="Each dot is one pathway" title="Pace map" icon={<ChartNoAxesCombined className="h-4 w-4" />}>
          {points.length ? <>
            <div className="-mt-1 mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-foreground" aria-label="Legend">
              {series.map((s) => <span key={s.status} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: PACE[s.status].color }} aria-hidden />{PACE[s.status].label} · {s.data.length}</span>)}
            </div>
            <div className="h-64 w-full" role="img" aria-label={`Completion against expected progress for ${points.length} pathways. Dots above the diagonal are ahead of plan, below are behind.`}>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: -8 }}>
                  <CartesianGrid stroke={CHART.grid} strokeDasharray="0" />
                  <XAxis type="number" dataKey="x" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: CHART.ink, fontSize: 11 }} axisLine={false} tickLine={false}
                    label={{ value: 'Expected by now', position: 'insideBottom', offset: -10, fill: CHART.ink, fontSize: 11 }} />
                  <YAxis type="number" dataKey="y" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: CHART.ink, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <ZAxis range={[90, 90]} />
                  <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 100, y: 100 }]} stroke="hsl(var(--primary))" strokeOpacity={0.35} strokeDasharray="4 4" />
                  <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ active, payload }) => {
                    const p = active ? (payload?.[0]?.payload as (typeof points)[number] | undefined) : undefined;
                    return p ? <ChartTip><p className="font-bold text-primary">{p.name}</p><p className="text-muted-foreground">{p.course}</p><p className="mt-1 font-semibold">{p.y}% complete · {p.x}% expected</p><p className="text-muted-foreground">{PACE[p.status].label} · click to open</p></ChartTip> : null;
                  }} />
                  {series.map((s) => <Scatter key={s.status} name={PACE[s.status].label} data={s.data} fill={PACE[s.status].color} stroke="hsl(var(--card))" strokeWidth={2}
                    onClick={(d: { id?: string; payload?: { id: string } }) => { const id = d.payload?.id ?? d.id; if (id) onSelect(id); }} className="cursor-pointer" isAnimationActive={false} />)}
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">Above the dashed line: ahead of the course plan. Below: behind it.</p>
          </> : <p className="py-10 text-center text-sm text-muted-foreground">No pathway progress yet.</p>}
        </Panel>

        <Panel kicker={`Last ${WEEKS} weeks`} title="Logged practical hours" icon={<Activity className="h-4 w-4" />}>
          <div className="h-64 w-full" role="img" aria-label={`Hours logged by all learners per week: ${weeks.map((w) => `week of ${w.label}, ${w.hours} hours`).join('; ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 16, right: 4, bottom: 0, left: -18 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={{ fill: CHART.ink, fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
                <YAxis allowDecimals={false} tick={{ fill: CHART.ink, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'hsl(var(--secondary) / .5)' }} content={({ active, payload }) => {
                  const w = active ? (payload?.[0]?.payload as (typeof weeks)[number] | undefined) : undefined;
                  return w ? <ChartTip><p className="font-bold text-primary">Week of {w.label}</p><p>{formatHours(w.hours)} hours logged</p></ChartTip> : null;
                }} />
                <Bar dataKey="hours" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Roster                                                              */
/* ------------------------------------------------------------------ */

type Filter = 'all' | 'attention' | 'behind' | 'quiet';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'attention', label: 'Needs check-in' },
  { id: 'behind', label: 'Behind plan' },
  { id: 'quiet', label: 'Quiet 7+ days' },
];

function Roster({ summaries, selectedId, onSelect, className = '' }: { summaries: Summary[]; selectedId: string | null; onSelect: (id: string) => void; className?: string }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const counts: Record<Filter, number> = {
    all: summaries.length,
    attention: summaries.filter((s) => s.flags.length).length,
    behind: summaries.filter((s) => s.pace === 'behind').length,
    quiet: summaries.filter((s) => s.flags.some((f) => f.key === 'quiet')).length,
  };
  const needle = search.trim().toLowerCase();
  const visible = summaries.filter((s) => {
    if (filter === 'attention' && !s.flags.length) return false;
    if (filter === 'behind' && s.pace !== 'behind') return false;
    if (filter === 'quiet' && !s.flags.some((f) => f.key === 'quiet')) return false;
    if (!needle) return true;
    const { learner } = s;
    return [learner.name, learner.email, learner.college, learner.discipline, ...learner.courses.map((c) => c.courseTitle)].some((v) => v.toLowerCase().includes(needle));
  });
  return (
    <aside className={`min-w-0 rounded-2xl border border-border bg-card lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-hidden ${className}`} aria-label="Learner roster">
      <div className="space-y-3 border-b border-border p-4">
        <div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold text-primary">Learners</h2><span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-primary">{summaries.length}</span></div>
        <label className="relative block"><span className="sr-only">Search learners</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, college or pathway" className="h-10 w-full rounded-full border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="input-students-search" />
        </label>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filter learners">
          {FILTERS.map((f) => <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
            className={`min-h-8 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${filter === f.id ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-secondary/70'}`}
            data-testid={`filter-${f.id}`}>{f.label} · {counts[f.id]}</button>)}
        </div>
      </div>
      <ul className="divide-y divide-border overflow-y-auto overscroll-contain lg:max-h-[calc(100dvh-13.5rem)]">
        {visible.length ? visible.map((s) => {
          const selected = s.learner.id === selectedId;
          return (
            <li key={s.learner.id}>
              <button type="button" onClick={() => onSelect(s.learner.id)} aria-current={selected ? 'true' : undefined}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${selected ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary/50'}`}
                data-testid={`roster-${s.learner.id}`}>
                <Avatar name={s.learner.name} selected={selected} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold">{s.learner.name}</span>
                    {s.flags.length > 0 && <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 text-[10px] font-bold ${selected ? 'bg-accent text-accent-foreground' : 'bg-accent/10 text-accent'}`} title={s.flags.map((f) => f.label).join('\n')}><CircleAlert className="h-3 w-3" aria-hidden />{s.flags.length}<span className="sr-only"> flags</span></span>}
                  </span>
                  <span className={`block truncate text-xs ${selected ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>{s.learner.courses.map((c) => c.courseTitle).join(' · ') || 'No pathway yet'}</span>
                  <span className="mt-2 flex items-center gap-2">
                    <span className="flex-1"><PlanBar completion={s.completion} expected={s.expected} size="sm" /></span>
                    <span className="w-9 text-right text-[11px] font-bold tabular-nums">{pct(s.completion)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        }) : <li className="px-4 py-8 text-center text-sm text-muted-foreground">No learners match.</li>}
      </ul>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Student detail                                                      */
/* ------------------------------------------------------------------ */

const HEAT_WEEKS = 12;
/** Twelve weeks of logbook days, Monday rows first, oldest week on the left. */
function ActivityHeatmap({ logs }: { logs: { date: string; hours: number }[] }) {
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

function streaks(logs: { date: string }[]) {
  const days = [...new Set(logs.map((l) => l.date.slice(0, 10)))].sort();
  let longest = 0; let run = 0; let prev: Date | null = null;
  for (const key of days) {
    const d = fromKey(key);
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { activeDays: days.length, longest };
}

/** Modules as a track: filled for completed, a marker for where the plan expects the learner to be. */
function ModuleTrack({ course }: { course: GuideCourseProgress }) {
  const today = startOfToday();
  const modules = course.pacing.moduleSchedule;
  const expectedDone = modules.filter((m) => fromKey(m.endDate) < today).length;
  if (!modules.length) return null;
  return (
    <div>
      <div className="flex gap-1" role="img" aria-label={`${course.completedModules} of ${modules.length} modules complete; ${expectedDone} expected by now.`}>
        {modules.map((m, i) => (
          <span key={m.moduleId} className={`relative h-3 flex-1 rounded-[3px] ${i < course.completedModules ? '' : 'bg-secondary'}`}
            style={i < course.completedModules ? { background: course.completedModules < expectedDone ? CHART.coral : CHART.teal } : undefined}
            title={`Module ${i + 1}: weeks ${m.startWeek}–${m.endWeek} (${fmtDate(m.startDate)} to ${fmtDate(m.endDate)})`}>
            {i === expectedDone - 1 && <span className="absolute -right-[3px] -top-1 h-5 w-[3px] rounded-full bg-primary ring-2 ring-card" aria-hidden />}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">{course.completedModules}/{modules.length} modules · {expectedDone} expected by now</p>
    </div>
  );
}

/** percent undefined: a plain count with no bar, for signals without a meaningful maximum. */
function safeLink(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? value : ''; } catch { return ''; }
}

/** The learner's own pathway write-up: project link, reflection and portfolio files. */
function PathwaySubmission({ course }: { course: GuideCourseProgress }) {
  const link = safeLink(course.projectUrl);
  const files = course.portfolioFiles;
  if (!link && !course.reflection && !files.length) return <p className="mt-3 text-[11px] text-muted-foreground">No project link, reflection or portfolio files yet.</p>;
  return (
    <details className="group mt-3 rounded-xl border border-border bg-card" data-testid={`pathway-submission-${course.enrollmentId}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2"><FileText className="h-4 w-4 text-[hsl(var(--ledger))]" />Reflection and portfolio{files.length ? ` · ${files.length} ${files.length === 1 ? 'file' : 'files'}` : ''}</span>
        <span className="text-xs text-[hsl(var(--ledger))] group-open:hidden">Show</span><span className="hidden text-xs text-[hsl(var(--ledger))] group-open:inline">Hide</span>
      </summary>
      <div className="space-y-3 border-t border-border p-3 text-sm">
        {link && <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-10 max-w-full items-center gap-2 break-all font-semibold text-primary underline underline-offset-4"><ExternalLink className="h-4 w-4 shrink-0" />Open project link</a>}
        {course.reflection && <div><p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Reflection</p><p className="mt-1 whitespace-pre-wrap leading-relaxed text-foreground">{course.reflection}</p></div>}
        {files.length > 0 && <ul className="space-y-1.5">{files.map((file) => <li key={file.id}><a href={file.downloadUrl} className="flex min-h-10 items-center gap-2 rounded-lg border border-border bg-background px-3 hover:bg-secondary" data-testid={`link-portfolio-file-${file.id}`}><FileText className="h-4 w-4 shrink-0 text-accent" /><span className="min-w-0 flex-1 truncate">{file.fileName}</span><span className="text-xs text-muted-foreground">{(file.size / 1048576).toFixed(file.size < 1048576 ? 2 : 1)} MB</span></a></li>)}</ul>}
      </div>
    </details>
  );
}

function SignalRow({ icon, label, value, percent, hint }: { icon: ReactNode; label: string; value: string; percent?: number | null; hint: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-semibold text-foreground">{icon}{label}</span>
        <span className="font-bold tabular-nums text-primary">{value}</span>
      </div>
      {percent !== undefined && <div className="h-2 rounded-full bg-secondary" aria-hidden><div className="h-full rounded-full" style={{ width: `${percent ?? 0}%`, background: CHART.navy }} /></div>}
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function projectState(row: ProjectRow) {
  const s = row.target.latestSubmission;
  if (!s) {
    const overdue = row.assignment.dueAt && new Date(row.assignment.dueAt).getTime() < Date.now();
    return overdue ? { label: 'Overdue', cls: 'bg-accent/10 text-accent' } : { label: 'Not submitted', cls: 'bg-secondary text-muted-foreground' };
  }
  if (s.evaluationStatus === 'pending') return { label: 'AI review running', cls: 'bg-[hsl(var(--turmeric)/.25)] text-primary' };
  if (s.evaluationStatus === 'failed') return { label: 'Review failed', cls: 'bg-accent/10 text-accent' };
  return { label: 'Reviewed', cls: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' };
}

function StudentDetail({ summary, onBack }: { summary: Summary; onBack: () => void }) {
  const { learner } = summary;
  const weeks = weeklyHours(summary.logs, 10);
  const { activeDays, longest } = streaks(summary.logs);
  const firstThread = summary.threads[0];
  const flagTone = { coral: 'border-accent/30 bg-accent/5 text-accent', turmeric: 'border-[hsl(var(--turmeric))]/50 bg-[hsl(var(--turmeric)/.12)] text-primary', navy: 'border-primary/20 bg-primary/5 text-primary' };
  const linkBtn = 'inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <article className="min-w-0 space-y-4" aria-labelledby="student-name" data-testid={`student-detail-${learner.id}`}>
      <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary lg:hidden" data-testid="button-back-roster"><ArrowLeft className="h-4 w-4" />All learners</button>

      <header className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="relative h-20 bg-primary sm:h-24" aria-hidden>
          <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(hsl(var(--turmeric)/.55)_1.2px,transparent_1.3px)] [background-size:18px_18px]" />
          <div className="absolute inset-x-0 bottom-0 flex h-1.5"><span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" /></div>
        </div>
        <div className="px-4 pb-5 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 items-end gap-4">
              <div className="-mt-10 sm:-mt-12"><Avatar name={learner.name} size="lg" /></div>
              <div className="min-w-0 pb-1">
                <h2 id="student-name" className="break-words font-display text-2xl font-black leading-tight text-primary sm:text-[1.75rem]">{learner.name}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{[learner.discipline, learner.college].filter(Boolean).join(' · ') || 'Profile not completed'}</p>
              </div>
            </div>
            <span className="self-start sm:self-end sm:pb-1"><PaceChip pace={summary.pace} /></span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <a href={`mailto:${learner.email}`} className="inline-flex min-w-0 items-center gap-1.5 break-all font-medium text-primary hover:underline"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" />{learner.email}</a>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><GraduationCap className="h-4 w-4" />{learner.courses.length} {learner.courses.length === 1 ? 'pathway' : 'pathways'}</span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarClock className="h-4 w-4" />{summary.lastLog ? `Last logbook entry ${ago(summary.lastLog)}` : 'No logbook entries yet'}</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {firstThread && <Link href={`/mentorship/${firstThread.enrollmentId}`} className={`${linkBtn} bg-primary text-primary-foreground hover:bg-primary/90`} data-testid="link-student-message"><MessagesSquare className="h-4 w-4" />Message{summary.unread ? ` · ${summary.unread} new` : ''}</Link>}
            <Link href="/guide/logbook" className={`${linkBtn} border border-border bg-card text-primary hover:border-primary/40`}><NotebookPen className="h-4 w-4" />Logbook</Link>
            <Link href="/guide/projects" className={`${linkBtn} border border-border bg-card text-primary hover:border-primary/40`}><FolderGit2 className="h-4 w-4" />Projects</Link>
          </div>
        </div>
      </header>

      {summary.flags.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label="Check-in prompts">
          {summary.flags.map((f) => { const Icon = f.icon; return <li key={f.key} className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${flagTone[f.tone]}`}><Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="text-foreground">{f.label}</span></li>; })}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi tone="teal" icon={<Target className="h-4 w-4" />} label="Completion" value={pct(summary.completion)} detail={summary.expected === null ? 'No pathway yet' : `${Math.round(summary.expected)}% expected by now`} />
        <Kpi tone="turmeric" icon={<Clock3 className="h-4 w-4" />} label="Practical hours" value={formatHours(summary.hours)} detail={`of ${summary.target} h assigned`} />
        <Kpi tone="navy" icon={<Brain className="h-4 w-4" />} label="Practice average" value={pct(summary.practiceAverage)} detail={`${summary.practiceRuns} ${summary.practiceRuns === 1 ? 'attempt' : 'attempts'}`} />
        <Kpi tone="coral" icon={<Sparkles className="h-4 w-4" />} label="Project AI score" value={summary.projectAverage === null ? '—' : Math.round(summary.projectAverage)} detail={summary.projects.length ? `${summary.projectScores.length} of ${summary.projects.length} reviewed` : 'No projects assigned'} />
      </div>

      {learner.courses.length > 0 && (
        <Panel kicker="Course plan" title="Pathways" icon={<GraduationCap className="h-4 w-4" />}>
          <div className="space-y-4">
            {learner.courses.map((c) => (
              <div key={c.enrollmentId} className="rounded-xl border border-border bg-background/50 p-4" data-testid={`pathway-${c.enrollmentId}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0"><p className="font-bold text-primary">{c.courseTitle}</p><p className="text-xs text-muted-foreground">{c.hours}-hour pathway · {fmtDate(c.pacing.startDate)} → {fmtDate(c.pacing.targetDate)}</p></div>
                  <span className="flex items-center gap-2"><PaceChip pace={c.pacing.status as Pace} /><span className="text-xs font-semibold text-muted-foreground">{pacingLabel(c.pacing.status, c.pacing.deltaDays)}</span></span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="flex-1"><PlanBar completion={c.pacing.completedPercent} expected={c.pacing.expectedPercent} /></div>
                  <span className="w-20 text-right text-xs font-bold tabular-nums text-primary">{c.pacing.completedPercent}% <span className="font-medium text-muted-foreground">/ {c.pacing.expectedPercent}%</span></span>
                </div>
                <div className="mt-3"><ModuleTrack course={c} /></div>
                {c.pacing.cohortPercentile !== null && <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Course progress is around the {ordinal(c.pacing.cohortPercentile)} percentile of learners who started on the same date. This compares progress only, not ability.</p>}
                <PathwaySubmission course={c} />
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="inline-block h-3 w-[3px] rounded-full bg-primary" aria-hidden />Navy marker: where the course plan expects the learner today.</p>
        </Panel>
      )}

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel kicker="Logbook" title="Practical activity" icon={<Activity className="h-4 w-4" />}>
          <ActivityHeatmap logs={summary.logs} />
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[['Entries', summary.logs.length], ['Active days', activeDays], ['Longest streak', `${longest} d`]].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-secondary/60 px-2 py-2.5"><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt><dd className="font-display text-lg font-black tabular-nums text-primary">{v}</dd></div>
            ))}
          </dl>
          {weeks.every((w) => !w.hours) ? <p className="mt-4 rounded-xl bg-secondary/50 p-4 text-center text-sm text-muted-foreground">No hours logged in the last 10 weeks.</p> : <div className="mt-4 h-36 w-full" role="img" aria-label={`Hours logged per week: ${weeks.map((w) => `${w.label} ${w.hours} hours`).join('; ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 6, right: 0, bottom: 0, left: -24 }} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" tick={{ fill: CHART.ink, fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                <YAxis allowDecimals={false} tick={{ fill: CHART.ink, fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'hsl(var(--secondary) / .5)' }} content={({ active, payload }) => {
                  const w = active ? (payload?.[0]?.payload as (typeof weeks)[number] | undefined) : undefined;
                  return w ? <ChartTip><p className="font-bold text-primary">Week of {w.label}</p><p>{formatHours(w.hours)} hours</p></ChartTip> : null;
                }} />
                <Bar dataKey="hours" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>}
        </Panel>

        <Panel kicker="Study" title="Learning signals" icon={<BookOpenCheck className="h-4 w-4" />}>
          <div className="space-y-5">
            <SignalRow icon={<BookOpenCheck className="h-4 w-4 text-[hsl(var(--ledger))]" />} label="Lessons read" value={String(summary.lessonsRead)}
              hint="Study book lessons marked as read" />
            <SignalRow icon={<ShieldCheck className="h-4 w-4 text-[hsl(var(--ledger))]" />} label="Teach-back checks" value={summary.checks ? `${summary.secure}/${summary.checks} secure` : '0'}
              percent={summary.checks ? (summary.secure / summary.checks) * 100 : null} hint="Checks where Adhya judged the explanation secure" />
            <SignalRow icon={<Brain className="h-4 w-4 text-[hsl(var(--ledger))]" />} label="Practice average" value={pct(summary.practiceAverage)}
              percent={summary.practiceAverage} hint={`${summary.practiceRuns} scored practice ${summary.practiceRuns === 1 ? 'attempt' : 'attempts'}`} />
          </div>
          {summary.logs.length > 0 && <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Latest logbook entries</p>
            <ul className="space-y-2.5">
              {summary.logs.slice(0, 3).map((log) => (
                <li key={log.id} className="rounded-xl bg-background/70 p-3 text-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-bold text-primary">{fmtDate(log.date)} · {formatHours(log.hours)} h</span><span className="truncate text-muted-foreground">{log.courseTitle}</span></p>
                  <p className="mt-1 line-clamp-2 text-foreground">{log.activity}</p>
                  {log.learning && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">Learnt: {log.learning}</p>}
                </li>
              ))}
            </ul>
          </div>}
        </Panel>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel kicker="Assigned work" title="Projects" icon={<FolderGit2 className="h-4 w-4" />}
          action={<Link href="/guide/projects" className="inline-flex min-h-9 items-center gap-1 text-xs font-bold text-[hsl(var(--ledger))] hover:underline">Open <ArrowRight className="h-3.5 w-3.5" /></Link>}>
          {summary.projects.length ? <ul className="space-y-3">
            {summary.projects.map((row) => {
              const state = projectState(row);
              const score = row.target.latestSubmission?.evaluation?.overallScore ?? null;
              return (
                <li key={row.target.id} className="rounded-xl border border-border bg-background/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="truncate font-semibold text-primary">{row.assignment.title}</p>
                      <p className="text-xs text-muted-foreground">{row.assignment.courseTitle}{row.assignment.dueAt ? ` · due ${fmtDate(row.assignment.dueAt)}` : ''}{row.target.latestSubmission ? ` · v${row.target.latestSubmission.version} submitted ${fmtDate(row.target.latestSubmission.submittedAt)}` : ''}</p></div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${state.cls}`}>{state.label}</span>
                  </div>
                  {score !== null && <div className="mt-2.5 flex items-center gap-3">
                    <div className="h-2 flex-1 rounded-full bg-secondary" role="img" aria-label={`AI review score ${score} out of 100`}><div className="h-full rounded-full" style={{ width: `${score}%`, background: CHART.navy }} /></div>
                    <span className="text-sm font-black tabular-nums text-primary">{score}<span className="text-[10px] font-medium text-muted-foreground">/100</span></span>
                  </div>}
                </li>
              );
            })}
          </ul> : <p className="rounded-xl bg-secondary/50 p-4 text-sm text-muted-foreground">No projects assigned to this learner yet.</p>}
          <p className="mt-3 text-[11px] text-muted-foreground">AI scores are review drafts, not grades.</p>
        </Panel>

        <Panel kicker="Conversations" title="Mentorship" icon={<MessagesSquare className="h-4 w-4" />}>
          {summary.threads.length ? <>
            <dl className="mb-4 grid grid-cols-3 gap-2 text-center">
              {[['Messages', summary.messages], ['Unread', summary.unread], ['Last contact', summary.lastMessageAt ? ago(summary.lastMessageAt) : '—']].map(([k, v]) => (
                <div key={k as string} className="rounded-xl bg-secondary/60 px-2 py-2.5"><dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt><dd className="truncate font-display text-base font-black text-primary">{v}</dd></div>
              ))}
            </dl>
            <ul className="space-y-2">
              {summary.threads.map((t) => (
                <li key={t.enrollmentId}>
                  <Link href={`/mentorship/${t.enrollmentId}`} className="block rounded-xl border border-border bg-background/50 p-3 hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <p className="flex items-center justify-between gap-2 text-xs"><span className="truncate font-bold text-primary">{t.courseTitle}</span>{t.unreadCount > 0 && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-accent-foreground">{t.unreadCount} new</span>}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-foreground">{t.lastMessagePreview ?? 'No messages yet. Start the conversation.'}</p>
                    {t.lastMessageAt && <p className="mt-1 text-[11px] text-muted-foreground">{ago(t.lastMessageAt)}</p>}
                  </Link>
                </li>
              ))}
            </ul>
          </> : <p className="rounded-xl bg-secondary/50 p-4 text-sm text-muted-foreground">No mentorship conversation yet.</p>}
        </Panel>
      </div>

      <Panel kicker="Audited access" title="Learning reports" icon={<FileText className="h-4 w-4" />}>
        {learner.reports.length ? <ul className="grid gap-2 sm:grid-cols-2">
          {[...learner.reports].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).map((r) => (
            <li key={r.id}><Link href={`/guide/learners/${learner.id}/reports/${r.id}`} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3 py-2 text-sm hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="inline-flex items-center gap-2 font-semibold text-primary"><FileText className="h-4 w-4 text-[hsl(var(--ledger))]" />Version {r.version} · {fmtDate(r.completedAt)}</span>
              <ExternalLink className="h-4 w-4 text-muted-foreground" />
            </Link></li>
          ))}
        </ul> : <p className="text-sm text-muted-foreground">No saved learning reports.</p>}
        <p className="mt-3 text-[11px] text-muted-foreground">Opening a report is recorded. Use it to support the learner, not to rank them.</p>
      </Panel>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function GuideStudentsPage() {
  useTitle('Students overview');
  const { learnerId } = useParams<{ learnerId?: string }>();
  const [, navigate] = useLocation();
  const { user, isLoading: authLoading } = useAuth();
  const enabled = !!user?.isGuide;
  const dashboard = useGetGuideDashboard(undefined, { query: { enabled, queryKey: getGetGuideDashboardQueryKey() } });
  const projects = useListGuideProjects({ query: { enabled, queryKey: getListGuideProjectsQueryKey() } });
  const threads = useListMentorshipThreads({ query: { enabled, queryKey: getListMentorshipThreadsQueryKey() } });

  const summaries = useMemo(() => {
    const learners = dashboard.data?.learners ?? [];
    return learners.map((l) => summarise(l, projects.data?.assignments ?? [], threads.data ?? []))
      .sort((a, b) => b.flags.length - a.flags.length || a.learner.name.localeCompare(b.learner.name));
  }, [dashboard.data, projects.data, threads.data]);

  if (authLoading) return <PageSkeleton />;
  if (!user?.isGuide) return <EmptyPanel title="Guide access required" icon={<Users className="h-6 w-6" />}><p>This page is only available to guide accounts.</p></EmptyPanel>;

  const selectedId = summaries.some((s) => s.learner.id === learnerId) ? learnerId! : summaries[0]?.learner.id ?? null;
  const selected = summaries.find((s) => s.learner.id === selectedId) ?? null;
  const select = (id: string) => {
    navigate(`/guide/students/${id}`);
    // On phones the detail replaces the roster, so start it at the top.
    if (window.matchMedia('(max-width: 1023px)').matches) window.scrollTo({ top: 0 });
    else document.getElementById('student-workspace')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  return (
    <div className="space-y-7">
      <header className={`rise overflow-hidden rounded-[1.4rem] border border-primary/10 bg-primary px-5 py-6 text-primary-foreground shadow-sm sm:px-8 sm:py-7 ${learnerId ? 'hidden lg:block' : ''}`}>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.15em] text-[hsl(var(--turmeric))]"><Users className="h-4 w-4" />Guide workspace <span className="text-primary-foreground/35">/</span> Students overview</p>
        <h1 className="mt-3 font-display text-3xl font-black leading-tight sm:text-[2.4rem]">Every learner, in one view.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-primary-foreground/80">Pace, practical hours, study signals, projects and conversations for each learner assigned to you, with prompts for who to check in with.</p>
      </header>

      {dashboard.isLoading ? <PageSkeleton />
        : dashboard.isError ? <ErrorPanel title="We could not load your learners" message={errMsg(dashboard.error)} onRetry={() => dashboard.refetch()} />
          : !summaries.length ? <EmptyPanel title="No learners assigned yet" icon={<Users className="h-6 w-6" />}><p>Learners appear here when the programme team assigns them to you.</p></EmptyPanel>
            : <>
              <div className={learnerId ? 'hidden lg:block' : ''}><CohortPulse summaries={summaries} onSelect={select} /></div>
              <section id="student-workspace" aria-labelledby="workspace-heading" className="scroll-mt-4 space-y-4">
                <div className={learnerId ? 'hidden lg:block' : ''}>
                  <p className="text-xs font-bold uppercase tracking-[.14em] text-accent">02 / Learner profiles</p>
                  <h2 id="workspace-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">Open a learner for the full picture</h2>
                </div>
                <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
                  <Roster summaries={summaries} selectedId={selectedId} onSelect={select} className={learnerId ? 'hidden lg:block' : ''} />
                  {selected && <div className={learnerId ? '' : 'hidden lg:block'}><StudentDetail summary={selected} onBack={() => navigate('/guide/students')} /></div>}
                </div>
              </section>
              {(projects.isError || threads.isError) && <p className="text-xs text-muted-foreground" role="status">Some project or mentorship details could not be loaded, so those sections may be incomplete.</p>}
            </>}
    </div>
  );
}
