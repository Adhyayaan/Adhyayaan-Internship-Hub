import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, BookOpen, CircleAlert, GraduationCap, Hourglass, Layers3, Search, Sprout, UserRoundCheck, UserRoundX, Users } from 'lucide-react';
import { useListSuperadminEnrollments, type ListSuperadminEnrollmentsFilter, type SuperadminEnrollmentSummary, type SuperadminStudentCourse } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock, fmtDate } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { Avatar, DAY, Kpi, Panel, daysBetween, fromKey, startOfToday } from '@/components/guide/insights';
import { FilterChips, HeroLink, Legend, Meter, OpsHero, Pager, SectionHead, SplitBar, SuperadminGate, num, plural, share } from '@/components/superadmin/parts';

const QUIET_DAYS = 14;

/** Mirrors the server's quiet rule: active, older than 14 days, no logbook entry in the last 14 days. */
function quietDays(course: SuperadminStudentCourse) {
  if (course.status === 'completed') return null;
  const today = startOfToday();
  if (today.getTime() - new Date(course.createdAt).getTime() < QUIET_DAYS * DAY) return null;
  const since = course.lastLogDate ? daysBetween(fromKey(course.lastLogDate), today) : daysBetween(new Date(new Date(course.createdAt).setHours(0, 0, 0, 0)), today);
  return since >= QUIET_DAYS ? since : null;
}

function lastLogText(course: SuperadminStudentCourse) {
  if (!course.lastLogDate) return 'No logbook entry yet';
  const days = daysBetween(fromKey(course.lastLogDate), startOfToday());
  return `Last logbook ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
}

function StatusChip({ course }: { course: SuperadminStudentCourse }) {
  if (course.status === 'completed') return <span className="ledger-chip rounded-full px-2.5 py-1 text-[11px] font-bold">Completed</span>;
  const quiet = quietDays(course);
  if (quiet !== null) return <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--turmeric)/.25)] px-2.5 py-1 text-[11px] font-bold text-primary"><Hourglass className="h-3 w-3" />Quiet {quiet} days</span>;
  return <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold capitalize text-primary">{course.status.replace(/_/g, ' ')}</span>;
}

function EnrolmentRow({ course }: { course: SuperadminStudentCourse }) {
  const modules = share(course.completedModules, course.totalModules);
  const hours = Math.min(100, share(course.loggedHours, course.hours));
  return (
    <section className="grid gap-3 px-4 py-3 sm:px-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto] xl:items-center xl:gap-5" data-testid={`row-superadmin-enrollment-${course.enrollmentId}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 font-bold text-primary">{course.courseTitle}</h3><StatusChip course={course} /></div>
        <p className="mt-1 text-xs text-muted-foreground">{course.hours}-hour pathway · enrolled {fmtDate(course.createdAt)} · {lastLogText(course)}</p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-xs">
          {course.guideName
            ? <><span className="text-muted-foreground">Guide</span><span className="font-semibold text-primary">{course.guideName}</span></>
            : course.status === 'completed' ? <span className="text-muted-foreground">No guide was assigned</span>
              : <span className="inline-flex items-center gap-1 font-semibold text-accent"><UserRoundX className="h-3.5 w-3.5" />Needs a guide</span>}
        </p>
      </div>
      <div className="grid gap-2">
        <Meter label="Modules" value={`${course.completedModules}/${course.totalModules} · ${modules}%`} percent={modules} tone="navy" size="sm" />
        <Meter label="Practical hours" value={`${num(course.loggedHours)}/${course.hours} h`} percent={hours} tone="teal" size="sm" />
      </div>
      <Link href={`/superadmin/courses/${course.courseId}`} className="-ml-3 inline-flex min-h-9 items-center gap-1.5 justify-self-start rounded-full px-3 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:ml-0 xl:justify-self-end" data-testid={`link-course-book-${course.enrollmentId}`}>
        <BookOpen className="h-4 w-4 text-accent" />Course book
      </Link>
    </section>
  );
}

function Overview({ summary, onFilter }: { summary: SuperadminEnrollmentSummary; onFilter: (filter: ListSuperadminEnrollmentsFilter) => void }) {
  const maxCourse = Math.max(1, ...summary.courses.map((c) => c.activeCount + c.completedCount));
  return (
    <section className="space-y-3" aria-labelledby="enrolment-overview-heading">
      <SectionHead index="01" kicker="Overview" title="Enrolment health" id="enrolment-overview-heading" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi tone="navy" icon={<GraduationCap className="h-4 w-4" />} label="Active enrolments" value={num(summary.activeCount)} detail={`${plural(summary.studentCount, 'student')} enrolled`} />
        <Kpi tone="teal" icon={<Sprout className="h-4 w-4" />} label="Completed" value={num(summary.completedCount)} detail={`${share(summary.completedCount, summary.enrollmentCount)}% of ${num(summary.enrollmentCount)} enrolments`} />
        <Kpi tone="turmeric" icon={<Layers3 className="h-4 w-4" />} label="Average modules done" value={`${Math.round(summary.averageModuleCompletion)}%`} detail={`${num(summary.loggedHours)} practical hours logged`} />
        <Kpi tone="coral" icon={<CircleAlert className="h-4 w-4" />} label="Need attention" value={num(summary.unassignedCount + summary.quietCount)} detail={`${num(summary.unassignedCount)} need a guide · ${num(summary.quietCount)} quiet`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <Panel kicker="By course" title="Enrolments and progress" icon={<Layers3 className="h-4 w-4" />} action={<Legend items={[{ label: 'Active', className: 'bg-primary' }, { label: 'Completed', className: 'bg-[hsl(var(--ledger))]' }]} />}>
          {summary.courses.length ? <ol className="space-y-3" data-testid="list-enrolment-courses">
            {summary.courses.map((course) => <li key={course.courseId} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_6.5rem] sm:items-end" data-testid={`row-enrolment-course-${course.courseId}`}>
              <div className="min-w-0">
                <p className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate font-semibold text-primary">{course.title}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{num(course.activeCount)} active · {num(course.completedCount)} done</span></p>
                <div className="mt-1.5" style={{ width: `${Math.max(14, ((course.activeCount + course.completedCount) / maxCourse) * 100)}%` }}>
                  <SplitBar active={course.activeCount} completed={course.completedCount} label={`${course.activeCount} active and ${course.completedCount} completed`} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground sm:text-right"><span className="font-display text-lg font-black tabular-nums text-primary">{Math.round(course.averageModuleCompletion)}%</span> <span className="sm:block">modules done</span></p>
            </li>)}
          </ol> : <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">Courses appear here once students enrol.</p>}
        </Panel>
        <Panel kicker="Follow up" title="Who needs attention" icon={<CircleAlert className="h-4 w-4" />}>
          <div className="grid gap-2">
            {[
              { filter: 'unassigned' as const, icon: UserRoundX, label: 'Need a guide', detail: 'Active enrolments with no guide assigned', count: summary.unassignedCount },
              { filter: 'quiet' as const, icon: Hourglass, label: `Quiet for ${QUIET_DAYS}+ days`, detail: `No logbook entry in the last ${QUIET_DAYS} days`, count: summary.quietCount },
            ].map((item) => <button key={item.filter} type="button" onClick={() => onFilter(item.filter)} disabled={!item.count}
              className="group flex items-center gap-3 rounded-xl border border-border bg-background/60 p-3 text-left transition-colors hover:border-accent/40 hover:bg-accent/[.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:border-border disabled:hover:bg-background/60" data-testid={`attention-${item.filter}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${item.count ? 'bg-accent/10 text-accent' : 'bg-secondary text-muted-foreground'}`}><item.icon className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-primary">{item.label}</span><span className="block text-xs text-muted-foreground">{item.detail}</span></span>
              <span className="font-display text-xl font-black tabular-nums text-primary">{num(item.count)}</span>
              {item.count > 0 && <ArrowRight className="h-4 w-4 shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />}
            </button>)}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Select a row to list those students below.</p>
        </Panel>
      </div>
    </section>
  );
}

export default function SuperadminStudentsPage() {
  useTitle('Student enrolments');
  const { user } = useAuth();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ListSuperadminEnrollmentsFilter>('all');
  const [page, setPage] = useState(1);
  const timer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const updateSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setSearch(value.trim().slice(0, 120)); setPage(1); }, 300);
  };
  const chooseFilter = (next: ListSuperadminEnrollmentsFilter, scroll = false) => {
    setFilter(next);
    setPage(1);
    if (scroll) listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const params = { search: search || undefined, page, filter: filter === 'all' ? undefined : filter };
  const query = useListSuperadminEnrollments(params, { query: { enabled: !!user?.isSuperadmin, placeholderData: (previous) => previous } });

  const gate = SuperadminGate({ next: '/superadmin/enrollments' });
  if (gate) return gate;

  const data = query.data;
  const s = data?.summary;
  const pages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  const narrowed = !!search || filter !== 'all';

  return <div className="min-w-0 space-y-5" data-testid="page-superadmin-students">
    <OpsHero
      kicker="Learner oversight" icon={<Users className="h-4 w-4" />} title="Student enrolments" testid="text-students-title"
      summary={s ? <>{plural(s.studentCount, 'student')} in {plural(s.enrollmentCount, 'enrolment')} · on average {Math.round(s.averageModuleCompletion)}% of modules done{s.unassignedCount + s.quietCount ? ` · ${num(s.unassignedCount + s.quietCount)} need attention` : ''}.</> : 'Each learner’s courses, assigned guides and progress.'}
      stats={s ? [
        { label: 'Students', value: num(s.studentCount) },
        { label: 'Active', value: num(s.activeCount) },
        { label: 'Hours logged', short: 'Hours', value: num(s.loggedHours) },
      ] : undefined}
      actions={<>
        <HeroLink href="/superadmin" icon={<ArrowRight className="h-4 w-4 rotate-180" />} testid="link-back-superadmin">Platform overview</HeroLink>
        <HeroLink href="/superadmin/guides" icon={<UserRoundCheck className="h-4 w-4" />} testid="link-hero-guides">Guide overview</HeroLink>
      </>}
    />

    {query.isLoading && !data ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">{[0, 1, 2, 3].map((n) => <SkeletonBlock key={n} className="h-32" />)}</div>
      : s ? <Overview summary={s} onFilter={(next) => chooseFilter(next, true)} /> : null}

    <section ref={listRef} className="scroll-mt-24 space-y-3" aria-labelledby="student-directory-heading">
      <SectionHead index="02" kicker="Directory" title="Students and their pathways" id="student-directory-heading"
        aside={data && <span className="text-xs font-semibold text-muted-foreground" data-testid="text-student-match-count">{plural(data.matchCount, 'student')}{narrowed ? ' match' : ''}</span>} />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <label className="relative block w-full lg:max-w-sm">
          <span className="sr-only">Search students, courses or guides</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={draft} onChange={(event) => updateSearch(event.target.value)} maxLength={120} placeholder="Search learner, course or guide" className="h-10 rounded-full bg-card pl-9" data-testid="input-superadmin-student-search" />
        </label>
        <FilterChips label="Enrolment state" value={filter} onChange={(next) => chooseFilter(next)} options={[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active', count: s?.activeCount },
          { value: 'completed', label: 'Completed', count: s?.completedCount },
          { value: 'unassigned', label: 'Needs a guide', count: s?.unassignedCount, tone: 'coral' },
          { value: 'quiet', label: `Quiet ${QUIET_DAYS}+ days`, count: s?.quietCount, tone: 'coral' },
        ]} />
      </div>

      {query.isLoading && !data ? <div className="space-y-4" aria-label="Loading student enrolments" aria-busy="true">{[0, 1, 2].map((n) => <SkeletonBlock key={n} className="h-52" />)}</div>
        : query.isError || !data ? <ErrorPanel title="Student enrolments are unavailable" message={errMsg(query.error)} onRetry={() => query.refetch()} />
          : data.students.length === 0 ? <EmptyPanel title={narrowed ? 'No students match' : 'No enrolments yet'} icon={<GraduationCap className="h-6 w-6" />}><p>{narrowed ? 'Try another name, course or guide, or clear the filter.' : 'Students appear here after they enrol.'}</p></EmptyPanel>
            : <>
              <div className={`space-y-3 transition-opacity ${query.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
                {data.students.map((student) => {
                  const needs = student.enrollments.filter((c) => (c.status !== 'completed' && !c.guideName) || quietDays(c) !== null).length;
                  return <article key={student.studentId} className="grid overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-[17rem_minmax(0,1fr)]" data-testid={`card-superadmin-student-${student.studentId}`}>
                    <header className="flex flex-col gap-3 border-b border-border bg-secondary/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 lg:flex-col lg:items-stretch lg:justify-start lg:border-b-0 lg:border-r lg:py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={student.studentName} />
                        <div className="min-w-0">
                          <h3 className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-display text-base font-bold leading-snug text-primary"><span className="min-w-0 break-words">{student.studentName}</span>{needs > 0 && <span className="rounded-full bg-accent/10 px-2 py-0.5 font-sans text-[10px] font-bold text-accent">{needs} to follow up</span>}</h3>
                          <p className="truncate text-xs text-muted-foreground">{student.studentEmail}</p>
                          <p className="truncate text-xs text-muted-foreground">{student.college || 'College not added'}{student.discipline ? ` · ${student.discipline}` : ''} · {plural(student.enrollments.length, 'pathway')}</p>
                        </div>
                      </div>
                      <Link href={`/admin/learners/${student.studentId}`} className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-primary transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:self-start" data-testid={`link-superadmin-student-detail-${student.studentId}`}>
                        Progress &amp; reports<ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </header>
                    <div className="min-w-0 divide-y divide-border">{student.enrollments.map((course) => <EnrolmentRow key={course.enrollmentId} course={course} />)}</div>
                  </article>;
                })}
              </div>
              <Pager page={data.page} pages={pages} onPage={setPage} busy={query.isFetching} testid="superadmin-students" />
            </>}
    </section>
  </div>;
}
