import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { Activity, ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, ChevronDown, Circle, CircleAlert, ClipboardCheck, FileCheck2, FileClock, FileText, Flame, Lock, Route, Search, ShieldCheck, UserRoundCheck, UserRoundX, Users } from 'lucide-react';
import {
  useListAdminLearners,
  useGetAdminLearner,
  useGetAdminLearningReport,
  getListAdminLearnersQueryKey,
  getGetAdminLearnerQueryKey,
  getGetAdminLearningReportQueryKey,
  getListAdminGuidesQueryKey,
  useListAdminGuides,
  type AdminCourseProgress,
  type AdminLearnerDetail,
  type AdminLearnerRow as AdminStudent,
  type ListAdminLearnersAssessment,
  type ListAdminLearnersSort as LearnerSort,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { LearnerProfileSummaryCard } from '@/components/learning-profile/summary-card';
import { Input } from '@/components/ui/input';
import { authHref, errMsg, useAuth, useTitle } from '@/lib/app';
import { EmptyPanel, ErrorPanel, PageSkeleton, ReportHeading, ReportHistory, ReportView, SkeletonBlock, fmtDate } from '@/components/assessment/parts';
import { AdminGuidesPanel } from '@/pages/admin-guides';
import { ActivityHeatmap, Avatar, Kpi, PaceChip, Panel, PlanBar, dayKey, daysBetween, fromKey, startOfToday, streaks, type Pace } from '@/components/guide/insights';
import { PeopleTable, PersonCell, TwoLine, type SortState } from '@/components/app/people-table';
import { FilterChips, Legend, Meter as ShareMeter, OpsHero, SectionHead, num, plural, share } from '@/components/superadmin/parts';

function useAdminGate(path: string) {
  const { user, isLoading } = useAuth();
  const ok = !!user?.isAdmin || !!user?.isSuperadmin;
  let gate = null;
  if (isLoading) gate = <div className="min-w-0"><PageSkeleton /></div>;
  else if (!user) gate = (
    <div className="mx-auto max-w-xl">
      <EmptyPanel title="Sign in to continue" icon={<Lock className="h-6 w-6" />}>
        <p>This area is for authorised admins.</p>
        <Button asChild className="mt-3"><Link href={authHref('login', path)} data-testid="link-login">Sign in</Link></Button>
      </EmptyPanel>
    </div>
  );
  else if (!ok) gate = (
    <div className="mx-auto max-w-xl">
      <EmptyPanel title="This area is for admins" icon={<Lock className="h-6 w-6" />}>
        <p>Your account does not have admin access. Ask your programme lead if you need it.</p>
        <Button asChild variant="outline" className="mt-3"><Link href="/" data-testid="link-home">Go to Today</Link></Button>
      </EmptyPanel>
    </div>
  );
  return { ok, gate };
}



/* ---------------- Directory ---------------- */

type WorkspaceTab = 'learners' | 'pool';
const tabFromHash = (): WorkspaceTab => (typeof window !== 'undefined' && window.location.hash === '#guide-pool' ? 'pool' : 'learners');

export function AdminDirectoryPage() {
  useTitle('Admin workspace');
  const { user } = useAuth();
  const { ok, gate } = useAdminGate('/admin');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [assessment, setAssessment] = useState<ListAdminLearnersAssessment>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState<LearnerSort>>({ key: 'joined', dir: 'desc' });
  const [tab, setTab] = useState<WorkspaceTab>(tabFromHash);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Links to /admin#guide-pool open the Guide pool tab, also when the hash changes on this page.
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const chooseTab = (next: WorkspaceTab) => {
    setTab(next);
    window.history.replaceState(null, '', next === 'pool' ? '#guide-pool' : window.location.pathname + window.location.search);
  };
  // The guide pool sits below the summary cards, so bring it into view as well as switching tabs.
  const workRef = useRef<HTMLElement>(null);
  const scrollToWork = () => requestAnimationFrame(() => workRef.current?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start',
  }));
  const openPool = () => { chooseTab('pool'); scrollToWork(); };
  const clearFilters = () => { setDraft(''); setSearch(''); setAssessment('all'); setPage(1); };
  const onSearch = (v: string) => {
    setDraft(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setSearch(v.trim().slice(0, 120)); setPage(1); }, 300);
  };

  const params = { search: search || undefined, assessment, sort: sort.key, dir: sort.dir, page };
  const q = useListAdminLearners(params, { query: { enabled: ok, queryKey: getListAdminLearnersQueryKey(params), placeholderData: (p) => p } });
  const pool = useListAdminGuides({ query: { enabled: ok, queryKey: getListAdminGuidesQueryKey() } });
  // Arriving from a /admin#guide-pool link (e.g. the superadmin Guide overview) lands on the pool, not the top of the page.
  const landed = useRef(false);
  const ready = !gate && !!q.data;
  useEffect(() => {
    if (!ready || landed.current) return;
    landed.current = true;
    if (tabFromHash() === 'pool') scrollToWork();
  });

  if (gate) return gate;
  const d = q.data;
  const waiting = pool.data?.unassignedEnrollments.length;
  const availableGuides = pool.data?.guides.filter((g) => g.availableForAssignments).length;
  const narrowed = !!search || assessment !== 'all';
  const tabs: { id: WorkspaceTab; label: string; count?: number; alert?: boolean }[] = [
    { id: 'learners', label: 'Learners', count: d?.learnerCount },
    { id: 'pool', label: 'Guide pool', count: waiting, alert: !!waiting },
  ];

  return (
    <div className="min-w-0 space-y-5">
      <OpsHero
        kicker={user?.isSuperadmin ? 'Admin · superadmin access' : 'Admin'} icon={<ShieldCheck className="h-4 w-4" />} title="Admin workspace" testid="text-admin-title"
        summary={d ? <>{plural(d.learnerCount, 'learner')} · {share(d.completedCount, d.learnerCount)}% have saved a learning report{waiting !== undefined ? ` · ${waiting ? `${plural(waiting, 'enrolment')} waiting for a guide` : 'every enrolment has a guide'}` : ''}.</> : 'Learner progress, saved reports and the guide pool.'}
        stats={d ? [
          { label: 'Learners', value: num(d.learnerCount), testid: 'text-learner-count' },
          { label: 'Enrolments', value: num(d.enrollmentCount), testid: 'text-enrollment-count' },
          { label: 'Guides available', short: 'Guides', value: availableGuides === undefined ? '—' : num(availableGuides) },
        ] : undefined}
      />

      <section aria-labelledby="admin-pulse-heading" className="space-y-3">
        <SectionHead index="01" kicker="At a glance" title="Learners and reports" id="admin-pulse-heading" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {d ? <>
            <Kpi tone="navy" icon={<Users className="h-4 w-4" />} label="Learners" value={num(d.learnerCount)} detail={`${plural(d.enrollmentCount, 'enrolment')}`} />
            <Kpi tone="teal" icon={<FileCheck2 className="h-4 w-4" />} label="Saved a report" value={<span data-testid="text-completed-count">{num(d.completedCount)}</span>} detail={<ShareMeter label={`${share(d.completedCount, d.learnerCount)}% of learners`} value="" percent={share(d.completedCount, d.learnerCount)} tone="teal" size="sm" />} />
            <Kpi tone="turmeric" icon={<FileClock className="h-4 w-4" />} label="No report yet" value={<span data-testid="text-pending-count">{num(d.learnerCount - d.completedCount)}</span>} detail="Reports appear once a learner saves one" />
            <Kpi tone="coral" icon={<ClipboardCheck className="h-4 w-4" />} label="Waiting for a guide" value={waiting === undefined ? '—' : num(waiting)}
              detail={waiting ? <button type="button" onClick={openPool} className="font-semibold text-accent hover:underline" data-testid="button-kpi-open-pool">Open the guide pool</button> : 'Nobody is waiting'} />
          </> : [0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-32" />)}
        </div>
      </section>

      <section ref={workRef} aria-labelledby="admin-work-heading" className="scroll-mt-20 space-y-3">
        <SectionHead index="02" kicker="Work" title={tab === 'learners' ? 'Learner directory' : 'Guide pool'} id="admin-work-heading" aside={
        <div role="tablist" aria-label="Admin workspace" className="inline-flex w-full rounded-full border border-border bg-card p-1 sm:w-auto">
          {tabs.map((t) => (
            <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} onClick={() => chooseTab(t.id)}
              className={`inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none ${tab === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-primary'}`}
              data-testid={`tab-${t.id}`}>
              {t.label}
              {t.count !== undefined && <span className={`rounded-full px-1.5 py-px text-[11px] tabular-nums ${tab === t.id ? 'bg-primary-foreground/20' : t.alert ? 'bg-accent/10 text-accent' : 'bg-secondary'}`}>{num(t.count)}</span>}
            </button>
          ))}
        </div>} />

        {tab === 'pool' ? <div id="panel-pool" role="tabpanel" aria-labelledby="tab-pool"><AdminGuidesPanel /></div> : (
          <div id="panel-learners" role="tabpanel" aria-labelledby="tab-learners" className="space-y-3">
            <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
              <label className="relative block md:w-80">
                <span className="sr-only">Search learners</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={draft} onChange={(e) => onSearch(e.target.value)} maxLength={120} placeholder="Search name, email or college" className="h-10 rounded-full bg-card pl-9" data-testid="input-search" />
              </label>
              <FilterChips label="Report filter" value={assessment} onChange={(v) => { setAssessment(v); setPage(1); }} options={[
                { value: 'all', label: 'All', count: d?.learnerCount },
                { value: 'completed', label: 'Report saved', count: d?.completedCount },
                { value: 'pending', label: 'No report yet', count: d ? d.learnerCount - d.completedCount : undefined },
              ]} />
            </div>

            {q.isError && !d ? (
              <ErrorPanel title="We could not load learners" message={errMsg(q.error)} onRetry={() => q.refetch()} />
            ) : (
              <PeopleTable<AdminStudent, LearnerSort>
                label="Learners" testid="table-learners" noun={['learner', 'learners']}
                rows={d?.students} rowKey={(s) => s.id} loading={q.isLoading} busy={q.isFetching}
                sort={sort} onSort={(next) => { setSort(next); setPage(1); }}
                page={d?.page ?? page} pageSize={d?.pageSize ?? 25} total={d?.matchCount ?? 0} onPage={setPage}
                href={(s) => `/admin/learners/${s.id}`}
                empty={<EmptyPanel title={narrowed ? 'No learners match' : 'No learners yet'} icon={<Users className="h-6 w-6" />}>
                  {narrowed ? <>Change the search or the filter. <button type="button" onClick={clearFilters} className="font-semibold text-accent hover:underline" data-testid="button-clear-learner-filters">Clear both</button></> : 'Learners show here after they sign up.'}
                </EmptyPanel>}
                columns={[
                  { id: 'learner', header: 'Learner', sort: 'name', className: 'w-[38%] lg:w-[30%]', cell: (s) => <PersonCell name={s.name} email={s.email} href={`/admin/learners/${s.id}`} testid={`link-learner-${s.id}`} /> },
                  { id: 'college', header: 'College', sort: 'college', from: 'lg', className: 'w-[24%]', cell: (s) => <TwoLine top={s.college} bottom={s.discipline} /> },
                  { id: 'courses', header: 'Courses', sort: 'courses', kind: 'number', className: 'w-28', cell: (s) => <CourseCount n={s.enrollmentCount} /> },
                  { id: 'report', header: 'Report', sort: 'report', kind: 'date', className: 'w-40', cell: (s) => <ReportChip at={s.assessmentCompletedAt} /> },
                  { id: 'joined', header: 'Joined', sort: 'joined', kind: 'date', from: 'xl', className: 'w-32', cell: (s) => <Joined at={s.createdAt} /> },
                  { id: 'open', header: <span className="sr-only">Open</span>, className: 'w-14 text-right', cell: (s) => <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden data-testid={`row-learner-${s.id}`} /> },
                ]}
                card={(s) => (
                  <Link href={`/admin/learners/${s.id}`} className="flex items-center gap-3 p-4 hover:bg-secondary/30" data-testid={`card-learner-${s.id}`}>
                    <Avatar name={s.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-primary">{s.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{s.college || s.email}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><ReportChip at={s.assessmentCompletedAt} /><span>{plural(s.enrollmentCount, 'course')}</span><span>Joined {fmtDate(s.createdAt)}</span></div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                )}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ReportChip({ at }: { at: string | null }) {
  return at
    ? <span className="ledger-chip inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" title={`Report saved ${fmtDate(at)}`}><CheckCircle2 className="h-3 w-3" />Saved {fmtDate(at)}</span>
    : <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"><Circle className="h-3 w-3" />Not yet</span>;
}

function CourseCount({ n }: { n: number }) {
  return n
    ? <span className="inline-flex items-baseline gap-1"><span className="font-display text-base font-black tabular-nums text-primary">{n}</span><span className="text-xs text-muted-foreground">{n === 1 ? 'course' : 'courses'}</span></span>
    : <span className="text-xs text-muted-foreground">None yet</span>;
}

function Joined({ at }: { at: string }) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000));
  const ago = days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : days < 365 ? `${Math.floor(days / 30)} mo ago` : `${Math.floor(days / 365)} yr ago`;
  return <div className="whitespace-nowrap"><p>{fmtDate(at)}</p><p className="text-xs text-muted-foreground">{ago}</p></div>;
}

/* ---------------- Learner ---------------- */

export function AdminLearnerPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  useTitle('Learner progress');
  const { ok, gate } = useAdminGate(`/admin/learners/${id}`);
  const directoryHref = user?.isSuperadmin ? '/superadmin/enrollments' : '/admin';
  const q = useGetAdminLearner(id, { query: { enabled: ok && !!id, queryKey: getGetAdminLearnerQueryKey(id) } });
  if (gate) return gate;

  return (
    <div className="min-w-0 space-y-5">
      <Link href={directoryHref} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-primary" data-testid="link-back-directory"><ArrowLeft className="h-4 w-4" />{user?.isSuperadmin ? 'Student enrolments' : 'Learner directory'}</Link>
      {q.isLoading ? <PageSkeleton /> : q.isError || !q.data ? (
        <ErrorPanel title="We could not load this learner" message={errMsg(q.error)} onRetry={() => q.refetch()} />
      ) : <LearnerProfile data={q.data} />}
    </div>
  );
}

const paceOf = (status: string | undefined): Pace => (status === 'ahead' || status === 'on_track' || status === 'behind' || status === 'complete' ? status : 'none');

function LearnerProfile({ data }: { data: AdminLearnerDetail }) {
  const { student: s, courses, reports, dailyHours } = data;
  const totalHours = courses.reduce((t, c) => t + c.loggedHours, 0);
  const { activeDays, longest } = streaks(dailyHours);
  const recentHours = dailyHours.reduce((t, d) => t + d.hours, 0);
  const lastLog = courses.map((c) => c.lastLogDate).filter((d): d is string => !!d).sort().at(-1) ?? null;
  const behind = courses.filter((c) => c.pacing?.status === 'behind').length;
  const latestReport = [...reports].sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];

  return <>
    <header className="rise relative overflow-hidden rounded-[1.4rem] border border-primary/10 bg-primary text-primary-foreground shadow-sm">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(hsl(var(--turmeric)/.5)_1.2px,transparent_1.3px)] [background-size:20px_20px] [mask-image:linear-gradient(to_left,black,transparent_70%)]" aria-hidden />
      <div className="relative grid gap-6 px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          <Avatar name={s.name} size="lg" />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[.15em] text-[hsl(var(--turmeric))]">Learner profile</p>
            <h1 className="mt-1 break-words font-display text-3xl font-black leading-tight sm:text-[2.4rem]" data-testid="text-learner-name">{s.name}</h1>
            <p className="mt-1 break-all text-sm text-primary-foreground/80">{s.email}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {[s.college || 'College not added', s.discipline, `Joined ${fmtDate(s.createdAt)}`].filter(Boolean).map((t) => <span key={t} className="rounded-full border border-primary-foreground/20 bg-primary-foreground/[.08] px-2.5 py-1 font-semibold">{t}</span>)}
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {[{ label: 'Pathways', value: num(courses.length) }, { label: 'Hours logged', short: 'Hours', value: num(Math.round(totalHours * 10) / 10) }, { label: 'Reports', value: num(reports.length) }].map((m) => <div key={m.label} className="min-w-0 rounded-xl border border-primary-foreground/15 bg-primary-foreground/[.06] px-3 py-2.5 sm:min-w-28">
            <dt className="truncate text-[10px] font-bold uppercase tracking-wide text-primary-foreground/70"><span className="sm:hidden" aria-hidden>{m.short ?? m.label}</span><span className="sr-only sm:not-sr-only">{m.label}</span></dt>
            <dd className="font-display text-2xl font-black tabular-nums">{m.value}</dd>
          </div>)}
        </dl>
      </div>
      <div className="relative flex h-1.5" aria-hidden><span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" /></div>
    </header>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Kpi tone="navy" icon={<Route className="h-4 w-4" />} label="Pace" value={behind ? `${behind} behind` : courses.length ? 'On plan' : '—'} detail={courses.length ? `${plural(courses.length, 'pathway')} tracked against the plan` : 'No pathway yet'} />
      <Kpi tone="teal" icon={<CalendarDays className="h-4 w-4" />} label="Active days" value={num(activeDays)} detail={`${num(Math.round(recentHours * 10) / 10)} h in the last 12 weeks`} />
      <Kpi tone="turmeric" icon={<Flame className="h-4 w-4" />} label="Longest streak" value={`${longest} ${longest === 1 ? 'day' : 'days'}`} detail={lastLog ? `Last logbook ${agoDays(lastLog)}` : 'No logbook entry yet'} />
      <Kpi tone="coral" icon={<FileText className="h-4 w-4" />} label="Learning reports" value={num(reports.length)} detail={latestReport ? `Latest ${fmtDate(latestReport.completedAt)}` : 'None saved yet'} />
    </div>

    <section aria-labelledby="learner-pathways-heading" className="space-y-4">
      <SectionHead index="01" kicker="Pathways" title={`Courses (${courses.length})`} id="learner-pathways-heading"
        aside={courses.length > 0 && <Legend items={[{ label: 'Module done', className: 'bg-primary' }, { label: 'Past its planned date', className: 'bg-accent' }, { label: 'Still to come', className: 'bg-secondary border border-border' }]} />} />
      {courses.length === 0 ? <EmptyPanel title="No courses yet">This learner has not enrolled in a course.</EmptyPanel>
        : <div className="grid gap-4">{courses.map((c) => <CourseCard key={c.enrollmentId} course={c} />)}</div>}
    </section>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
      <section aria-labelledby="learner-activity-heading" className="space-y-4">
        <SectionHead index="02" kicker="Activity" title="Logbook rhythm" id="learner-activity-heading" />
        <Panel kicker="Last 12 weeks" title="Days with logbook entries" icon={<Activity className="h-4 w-4" />}>
          {dailyHours.length ? <ActivityHeatmap logs={dailyHours} /> : <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No logbook entries in the last 12 weeks.</p>}
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[{ label: 'Active days', value: num(activeDays) }, { label: 'Hours', value: num(Math.round(recentHours * 10) / 10) }, { label: 'Longest streak', value: `${longest} d` }].map((m) => <div key={m.label} className="rounded-xl bg-secondary/50 px-2 py-2.5"><dt className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{m.label}</dt><dd className="font-display text-lg font-black tabular-nums text-primary">{m.value}</dd></div>)}
          </dl>
        </Panel>
      </section>
      <section aria-labelledby="learner-reports-heading" className="space-y-4">
        <SectionHead index="03" kicker="Reports" title="Saved learning reports" id="learner-reports-heading" />
        <LearnerProfileSummaryCard learnerId={s.id} />
        <Panel kicker="Audited" title={reports.length ? plural(reports.length, 'report') : 'No report yet'} icon={<FileText className="h-4 w-4" />}>
          <p className="mb-3 flex items-start gap-1.5 rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--ledger))]" />Opening a report is recorded. Drafts are never visible.</p>
          <ReportHistory reports={reports} hrefFor={(r) => `/admin/learners/${s.id}/reports/${r.id}`} emptyText="This learner has no saved report yet." />
        </Panel>
      </section>
    </div>
  </>;
}

function agoDays(date: string) {
  const days = daysBetween(fromKey(date), startOfToday());
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

function CourseCard({ course: c }: { course: AdminCourseProgress }) {
  const [open, setOpen] = useState(false);
  const p = c.pacing;
  const completion = c.totalModules ? Math.round((c.completedModules / c.totalModules) * 100) : 0;
  const hoursPct = c.targetHours ? Math.min(100, Math.round((c.loggedHours / c.targetHours) * 100)) : 0;
  const today = dayKey(startOfToday());
  const overdue = c.modules.filter((m) => !m.done && m.endDate && m.endDate.slice(0, 10) < today).length;
  const delta = p && p.status !== 'complete' && Math.round(Math.abs(p.deltaDays)) > 0 ? `${p.status === 'behind' ? 'Behind' : 'Ahead'} by ${Math.round(Math.abs(p.deltaDays))} ${Math.round(Math.abs(p.deltaDays)) === 1 ? 'day' : 'days'}` : null;
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card" data-testid={`card-course-${c.courseId}`}>
      <header className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-display text-lg font-bold text-primary">{c.title}</h3><PaceChip pace={paceOf(p?.status)} /></div>
          <p className="mt-1 text-xs text-muted-foreground">{c.targetHours}-hour pathway · {p ? <>{fmtDate(p.startDate)} → {fmtDate(p.targetDate)}</> : <>enrolled {fmtDate(c.enrolledAt)}</>}{delta ? ` · ${delta}` : ''}</p>
        </div>
        <p className="inline-flex shrink-0 items-center gap-1.5 text-xs">
          {c.guideName ? <><UserRoundCheck className="h-4 w-4 text-[hsl(var(--ledger))]" /><span className="text-muted-foreground">Guide</span><span className="font-semibold text-primary">{c.guideName}</span></>
            : c.projectStatus === 'completed' ? <span className="text-muted-foreground">No guide was assigned</span>
              : <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 font-semibold text-accent"><UserRoundX className="h-3.5 w-3.5" />Needs a guide</span>}
        </p>
      </header>
      <div className="grid gap-4 p-4 sm:px-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-x-6">
        <div className="min-w-0 space-y-4">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs"><span className="text-muted-foreground">Module completion</span><span className="tabular-nums"><strong className="text-primary">{completion}%</strong>{p ? <span className="text-muted-foreground"> / {p.expectedPercent}% expected</span> : null}</span></div>
            <PlanBar completion={completion} expected={p ? p.expectedPercent : null} behind={p ? p.status === 'behind' : undefined} />
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-xs"><span className="text-muted-foreground">Modules</span><span className="font-semibold tabular-nums text-primary">{c.completedModules}/{c.totalModules}{overdue ? <span className="ml-1.5 font-semibold text-accent">· {overdue} past planned date</span> : null}</span></div>
            <ol className="flex gap-1" aria-label={`${c.completedModules} of ${c.totalModules} modules done`}>
              {c.modules.map((m, i) => {
                const late = !m.done && !!m.endDate && m.endDate.slice(0, 10) < today;
                return <li key={m.id} className={`h-2.5 flex-1 rounded-full ${m.done ? 'bg-primary' : late ? 'bg-accent' : 'bg-secondary ring-1 ring-inset ring-border'}`} title={`${i + 1}. ${m.title}${m.done ? ' · done' : late ? ' · past its planned date' : ''}`} />;
              })}
            </ol>
            {c.modules.length > 0 && <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`button-modules-${c.courseId}`}>
              {open ? 'Hide modules' : 'Show modules'}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>}
            {open && <ol className="mt-2 grid gap-1 sm:grid-cols-2">
              {c.modules.map((m, i) => {
                const late = !m.done && !!m.endDate && m.endDate.slice(0, 10) < today;
                return <li key={m.id} className="flex items-start gap-2 rounded-lg bg-secondary/40 px-2.5 py-1.5 text-xs">
                  {m.done ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-primary" /> : late ? <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0 text-accent" /> : <Circle className="mt-px h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1"><span className="font-semibold text-primary">{i + 1}. {m.title}</span>{m.endDate && <span className="block text-muted-foreground">{m.done ? 'Done' : `Planned by ${fmtDate(m.endDate)}`}</span>}</span>
                </li>;
              })}
            </ol>}
          </div>
        </div>
        <div className="self-start rounded-xl bg-secondary/50 p-3">
          <ShareMeter label="Practical hours" value={`${num(c.loggedHours)} / ${c.targetHours} h`} percent={hoursPct} tone="teal" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">{c.lastLogDate ? `Last logbook ${agoDays(c.lastLogDate)}` : 'No logbook entry yet'}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-2">
          {[
            { label: 'Practice', value: c.practiceAverage === null ? '—' : `${Math.round(c.practiceAverage)}%`, note: plural(c.practiceCount, 'set') },
            { label: 'Lessons read', value: num(c.lessonsRead), note: 'in the study book' },
            { label: 'Teach-back', value: `${c.secureChecks}/${c.studyChecks}`, note: 'judged secure' },
            { label: 'Project', value: c.projectStatus.replace(/_/g, ' '), note: 'status', text: true },
          ].map((m) => <div key={m.label} className="min-w-0 rounded-xl bg-secondary/50 p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{m.label}</dt>
            <dd className={`mt-0.5 truncate font-display font-black capitalize tabular-nums text-primary ${m.text ? 'text-sm' : 'text-lg'}`}>{m.value}</dd>
            <dd className="text-[11px] text-muted-foreground">{m.note}</dd>
          </div>)}
        </dl>
      </div>
    </article>
  );
}

/* ---------------- Report (audited) ---------------- */

export function AdminLearningReportPage() {
  const { id = '', reportId = '' } = useParams<{ id: string; reportId: string }>();
  useTitle('Learner report');
  const { ok, gate } = useAdminGate(`/admin/learners/${id}/reports/${reportId}`);
  const q = useGetAdminLearningReport(id, reportId, { query: { enabled: ok && !!id && !!reportId, queryKey: getGetAdminLearningReportQueryKey(id, reportId) } });
  if (gate) return gate;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href={`/admin/learners/${id}`} className="inline-flex items-center text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-learner"><ArrowLeft className="mr-1 h-4 w-4" />Learner</Link>
      {q.isLoading ? <PageSkeleton /> : q.isError || !q.data ? (
        <ErrorPanel title="We could not open this report" message={errMsg(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <>
          <ReportHeading report={q.data} kicker="Learner report" />
          <p className="flex items-start gap-2 rounded-xl border-l-4 border-[hsl(var(--ledger))] bg-card p-4 text-sm"><ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-[hsl(var(--ledger))]" />This view is recorded. Use it to support the learner. Do not use it to rank or label them.</p>
          <ReportView report={q.data} audience="admin" />
        </>
      )}
    </div>
  );
}
