import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, BookOpenCheck, ChevronDown, CircleAlert, GraduationCap, Network, Search, Scale, UserRoundCheck, UsersRound } from 'lucide-react';
import { getListSuperadminGuidesQueryKey, useListSuperadminGuides } from '@workspace/api-client-react';
import type { ListSuperadminGuidesAvailability, SuperadminCourseCoverage, SuperadminGuideAnalytics, SuperadminGuideOverview } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock, fmtDate } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { Avatar, Kpi, Panel } from '@/components/guide/insights';
import { CourseChips } from '@/components/app/course-picker';
import { FilterChips, HeroLink, Legend, OpsHero, Pager, SectionHead, SplitBar, SuperadminGate, num, plural, share } from '@/components/superadmin/parts';
import { GuideProvisioning } from '@/pages/guide-provisioning';

function AssignmentBadge({ available }: { available: boolean }) {
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${available ? 'ledger-chip' : 'bg-secondary text-muted-foreground'}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${available ? 'bg-[hsl(var(--ledger))]' : 'bg-muted-foreground'}`} aria-hidden />
    {available ? 'Available' : 'Not accepting'}
  </span>;
}

/** Active learners per available guide for one course; null when no guide is available. */
const loadOf = (course: SuperadminCourseCoverage) => (course.availableGuideCount ? course.activeEnrollmentCount / course.availableGuideCount : null);

function CoverageRow({ course, maxActive }: { course: SuperadminCourseCoverage; maxActive: number }) {
  const load = loadOf(course);
  const gap = course.activeEnrollmentCount > 0 && course.availableGuideCount === 0;
  return (
    <li className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_7rem] sm:items-center sm:px-5" data-testid={`row-coverage-${course.courseId}`}>
      <div className="min-w-0">
        <p className="font-bold text-primary">{course.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1" aria-label={`${course.availableGuideCount} of ${course.guideCount} guides available`}>
            {Array.from({ length: Math.min(course.guideCount, 8) }, (_, i) => <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < course.availableGuideCount ? 'bg-[hsl(var(--ledger))]' : 'border border-muted-foreground/50'}`} aria-hidden />)}
            {course.guideCount > 8 && <span>+{course.guideCount - 8}</span>}
          </span>
          {course.guideCount ? `${course.availableGuideCount} of ${plural(course.guideCount, 'guide')} available` : 'No guide covers this course'}
        </p>
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline justify-between text-xs"><span className="text-muted-foreground">Active learners</span><span className="font-semibold tabular-nums text-primary">{num(course.activeEnrollmentCount)}</span></div>
        <div className="mt-1.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${course.activeEnrollmentCount} active, ${course.unassignedActiveCount} without a guide`}>
          {course.activeEnrollmentCount - course.unassignedActiveCount > 0 && <span className="h-full rounded-full bg-primary" style={{ width: `${((course.activeEnrollmentCount - course.unassignedActiveCount) / maxActive) * 100}%` }} />}
          {course.unassignedActiveCount > 0 && <span className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, (course.unassignedActiveCount / maxActive) * 100)}%` }} />}
        </div>
        {course.unassignedActiveCount > 0 && <p className="mt-1 text-[11px] font-semibold text-accent">{course.unassignedActiveCount} without a guide</p>}
      </div>
      <div className="sm:text-right">
        {gap ? <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-bold text-accent"><CircleAlert className="h-3.5 w-3.5" />No guide free</span>
          : <><p className="font-display text-xl font-black tabular-nums text-primary">{load === null ? '—' : num(Math.round(load * 10) / 10)}</p><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">per free guide</p></>}
      </div>
    </li>
  );
}

const COVERAGE_PREVIEW = 6;
/** Courses with no free guide first, then the most learners waiting, then the busiest. */
const byNeed = (a: SuperadminCourseCoverage, b: SuperadminCourseCoverage) =>
  Number(b.activeEnrollmentCount > 0 && b.availableGuideCount === 0) - Number(a.activeEnrollmentCount > 0 && a.availableGuideCount === 0)
  || b.unassignedActiveCount - a.unassignedActiveCount
  || b.activeEnrollmentCount - a.activeEnrollmentCount
  || a.title.localeCompare(b.title);

function GuideAnalytics({ overview }: { overview: SuperadminGuideAnalytics }) {
  const [showAll, setShowAll] = useState(false);
  const [courseQuery, setCourseQuery] = useState('');
  const coverage = [...overview.courseCoverage].sort(byNeed);
  const term = courseQuery.trim().toLowerCase();
  const matching = term ? coverage.filter((c) => c.title.toLowerCase().includes(term)) : coverage;
  const visible = showAll || term ? matching : matching.slice(0, COVERAGE_PREVIEW);
  const maxActive = Math.max(1, ...coverage.map((c) => c.activeEnrollmentCount));
  const maxWorkload = Math.max(1, ...overview.topGuidesByActiveEnrolments.map((g) => g.activeEnrollmentCount));
  const gaps = coverage.filter((c) => c.activeEnrollmentCount > 0 && c.availableGuideCount === 0).length;
  const total = overview.activeEnrollmentCount + overview.completedEnrollmentCount;

  return <>
    <section className="space-y-4" aria-labelledby="guide-analytics-heading" data-testid="panel-superadmin-guide-analytics">
      <SectionHead index="01" kicker="Capacity" title="Guide supply and learner demand" id="guide-analytics-heading" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi tone="navy" icon={<UsersRound className="h-4 w-4" />} label="Guide accounts" value={num(overview.guideCount)} detail={`${num(overview.availableGuideCount)} available · ${num(overview.unavailableGuideCount)} paused`} />
        <Kpi tone="teal" icon={<BookOpenCheck className="h-4 w-4" />} label="Courses covered" value={num(overview.supportedCourseCount)} detail={gaps ? `${plural(gaps, 'course')} with no free guide` : 'Every busy course has a free guide'} />
        <Kpi tone="turmeric" icon={<GraduationCap className="h-4 w-4" />} label="Guided enrolments" value={num(overview.activeEnrollmentCount)} detail={`${num(overview.completedEnrollmentCount)} completed with a guide`} />
        <Kpi tone="coral" icon={<CircleAlert className="h-4 w-4" />} label="Waiting for a guide" value={num(overview.unassignedActiveEnrollmentCount)} detail={overview.unassignedActiveEnrollmentCount ? <Link href="/admin#guide-pool" className="font-semibold text-accent hover:underline">Assign from the guide pool</Link> : 'Nobody is waiting'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:items-start">
        <div className="grid min-w-0 gap-4">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="coverage-heading" data-testid="panel-coverage">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 sm:px-5">
            <div className="flex items-start gap-2.5"><span className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-secondary text-primary" aria-hidden><Network className="h-4 w-4" /></span>
              <div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">By course</p><h3 id="coverage-heading" className="font-display text-base font-bold text-primary sm:text-lg">Coverage</h3></div></div>
            <Legend items={[{ label: 'Guide available', className: 'rounded-full bg-[hsl(var(--ledger))]' }, { label: 'With a guide', className: 'bg-primary' }, { label: 'No guide yet', className: 'bg-accent' }]} />
          </div>
          {coverage.length > COVERAGE_PREVIEW && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/30 px-4 py-2.5 sm:px-5">
            <p className="text-xs text-muted-foreground">{plural(coverage.length, 'course')} · sorted by need: courses with no free guide first</p>
            <label className="relative block w-full sm:w-56"><span className="sr-only">Find a course</span><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={courseQuery} onChange={(e) => setCourseQuery(e.target.value)} placeholder="Find a course" className="h-9 w-full rounded-full border border-input bg-card pl-8 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="input-coverage-search" /></label>
          </div>}
          {visible.length ? <ol className="divide-y divide-border">{visible.map((course) => <CoverageRow key={course.courseId} course={course} maxActive={maxActive} />)}</ol>
            : <p className="p-5 text-sm text-muted-foreground">{term ? `No course matches “${courseQuery}”.` : 'Coverage appears once guides are given courses or learners enrol.'}</p>}
          {!term && matching.length > COVERAGE_PREVIEW && <button type="button" onClick={() => setShowAll((v) => !v)} className="flex w-full items-center justify-center gap-1.5 border-t border-border px-4 py-3 text-sm font-semibold text-primary hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-expanded={showAll} data-testid="button-coverage-toggle">
            {showAll ? 'Show fewer courses' : `Show all ${matching.length} courses`}<ChevronDown className={`h-4 w-4 transition-transform ${showAll ? 'rotate-180' : ''}`} />
          </button>}
        </section>
          <Panel kicker="Assigned pathways" title="Active and completed" icon={<GraduationCap className="h-4 w-4" />} action={<span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold tabular-nums text-primary">{num(total)}</span>}>
            {total ? <>
              <SplitBar active={overview.activeEnrollmentCount} completed={overview.completedEnrollmentCount} label={`${overview.activeEnrollmentCount} active and ${overview.completedEnrollmentCount} completed`} />
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-secondary/50 p-3"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden />Active</dt><dd className="mt-1 font-display text-xl font-black tabular-nums text-primary">{num(overview.activeEnrollmentCount)} <span className="text-xs font-semibold text-muted-foreground">{share(overview.activeEnrollmentCount, total)}%</span></dd></div>
                <div className="rounded-xl bg-secondary/50 p-3"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-[hsl(var(--ledger))]" aria-hidden />Completed</dt><dd className="mt-1 font-display text-xl font-black tabular-nums text-primary">{num(overview.completedEnrollmentCount)} <span className="text-xs font-semibold text-muted-foreground">{share(overview.completedEnrollmentCount, total)}%</span></dd></div>
              </dl>
            </> : <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No enrolments are assigned to guides yet.</p>}
          </Panel>
        </div>

        <div className="grid gap-4">
          <Panel kicker="Current assignments" title="Workload by guide" icon={<Scale className="h-4 w-4" />} action={<span className="text-xs text-muted-foreground">Top {overview.topGuidesByActiveEnrolments.length}</span>}>
            {overview.topGuidesByActiveEnrolments.length ? <ol className="space-y-3" data-testid="list-guide-workload">
              {overview.topGuidesByActiveEnrolments.map((guide) => <li key={guide.guideId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3" data-testid={`row-guide-workload-${guide.guideId}`}>
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-primary"><span className="truncate">{guide.guideName}</span>{!guide.availableForAssignments && <span className="shrink-0 text-[10px] font-bold uppercase text-muted-foreground">· paused</span>}</p>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${guide.activeEnrollmentCount} active enrolments`}>
                    <div className={`h-full rounded-full ${guide.availableForAssignments ? 'bg-primary' : 'bg-primary/40'}`} style={{ width: `${(guide.activeEnrollmentCount / maxWorkload) * 100}%` }} />
                  </div>
                </div>
                <p className="text-right"><span className="font-display text-lg font-black tabular-nums text-primary">{guide.activeEnrollmentCount}</span><span className="block text-[10px] text-muted-foreground">{plural(guide.activeLearnerCount, 'learner')}</span></p>
              </li>)}
            </ol> : <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No active enrolments are assigned to guides yet.</p>}
            <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">Compares current assignment counts only. It is not a workload limit or a measure of guide performance.</p>
          </Panel>
        </div>
      </div>
    </section>
  </>;
}

function GuideRow({ guide }: { guide: SuperadminGuideOverview }) {
  const chips = [
    ...guide.courses.filter((c) => c.isSupported).map((c) => ({ id: c.courseId, title: c.courseTitle, badge: c.activeLearnerCount })),
    ...guide.courses.filter((c) => !c.isSupported).map((c) => ({ id: c.courseId, title: c.courseTitle, badge: c.activeLearnerCount, outside: true })),
  ];
  return (
    <li className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1.1fr)_7.75rem_11.5rem_minmax(0,1.8fr)_5.5rem] lg:items-center lg:gap-4 lg:px-5 lg:py-3.5" data-testid={`card-superadmin-guide-${guide.id}`}>
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={guide.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-primary">{guide.name}</p>
          <p className="truncate text-xs text-muted-foreground">{guide.email}</p>
        </div>
        <span className="lg:hidden"><AssignmentBadge available={guide.availableForAssignments} /></span>
      </div>
      <div className="hidden lg:block"><AssignmentBadge available={guide.availableForAssignments} /></div>
      <dl className="grid grid-cols-3 gap-1.5 text-center">
        {[{ label: 'Learners', value: guide.activeLearnerCount }, { label: 'Active', value: guide.activeEnrollmentCount }, { label: 'Done', value: guide.completedEnrollmentCount }].map((m) => <div key={m.label} className="rounded-lg bg-secondary/50 px-1 py-1.5">
          <dt className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">{m.label}</dt><dd className="font-display text-base font-black tabular-nums text-primary">{num(m.value)}</dd>
        </div>)}
      </dl>
      <div className="min-w-0"><CourseChips items={chips} max={2} testid={`list-guide-courses-${guide.id}`} /></div>
      <p className="text-xs text-muted-foreground lg:text-right"><span className="lg:sr-only">Joined </span>{fmtDate(guide.createdAt)}</p>
    </li>
  );
}

export default function SuperadminGuidesPage() {
  useTitle('Guide overview');
  const { user } = useAuth();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [availability, setAvailability] = useState<ListSuperadminGuidesAvailability>('all');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const updateSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setSearch(value.trim().slice(0, 120)); setPage(1); }, 300);
  };
  const params = { search: search || undefined, page, availability: availability === 'all' ? undefined : availability };
  const query = useListSuperadminGuides(params, {
    query: { enabled: !!user?.isSuperadmin, queryKey: getListSuperadminGuidesQueryKey(params), placeholderData: (previous) => previous },
  });

  const gate = SuperadminGate({ next: '/superadmin/guides' });
  if (gate) return gate;

  const data = query.data;
  const o = data?.overview;
  const pages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  const perGuide = o && o.availableGuideCount ? Math.round((o.activeEnrollmentCount / o.availableGuideCount) * 10) / 10 : null;

  return <main className="mx-auto max-w-7xl space-y-8 p-4 sm:p-8" data-testid="page-superadmin-guides">
    <OpsHero
      kicker="Guide oversight" icon={<UserRoundCheck className="h-4 w-4" />} title="Guide overview" testid="text-guides-title"
      summary={o ? <>{plural(o.guideCount, 'guide')}, {num(o.availableGuideCount)} taking new learners · {o.unassignedActiveEnrollmentCount ? `${plural(o.unassignedActiveEnrollmentCount, 'enrolment')} waiting for a guide` : 'nobody is waiting for a guide'}.</> : 'Guide accounts, assignment availability, course coverage and learner activity.'}
      stats={o ? [
        { label: 'Guides', value: num(o.guideCount) },
        { label: 'Available', value: num(o.availableGuideCount) },
        { label: 'Learners per free guide', short: 'Per guide', value: perGuide === null ? '—' : num(perGuide) },
      ] : undefined}
      actions={<>
        <HeroLink href="/superadmin" icon={<ArrowRight className="h-4 w-4 rotate-180" />} testid="link-back-superadmin">Platform overview</HeroLink>
        <HeroLink href="/admin#guide-pool" icon={<UsersRound className="h-4 w-4" />} testid="link-hero-guide-pool">Guide pool</HeroLink>
      </>}
    />

    {query.isLoading ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">{[0, 1, 2, 3].map((n) => <SkeletonBlock key={n} className="h-32" />)}</div>
      : o ? <GuideAnalytics overview={o} /> : null}

    <section className="space-y-4" aria-labelledby="guide-directory-heading">
      <SectionHead index="02" kicker="Directory" title="Every guide" id="guide-directory-heading"
        aside={data && <span className="text-xs font-semibold text-muted-foreground">{plural(data.matchCount, 'guide')}{search || availability !== 'all' ? ' match' : ''}</span>} />
      <GuideProvisioning />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <label className="relative block w-full lg:max-w-sm">
        <span className="sr-only">Search guide name or email</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={draft} onChange={(event) => updateSearch(event.target.value)} maxLength={120} placeholder="Search guide name or email" className="h-11 rounded-full bg-card pl-9" data-testid="input-superadmin-guide-search" />
      </label>
      <FilterChips label="Availability" value={availability} onChange={(next) => { setAvailability(next); setPage(1); }} options={[
        { value: 'all', label: 'All guides', count: o?.guideCount },
        { value: 'available', label: 'Available', count: o?.availableGuideCount },
        { value: 'paused', label: 'Not accepting', count: o?.unavailableGuideCount },
      ]} />
      </div>

      {query.isLoading ? <div className="space-y-2" aria-label="Loading guides" aria-busy="true">{[0, 1, 2, 3].map((n) => <SkeletonBlock key={n} className="h-20" />)}</div>
        : query.isError || !data ? <ErrorPanel title="Guide overview is unavailable" message={errMsg(query.error)} onRetry={() => query.refetch()} />
          : data.guides.length === 0 ? <EmptyPanel title={search || availability !== 'all' ? 'No guides match' : 'No guides yet'} icon={<UsersRound className="h-6 w-6" />}><p>{search || availability !== 'all' ? 'Try another name or email, or change the availability filter.' : 'Guide accounts appear here once they are created.'}</p></EmptyPanel>
            : <>
              <div className={`overflow-hidden rounded-2xl border border-border bg-card transition-opacity ${query.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
                <div className="hidden grid-cols-[minmax(0,1.1fr)_7.75rem_11.5rem_minmax(0,1.8fr)_5.5rem] gap-4 border-b border-border bg-secondary/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground lg:grid" aria-hidden>
                  <span>Guide</span><span>Status</span><span>Current load</span><span>Courses covered</span><span className="text-right">Joined</span>
                </div>
                <ul className="divide-y divide-border" data-testid="table-superadmin-guides">{data.guides.map((guide) => <GuideRow key={guide.id} guide={guide} />)}</ul>
              </div>
              <Pager page={data.page} pages={pages} onPage={setPage} busy={query.isFetching} testid="superadmin-guides" />
            </>}
    </section>
  </main>;
}
