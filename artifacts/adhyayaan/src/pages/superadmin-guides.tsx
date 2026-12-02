import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpenCheck, ChartNoAxesCombined, ChevronLeft, ChevronRight, GraduationCap, Search, ShieldCheck, UserRoundCheck, UsersRound } from 'lucide-react';
import { getListSuperadminGuidesQueryKey, useListSuperadminGuides } from '@workspace/api-client-react';
import type { SuperadminGuideAnalytics } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock, fmtDate } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { GuideProvisioning } from '@/pages/guide-provisioning';

function AssignmentBadge({ available }: { available: boolean }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${available ? 'ledger-chip' : 'bg-secondary text-muted-foreground'}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${available ? 'bg-[hsl(var(--ledger))]' : 'bg-muted-foreground'}`} />
    {available ? 'Available' : 'Not accepting'}
  </span>;
}

function CourseCoverage({ guideId, courses }: { guideId: string; courses: Array<{ courseId: string; courseTitle: string; isSupported: boolean; enrollmentCount: number; activeEnrollmentCount: number; completedEnrollmentCount: number; activeLearnerCount: number }> }) {
  if (!courses.length) return <span className="text-sm text-muted-foreground">No course coverage set</span>;
  const coveredCount = courses.filter((course) => course.isSupported).length;
  const assignedCount = courses.filter((course) => course.enrollmentCount > 0).length;
  return <details className="max-w-md">
    <summary className="cursor-pointer list-inside rounded-lg px-1 py-1 text-sm font-semibold text-primary hover:text-accent" data-testid={`summary-guide-courses-${guideId}`}>
      {coveredCount} covered · {assignedCount} with learners
    </summary>
    <ul className="mt-2 space-y-2 border-l border-border pl-3">
      {courses.map((course) => <li key={course.courseId} className="min-w-0">
        <p className="break-words text-sm font-semibold text-primary">{course.courseTitle}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {course.isSupported ? 'Current coverage' : 'Assigned outside current coverage'} · {course.activeLearnerCount} active {course.activeLearnerCount === 1 ? 'learner' : 'learners'} · {course.activeEnrollmentCount} active / {course.completedEnrollmentCount} completed enrolments
        </p>
      </li>)}
    </ul>
  </details>;
}

function GuideAnalytics({ overview }: { overview: SuperadminGuideAnalytics }) {
  const totalEnrolments = overview.activeEnrollmentCount + overview.completedEnrollmentCount;
  const completedShare = totalEnrolments ? Math.round((overview.completedEnrollmentCount / totalEnrolments) * 100) : 0;
  const activeShare = totalEnrolments ? 100 - completedShare : 0;
  const maxActive = Math.max(1, ...overview.topGuidesByActiveEnrolments.map((guide) => guide.activeEnrollmentCount));

  return <section className="space-y-4" aria-labelledby="guide-analytics-heading" data-testid="panel-superadmin-guide-analytics">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">Programme signals</p>
        <h2 id="guide-analytics-heading" className="mt-1 font-display text-xl font-black text-primary sm:text-2xl">Guide capacity and assigned work</h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Pool-wide totals include every guide, not only the current search results or page.</p>
      </div>
      <ChartNoAxesCombined className="hidden h-5 w-5 text-[hsl(var(--ledger))] sm:block" aria-hidden="true" />
    </div>

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { label: 'Guide accounts', value: overview.guideCount, note: 'Platform total', icon: UsersRound },
        { label: 'Available to match', value: overview.availableGuideCount, note: `${overview.unavailableGuideCount} not accepting`, icon: UserRoundCheck },
        { label: 'Courses covered', value: overview.supportedCourseCount, note: 'Across the guide pool', icon: BookOpenCheck },
        { label: 'Active enrolments', value: overview.activeEnrollmentCount, note: `${overview.completedEnrollmentCount.toLocaleString('en-IN')} completed`, icon: GraduationCap },
      ].map((metric) => (
        <article key={metric.label} className="ink-card min-w-0 p-3.5 sm:p-4" data-testid={`card-guide-analytics-${metric.label.toLowerCase().replaceAll(' ', '-')}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-bold uppercase leading-snug tracking-wide text-muted-foreground sm:text-xs">{metric.label}</p>
            <metric.icon className="h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-black tabular-nums text-primary sm:text-3xl">{metric.value.toLocaleString('en-IN')}</p>
          <p className="mt-1 text-[10px] leading-snug text-muted-foreground sm:text-xs">{metric.note}</p>
        </article>
      ))}
    </div>

    <div className="grid gap-4 xl:grid-cols-[.85fr_1.15fr]">
      <article className="ink-card min-w-0 p-4 sm:p-5" aria-labelledby="guide-enrolment-status-heading">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-accent">Assigned pathways</p>
            <h3 id="guide-enrolment-status-heading" className="mt-1 font-bold text-primary">Active and completed</h3>
          </div>
          <span className="rounded-lg bg-secondary px-2.5 py-1.5 text-xs font-bold tabular-nums text-primary">{totalEnrolments.toLocaleString('en-IN')} total</span>
        </div>
        <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${overview.activeEnrollmentCount} active and ${overview.completedEnrollmentCount} completed enrolments`}>
          {overview.activeEnrollmentCount > 0 && <span className="bg-accent" style={{ width: `${activeShare}%` }} />}
          {overview.completedEnrollmentCount > 0 && <span className="bg-[hsl(var(--ledger))]" style={{ width: `${completedShare}%` }} />}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-accent/[.07] p-3">
            <p className="text-xs font-semibold text-muted-foreground">Active</p>
            <p className="mt-1 font-display text-2xl font-black tabular-nums text-primary">{overview.activeEnrollmentCount.toLocaleString('en-IN')}</p>
            <p className="text-xs text-muted-foreground">{activeShare}% of guide-assigned enrolments</p>
          </div>
          <div className="rounded-xl bg-[hsl(var(--ledger-soft))]/70 p-3">
            <p className="text-xs font-semibold text-muted-foreground">Completed</p>
            <p className="mt-1 font-display text-2xl font-black tabular-nums text-primary">{overview.completedEnrollmentCount.toLocaleString('en-IN')}</p>
            <p className="text-xs text-muted-foreground">{completedShare}% of guide-assigned enrolments</p>
          </div>
        </div>
      </article>

      <article className="ink-card min-w-0 p-4 sm:p-5" aria-labelledby="guide-workload-heading">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[hsl(var(--ledger))]">Current assignments</p>
            <h3 id="guide-workload-heading" className="mt-1 font-bold text-primary">Guides with the most active enrolments</h3>
          </div>
          <span className="text-xs text-muted-foreground">Top {overview.topGuidesByActiveEnrolments.length}</span>
        </div>
        {overview.topGuidesByActiveEnrolments.length ? (
          <ol className="mt-4 space-y-3" data-testid="list-guide-workload">
            {overview.topGuidesByActiveEnrolments.map((guide, index) => (
              <li key={guide.guideId} className="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2.5" data-testid={`row-guide-workload-${guide.guideId}`}>
                <span className="font-mono text-xs font-bold text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <p className="min-w-0 max-w-full truncate text-sm font-semibold text-primary">{guide.guideName}</p>
                    <AssignmentBadge available={guide.availableForAssignments} />
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${guide.activeEnrollmentCount} active enrolments`}>
                    <div className="h-full rounded-full bg-[hsl(var(--ledger))]" style={{ width: `${guide.activeEnrollmentCount / maxActive * 100}%` }} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-black tabular-nums text-primary">{guide.activeEnrollmentCount}</p>
                  <p className="text-[10px] text-muted-foreground">active · {guide.activeLearnerCount} learners</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 rounded-xl bg-secondary/40 p-4 text-sm leading-relaxed text-muted-foreground">No active enrolments are assigned to guides yet. New assignments will appear here.</p>
        )}
        <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">This compares current assignment counts. It does not set a workload limit or indicate guide performance.</p>
      </article>
    </div>
  </section>;
}

export default function SuperadminGuidesPage() {
  useTitle('Guide overview');
  const { user, isLoading: sessionLoading } = useAuth();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const updateSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSearch(value.trim().slice(0, 120));
      setPage(1);
    }, 300);
  };
  const query = useListSuperadminGuides({ search: search || undefined, page }, {
    query: { enabled: !!user?.isSuperadmin, queryKey: getListSuperadminGuidesQueryKey({ search: search || undefined, page }), placeholderData: (previous) => previous },
  });

  if (sessionLoading) return <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-8" aria-busy="true">{[0, 1, 2].map((n) => <SkeletonBlock key={n} className="h-32" />)}</div>;
  if (!user?.isSuperadmin) return <div className="mx-auto max-w-xl p-4 sm:p-8"><EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>The guide overview is limited to platform Superadmins.</p></EmptyPanel></div>;

  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  return <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8" data-testid="page-superadmin-guides">
    <header className="rise flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-accent"><span className="h-px w-6 bg-accent" />Guide oversight</p>
        <h1 className="mt-2 font-display text-3xl font-black leading-tight text-primary sm:text-4xl">Guide overview</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">Review each guide’s account, assignment availability, course coverage and learner activity. Expand course coverage for course-by-course enrolment counts.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="min-h-11 bg-card" data-testid="link-back-superadmin">
          <Link href="/superadmin"><ArrowLeft className="mr-2 h-4 w-4" />Platform overview</Link>
        </Button>
        <div className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-primary">
          <UsersRound className="h-4 w-4 text-[hsl(var(--ledger))]" />
          {data ? `${data.matchCount.toLocaleString('en-IN')} ${data.matchCount === 1 ? 'guide' : 'guides'}` : 'Guide records'}
        </div>
      </div>
    </header>

    {data?.overview && <GuideAnalytics overview={data.overview} />}

    <GuideProvisioning />

    <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-label="Search guides">
      <label className="relative block w-full sm:max-w-md">
        <span className="sr-only">Search guide name or email</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={draft} onChange={(event) => updateSearch(event.target.value)} maxLength={120} placeholder="Search guide name or email" className="h-11 pl-9" data-testid="input-superadmin-guide-search" />
      </label>
      <p className="text-xs text-muted-foreground">Guide totals are based on learner enrolments assigned to each guide.</p>
    </section>

    {query.isLoading ? <div className="space-y-3" aria-label="Loading guide overview" aria-busy="true">{[0, 1, 2].map((n) => <SkeletonBlock key={n} className="h-40" />)}</div>
      : query.isError || !data ? <ErrorPanel title="Guide overview is unavailable" message={errMsg(query.error)} onRetry={() => query.refetch()} />
        : data.guides.length === 0 ? <EmptyPanel title={search ? 'No guides match this search' : 'No guides yet'} icon={<UsersRound className="h-6 w-6" />}><p>{search ? 'Try another guide name or email address.' : 'Guide accounts will appear here after they are created and added to the guide pool.'}</p></EmptyPanel>
          : <>
            <div className={`hidden overflow-x-auto rounded-2xl border border-border bg-card md:block ${query.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
              <table className="w-full min-w-[980px] border-collapse text-left" data-testid="table-superadmin-guides">
                <thead className="bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-bold">Guide</th>
                    <th scope="col" className="px-4 py-3 font-bold">Assignment status</th>
                    <th scope="col" className="px-4 py-3 font-bold">Course coverage</th>
                    <th scope="col" className="px-4 py-3 font-bold">Active learners</th>
                    <th scope="col" className="px-4 py-3 font-bold">Enrolments</th>
                    <th scope="col" className="px-4 py-3 font-bold">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.guides.map((guide) => <tr key={guide.id} className="align-top hover:bg-secondary/20" data-testid={`row-superadmin-guide-${guide.id}`}>
                    <td className="min-w-56 px-4 py-4">
                      <p className="font-semibold text-primary">{guide.name}</p>
                      <p className="mt-1 break-all text-sm text-muted-foreground">{guide.email}</p>
                    </td>
                    <td className="px-4 py-4"><AssignmentBadge available={guide.availableForAssignments} /></td>
                    <td className="max-w-md px-4 py-4"><CourseCoverage guideId={guide.id} courses={guide.courses} /></td>
                    <td className="px-4 py-4"><p className="font-display text-xl font-black text-primary">{guide.activeLearnerCount}</p><p className="text-xs text-muted-foreground">learners with active enrolments</p></td>
                    <td className="min-w-40 px-4 py-4">
                      <p className="font-semibold text-primary">{guide.enrollmentCount} total</p>
                      <p className="mt-1 text-xs text-muted-foreground">{guide.activeEnrollmentCount} active · {guide.completedEnrollmentCount} completed</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-sm text-muted-foreground">{fmtDate(guide.createdAt)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>

            <div className={`space-y-3 md:hidden ${query.isFetching ? 'opacity-60' : ''}`} aria-live="polite">
              {data.guides.map((guide) => <article key={guide.id} className="ink-card min-w-0 p-4" data-testid={`card-superadmin-guide-${guide.id}`}>
                <header className="flex min-w-0 items-start justify-between gap-3 border-b border-border pb-3">
                  <div className="min-w-0">
                    <h2 className="break-words font-display text-lg font-bold text-primary">{guide.name}</h2>
                    <p className="mt-1 break-all text-sm text-muted-foreground">{guide.email}</p>
                  </div>
                  <AssignmentBadge available={guide.availableForAssignments} />
                </header>
                <div className="grid grid-cols-3 gap-2 py-3 text-center">
                  <div className="rounded-lg bg-secondary/50 p-2"><p className="text-lg font-black text-primary">{guide.activeLearnerCount}</p><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Learners</p></div>
                  <div className="rounded-lg bg-secondary/50 p-2"><p className="text-lg font-black text-primary">{guide.activeEnrollmentCount}</p><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Active</p></div>
                  <div className="rounded-lg bg-secondary/50 p-2"><p className="text-lg font-black text-primary">{guide.completedEnrollmentCount}</p><p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Completed</p></div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>{guide.enrollmentCount} total enrolments</span><span>Joined {fmtDate(guide.createdAt)}</span>
                </div>
                <div className="mt-3 rounded-lg border border-border px-3 py-2"><CourseCoverage guideId={`${guide.id}-mobile`} courses={guide.courses} /></div>
              </article>)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <span className="text-sm text-muted-foreground" data-testid="text-superadmin-guide-page">Page {data.page} of {pages}</span>
              <div className="flex gap-2">
                <Button variant="outline" className="min-h-11" disabled={page <= 1 || query.isFetching} onClick={() => setPage((value) => value - 1)} data-testid="button-superadmin-guides-prev"><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
                <Button variant="outline" className="min-h-11" disabled={page >= pages || query.isFetching} onClick={() => setPage((value) => value + 1)} data-testid="button-superadmin-guides-next">Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
              </div>
            </div>
          </>}
  </main>;
}
