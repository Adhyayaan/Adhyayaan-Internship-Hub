import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'wouter';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpenCheck, ClipboardList, ExternalLink, GraduationCap, ListChecks,
  Search, SlidersHorizontal, Trash2,
} from 'lucide-react';
import {
  getGetJobhuntExamQueryKey, getGetJobhuntInsightsQueryKey, getGetJobhuntJobQueryKey, getGetJobhuntJobSyllabusQueryKey,
  getGetJobhuntProfileQueryKey, getGetJobhuntSavedSyllabusQueryKey, getListJobhuntApplicationsQueryKey, getListJobhuntExamsQueryKey,
  getListJobhuntJobsQueryKey, getListJobhuntSavedJobsQueryKey, useCreateJobhuntApplication, useDeleteJobhuntApplication,
  useGetJobhuntExam, useGetJobhuntInsights, useGetJobhuntJob, useGetJobhuntJobSyllabus, useGetJobhuntProfile,
  useGetJobhuntSavedSyllabus, useListJobhuntApplications, useListJobhuntExams, useListJobhuntJobs, useListJobhuntSavedJobs,
  useRemoveJobhuntSavedJob, useSaveJobhuntJob, useUpdateJobhuntApplication,
} from '@workspace/api-client-react';
import type { CareerApplication, CareerExamSummary, CareerJob } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorPanel } from '@/components/app/bits';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { KpiCard, Panel } from '@/components/dashboard/parts';
import {
  BarList, ColumnChart, DeadlineChip, EmptyNotice, JobCard, LoadingRows, MatchBadge, PageFrame, PHASES, SectionTitle,
  STATUS_LABELS, VerificationChip, dateFor, eligibilityLabel, labelFor, lifecycleLabel, shortDate, textOr,
} from '@/components/jobhunt/ui';
import { NoticeSyllabusView } from '@/components/jobhunt/syllabus';
import { useToast } from '@/hooks/use-toast';
import { useAuth, useTitle } from '@/lib/app';
import { useStudiedTopics } from '@/lib/jobhunt-study';

const indiaStates = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];
const applicationStatuses = ['interested', 'planning', 'started', 'applied', 'admit_card_available', 'exam_completed', 'result_awaited', 'shortlisted', 'selected', 'not_selected', 'withdrawn'] as const;
const CATEGORY: Record<string, string> = { general: 'General (UR)', ews: 'EWS', obc: 'OBC', sc: 'SC', st: 'ST' };
const selectClass = 'min-h-10 w-full rounded-md border border-input bg-card px-3 text-sm';

/** Saving and unsaving a notice, keeping every JobHunt view that shows it in step. */
function useToggleSave() {
  const save = useSaveJobhuntJob();
  const remove = useRemoveJobhuntSavedJob();
  const client = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const toggle = async (job: Pick<CareerJob, 'id' | 'saved'>) => {
    setPending(job.id);
    try {
      if (job.saved) await remove.mutateAsync({ jobId: job.id }); else await save.mutateAsync({ jobId: job.id });
      await Promise.all([
        getListJobhuntSavedJobsQueryKey(), [getListJobhuntJobsQueryKey()[0]], getGetJobhuntJobQueryKey(job.id), getGetJobhuntJobSyllabusQueryKey(job.id),
        getGetJobhuntSavedSyllabusQueryKey(), getGetJobhuntInsightsQueryKey(),
      ].map((queryKey) => client.invalidateQueries({ queryKey })));
      toast({ title: job.saved ? 'Removed from saved' : 'Saved · its syllabus is being prepared' });
    } catch (e) {
      toast({ title: 'Could not update saved notices', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });
    } finally { setPending(null); }
  };
  return { toggle, pending };
}

/* ------------------------------------------------------------------ */
/* Overview                                                             */
/* ------------------------------------------------------------------ */

export function JobHuntHome() {
  useTitle('JobHunt · Adhyayaan');
  const profile = useGetJobhuntProfile({ query: { queryKey: getGetJobhuntProfileQueryKey() } });
  const insights = useGetJobhuntInsights({ query: { queryKey: getGetJobhuntInsightsQueryKey() } });
  const saved = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey() } });
  const syllabus = useGetJobhuntSavedSyllabus({ query: { queryKey: getGetJobhuntSavedSyllabusQueryKey() } });
  const params = { view: 'recommended' as const, page: 1 };
  const top = useListJobhuntJobs(params, { query: { queryKey: getListJobhuntJobsQueryKey(params) } });
  const { toggle, pending } = useToggleSave();
  const data = insights.data;
  const completeness = profile.data?.completeness ?? 0;
  const firstName = profile.data?.name?.split(' ')[0];
  const applied = data?.pipeline.filter((stage) => !['interested', 'planning', 'started', 'withdrawn'].includes(stage.status)).reduce((sum, stage) => sum + stage.count, 0) ?? 0;
  const tracked = data?.pipeline.reduce((sum, stage) => sum + stage.count, 0) ?? 0;

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Overview" title={<>Welcome{firstName ? `, ${firstName}` : ''}.</>}
      sub="Your public-service job search at a glance: what fits you, what closes soon and what to study."
      aside={<><Button asChild variant="outline"><Link href="/jobhunt/syllabus" data-testid="link-overview-syllabus"><BookOpenCheck className="mr-2 h-4 w-4" />Study map</Link></Button><Button asChild><Link href="/jobhunt/jobs" data-testid="link-browse-jobs"><Search className="mr-2 h-4 w-4" />Discover notices</Link></Button></>} />

    {profile.data && completeness < 80 && <section className="jobhunt-panel mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5" data-testid="panel-career-profile">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-primary">Your profile is {completeness}% complete</p>
        <p className="mt-0.5 text-sm text-muted-foreground">Matches and eligibility checks get sharper with your qualifications, category and preferences.</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Profile completeness" aria-valuenow={completeness} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-accent" style={{ width: `${completeness}%` }} /></div>
      </div>
      <Button asChild className="shrink-0"><Link href={profile.data.qualifications.length ? '/jobhunt/profile' : '/jobhunt/onboarding'} data-testid="link-complete-career-profile">{profile.data.qualifications.length ? 'Complete your profile' : 'Set up your profile'}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
    </section>}

    {insights.error ? <ErrorPanel error={insights.error} onRetry={() => insights.refetch()} /> : <>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="panel-jobhunt-kpis">
        <KpiCard testId="kpi-recommended" label="Recommended for you" value={data?.recommendedCount ?? '—'} context={data ? `of ${data.actionableCount.toLocaleString('en-IN')} open notices` : undefined} />
        <KpiCard testId="kpi-closing" label="Closing this week" value={data?.closingThisWeekCount ?? '—'} context="recommended notices" valueClass={data?.closingThisWeekCount ? 'text-[hsl(12_70%_38%)]' : 'text-primary'} />
        <KpiCard testId="kpi-new" label="New this week" value={data?.newThisWeekCount ?? '—'} context="recommended notices" />
        <KpiCard testId="kpi-saved" label="Saved notices" value={saved.data?.savedJobs.length ?? '—'} context={<Link href="/jobhunt/saved" className="font-semibold text-primary hover:underline">Open list</Link>} />
        <KpiCard testId="kpi-applied" label="Applications sent" value={applied} context={`${tracked} in your tracker`} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Panel title="Recommended notices closing" sub="Last dates in each of the next 8 weeks" testId="panel-deadline-weeks">
          {data ? data.deadlineWeeks.some((week) => week.count)
            ? <ColumnChart label="Recommended notices closing per week" data={data.deadlineWeeks.map((week) => ({ key: week.weekStart, label: shortDate(week.weekStart), value: week.count, detail: `${week.count} notice${week.count === 1 ? '' : 's'} closing from ${shortDate(week.weekStart)}` }))} />
            : <p className="py-10 text-center text-sm text-muted-foreground">No recommended notice has a last date in the next 8 weeks.</p>
            : <LoadingRows count={1} />}
        </Panel>
        <Panel title="How open notices match you" sub="Every notice you can still act on, by profile match" testId="panel-match-bands">
          {data ? <BarList label="Open notices by match" total={Math.max(1, data.actionableCount)} rows={data.matchBands.map((band) => ({ key: band.label, label: band.label, value: band.count, detail: `${band.count} notices` }))} /> : <LoadingRows count={1} />}
        </Panel>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Panel title="Your next deadlines" sub="Saved and tracked notices" className="lg:col-span-2" testId="panel-my-deadlines">
          {data?.upcomingDeadlines.length ? <ul className="divide-y divide-border">{data.upcomingDeadlines.map((entry) => <li key={entry.jobId}>
            <Link href={`/jobhunt/jobs/${entry.jobId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1 py-2.5 hover:bg-secondary/60">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-primary">{entry.title}</span><span className="block truncate text-xs text-muted-foreground">{entry.authority}{entry.applicationStatus ? ` · ${STATUS_LABELS[entry.applicationStatus] ?? labelFor(entry.applicationStatus)}` : ''}</span></span>
              <DeadlineChip date={entry.closeDate} />
            </Link>
          </li>)}</ul> : <p className="py-6 text-center text-sm text-muted-foreground">{data ? 'Save or track notices to see their last dates here.' : 'Loading…'}</p>}
        </Panel>
        <Panel title="Top sectors for you" sub="Among recommended notices" testId="panel-top-sectors">
          {data?.topSectors.length ? <BarList label="Recommended notices by sector" rows={data.topSectors.map((row) => ({ key: row.sector, label: labelFor(row.sector), value: row.count, detail: `${row.count} notices` }))} /> : <p className="py-6 text-center text-sm text-muted-foreground">{data ? 'Complete your profile to see where you fit best.' : 'Loading…'}</p>}
        </Panel>
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <Panel title="Application journey" sub="Your own updates in the tracker" aside={<Button asChild size="sm" variant="ghost"><Link href="/jobhunt/applications">Open tracker<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>} testId="panel-pipeline">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">{PHASES.map((phase, i) => {
            const count = data?.pipeline.filter((stage) => (phase.statuses as readonly string[]).includes(stage.status)).reduce((sum, stage) => sum + stage.count, 0) ?? 0;
            return <li key={phase.id} className="rounded-lg bg-secondary/60 p-3"><p className="font-mono text-[10px] uppercase tracking-wider text-accent">Step {i + 1}</p><p className="mt-0.5 text-sm font-semibold">{phase.label}</p><p className="mt-1 font-display text-2xl font-bold tabular-nums text-primary">{count}</p></li>;
          })}</ol>
        </Panel>
        <Panel title="Your study map" sub="One syllabus across every saved notice" aside={<Button asChild size="sm" variant="ghost"><Link href="/jobhunt/syllabus" data-testid="link-study-map">Open<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>} testId="panel-study-map">
          {syllabus.data?.items.length ? <div className="grid grid-cols-3 gap-2 text-center">
            {[['Saved notices', syllabus.data.items.length], ['Topics to study', syllabus.data.topicCount], ['Shared by 2+ exams', syllabus.data.sharedTopicCount]].map(([label, value]) => <div key={label} className="rounded-lg bg-secondary/60 p-3"><p className="font-display text-2xl font-bold tabular-nums text-primary">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}
            {syllabus.data.preparingCount > 0 && <p className="col-span-3 text-xs text-muted-foreground">Preparing {syllabus.data.preparingCount} more syllabus{syllabus.data.preparingCount === 1 ? '' : 'es'}…</p>}
          </div> : <p className="py-4 text-sm text-muted-foreground">Save notices you want to apply for. Their syllabi combine here into one study plan, with the topics most exams share first.</p>}
        </Panel>
      </div>
    </>}

    <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><h2 className="font-display text-2xl font-bold text-primary">Best matches right now</h2><Button variant="outline" asChild><Link href="/jobhunt/recommended" data-testid="link-all-recommendations">All recommendations<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>
    {top.isLoading ? <LoadingRows /> : top.error ? <ErrorPanel error={top.error} onRetry={() => top.refetch()} /> : top.data?.jobs.length
      ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{top.data.jobs.slice(0, 6).map((job) => <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} />)}</div>
      : <EmptyNotice title="Matches will appear here" body="No open notice matches your profile closely yet. Add your qualifications and preferences, or browse every notice." href="/jobhunt/jobs" action="Discover notices" />}
  </PageFrame>;
}

/* ------------------------------------------------------------------ */
/* Discover                                                             */
/* ------------------------------------------------------------------ */

type View = 'all' | 'recommended' | 'eligible' | 'potential' | 'upcoming' | 'future';
type LifecycleFilter = '' | 'upcoming' | 'open' | 'closed' | 'exam_announced' | 'completed' | 'cancelled' | 'archived' | 'unknown';
const VIEWS: { value: View; label: string }[] = [
  { value: 'recommended', label: 'Recommended' }, { value: 'eligible', label: 'You can apply' }, { value: 'potential', label: 'Needs a check' },
  { value: 'upcoming', label: 'Opening soon' }, { value: 'future', label: 'After your course' }, { value: 'all', label: 'All notices' },
];

export function JobHuntJobs({ recommended = false }: { recommended?: boolean }) {
  useTitle(recommended ? 'Recommended · JobHunt' : 'Discover · JobHunt');
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [lifecycle, setLifecycle] = useState<LifecycleFilter>('');
  const [sector, setSector] = useState('');
  const [view, setView] = useState<View>(recommended ? 'recommended' : 'all');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const params = useMemo(() => ({ page, view, ...(search ? { search } : {}), ...(state ? { state } : {}), ...(sector ? { sector } : {}), ...(lifecycle ? { lifecycle } : {}) }), [page, view, search, state, sector, lifecycle]);
  const query = useListJobhuntJobs(params, { query: { queryKey: getListJobhuntJobsQueryKey(params), placeholderData: (previous) => previous } });
  const profile = useGetJobhuntProfile({ query: { queryKey: getGetJobhuntProfileQueryKey() } });
  const { toggle, pending } = useToggleSave();
  const missing = profile.data ? [!profile.data.socialCategory && 'category', !profile.data.gender && 'gender', profile.data.pwbd == null && 'disability (PwBD)', !profile.data.qualifications.length && 'qualifications'].filter(Boolean) as string[] : [];
  const activeFilters = [state, sector, lifecycle].filter(Boolean).length;
  const reset = (apply: () => void) => { apply(); setPage(1); };
  const pages = query.data ? Math.max(1, Math.ceil(query.data.matchCount / query.data.pageSize)) : 1;

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Discover" title="Find notices that fit you" sub="Official central, state and Union Territory notices, ordered by how well they match your profile." />
    <section className="jobhunt-panel mb-5 p-3 sm:p-4" aria-label="Search notices">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search notices</span><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="min-h-10 pl-9" value={search} onChange={(e) => reset(() => setSearch(e.target.value))} placeholder="Role, authority or notice number" data-testid="input-job-search" /></label>
        <Button type="button" variant={filtersOpen || activeFilters ? 'secondary' : 'outline'} className="min-h-10" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} data-testid="button-toggle-filters"><SlidersHorizontal className="mr-2 h-4 w-4" />Filters{activeFilters ? ` · ${activeFilters}` : ''}</Button>
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label="Show">
        {VIEWS.map((option) => <button key={option.value} type="button" role="radio" aria-checked={view === option.value} onClick={() => reset(() => setView(option.value))} data-testid={`chip-view-${option.value}`}
          className={`min-h-9 shrink-0 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${view === option.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-primary'}`}>{option.label}</button>)}
      </div>
      {filtersOpen && <div className="mt-3 grid gap-3 border-t border-border pt-3 md:grid-cols-3">
        <label className="jobhunt-label">State or Union Territory<div className="jobhunt-field"><select value={state} onChange={(e) => reset(() => setState(e.target.value))} className={selectClass} data-testid="select-job-state"><option value="">All India</option>{indiaStates.map((place) => <option key={place} value={place}>{place}</option>)}</select></div></label>
        <label className="jobhunt-label">Sector<div className="jobhunt-field"><Input value={sector} onChange={(e) => reset(() => setSector(e.target.value))} placeholder="For example, education" data-testid="input-job-sector" /></div></label>
        <label className="jobhunt-label">Application stage<div className="jobhunt-field"><select value={lifecycle} onChange={(e) => reset(() => setLifecycle(e.target.value as LifecycleFilter))} className={selectClass} data-testid="select-job-lifecycle"><option value="">Any stage</option><option value="upcoming">Opening soon</option><option value="open">Applications open</option><option value="unknown">Dates not confirmed</option><option value="closed">Closed</option><option value="exam_announced">Exam announced</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="archived">Archived</option></select></div></label>
        {activeFilters > 0 && <Button type="button" variant="ghost" className="w-fit md:col-span-3" onClick={() => reset(() => { setState(''); setSector(''); setLifecycle(''); })}>Clear filters</Button>}
      </div>}
    </section>
    {missing.length > 0 && <div className="mb-4 flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-profile-nudge"><p className="text-sm leading-6"><strong className="text-primary">Sharpen your matches.</strong> Add your {missing.join(', ')} so reserved posts are matched correctly.</p><Button asChild variant="outline" className="min-h-10 shrink-0"><Link href={`/jobhunt/profile?step=${missing.includes('qualifications') && missing.length === 1 ? 'qualifications' : 'eligibility'}`} data-testid="link-profile-nudge">Complete profile<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>}
    <p className="mb-3 text-sm text-muted-foreground" data-testid="text-job-result-count" aria-live="polite">{query.data ? <><strong className="text-foreground">{query.data.matchCount.toLocaleString('en-IN')}</strong> notices · best matches first</> : 'Searching…'}</p>
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : query.data?.jobs.length
      ? <div className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 ${query.isFetching ? 'opacity-70' : ''}`}>{query.data.jobs.map((job) => <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} />)}</div>
      : query.data && !query.data.verifiedCatalogueReady ? <EmptyNotice title="No official notices indexed yet" body="No approved source has returned a notice yet. We do not fill results with sample vacancies." />
      : <EmptyNotice title="No notices match this view" body="Try another view, clear a filter or search with a shorter keyword." href="/jobhunt/profile" action="Review your profile" />}
    {query.data && pages > 1 && <div className="mt-6 flex items-center justify-between gap-3"><Button variant="outline" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} data-testid="button-jobs-previous">Previous</Button><span className="text-sm text-muted-foreground" data-testid="text-jobs-page">Page {page} of {pages}</span><Button variant="outline" onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages} data-testid="button-jobs-next">Next</Button></div>}
  </PageFrame>;
}

/* ------------------------------------------------------------------ */
/* Notice                                                               */
/* ------------------------------------------------------------------ */

export function JobHuntJobDetail() {
  const { id = '' } = useParams<{ id: string }>();
  useTitle('Notice · JobHunt');
  const { user } = useAuth();
  const query = useGetJobhuntJob(id, { query: { enabled: !!id, queryKey: getGetJobhuntJobQueryKey(id) } });
  const syllabus = useGetJobhuntJobSyllabus(id, { query: { enabled: !!id, queryKey: getGetJobhuntJobSyllabusQueryKey(id), refetchInterval: (q) => q.state.data?.status === 'preparing' ? 5000 : false } });
  const studied = useStudiedTopics(user?.id);
  const client = useQueryClient();
  const { toast } = useToast();
  const { toggle, pending } = useToggleSave();
  const addApplication = useCreateJobhuntApplication();
  const job = query.data;
  const startTracking = async () => {
    if (!job) return;
    try {
      await addApplication.mutateAsync({ data: { jobId: job.id, status: 'interested' } });
      await Promise.all([getListJobhuntApplicationsQueryKey(), getGetJobhuntJobQueryKey(id), getGetJobhuntInsightsQueryKey()].map((queryKey) => client.invalidateQueries({ queryKey })));
      toast({ title: 'Added to your application tracker' });
    } catch (e) { toast({ title: 'Could not add this notice', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' }); }
  };
  if (query.isLoading) return <PageFrame><LoadingRows count={2} /></PageFrame>;
  if (query.error) return <PageFrame><ErrorPanel error={query.error} onRetry={() => query.refetch()} /></PageFrame>;
  if (!job) return <PageFrame><EmptyNotice title="This notice could not be found" body="It may no longer be available in JobHunt." href="/jobhunt/jobs" action="Discover notices" /></PageFrame>;
  const eligibility = job.eligibility;
  const saving = pending === job.id;

  return <PageFrame>
    <Link href="/jobhunt/jobs" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-jobs"><ArrowLeft className="h-4 w-4" />Discover</Link>
    <header className="jobhunt-panel mb-5 p-5 sm:p-7">
      <p className="break-words font-mono text-[11px] uppercase tracking-wider text-accent">{job.authority} · {job.state || 'All India'}</p>
      <h1 className="mt-2 break-words font-display text-2xl font-bold text-primary sm:text-3xl">{job.title}</h1>
      <p className="mt-1 break-words text-muted-foreground">{job.department || job.sector}</p>
      <div className="mt-3 flex flex-wrap gap-1.5"><DeadlineChip date={job.lifecycle === 'upcoming' ? job.openDate : job.closeDate} lifecycle={job.lifecycle} /><span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground" data-testid="status-job-detail-lifecycle">{lifecycleLabel(job.lifecycle)}</span><VerificationChip job={job} /></div>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-4">{[['Last date', dateFor(job.closeDate)], ['Vacancies', job.vacancies?.toLocaleString('en-IN') || 'Not stated'], ['Pay', textOr(job.payRange)], ['Application fee', job.applicationFee === null ? 'See notice' : `₹${job.applicationFee}`]].map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 break-words font-semibold">{v}</dd></div>)}</dl>
    </header>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Tabs defaultValue="summary" className="min-w-0">
        <TabsList className="mb-3 h-auto w-full justify-start overflow-x-auto bg-secondary/70 p-1">
          <TabsTrigger value="summary" className="min-h-9" data-testid="tab-summary">Summary</TabsTrigger>
          <TabsTrigger value="eligibility" className="min-h-9" data-testid="tab-eligibility">Who can apply</TabsTrigger>
          <TabsTrigger value="syllabus" className="min-h-9" data-testid="tab-syllabus">Syllabus</TabsTrigger>
          <TabsTrigger value="dates" className="min-h-9" data-testid="tab-dates">Dates and links</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="jobhunt-panel mt-0 p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-primary">What the role involves</h2>
          <p className="mt-2 whitespace-pre-line break-words leading-7 text-muted-foreground">{job.description || 'Read the official notice for role details.'}</p>
          <h3 className="mt-6 font-semibold text-primary">Qualification</h3>
          <p className="mt-1 break-words text-sm leading-6">{job.qualificationSummary || 'Check the notice for the exact qualification wording.'}</p>
          {job.requiredSubjects.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Required subjects: {job.requiredSubjects.join(', ')}</p>}
          {job.allowsPursuing && <p className="mt-3 border-l-2 border-accent pl-3 text-sm leading-6">Students still completing their course may be allowed. Check the notice for the exact completion date and proof.</p>}
          <p className="mt-6 rounded-lg bg-secondary/60 px-3 py-2.5 text-xs leading-5 text-muted-foreground" data-testid="text-job-detail-attribution">
            <strong className="text-primary">{job.sourceOrigin === 'official_portal' ? 'Found on an official portal' : 'Added to the reviewed catalogue'}</strong>{job.sourceLastCheckedAt ? ` · last checked ${dateFor(job.sourceLastCheckedAt)}` : ''}.{' '}
            {job.verificationState === 'indexed' && (job.noticeReading ? `Details were read from the official notice by AI on ${dateFor(job.noticeReading.readAt)} and are not checked by a person.` : 'Details have not been verified.')} Confirm every date and requirement in the official notice before you act.
          </p>
        </TabsContent>
        <TabsContent value="eligibility" className="jobhunt-panel mt-0 p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-primary">How your details compare</h2>
          <p className="mt-1 text-sm text-muted-foreground">A guide to what the notice says, not a selection decision.</p>
          <ul className="mt-4 space-y-3">{eligibility.reasons.map((reason, i) => <li key={`${reason.label}-${i}`} className="min-w-0 break-words border-b border-border/70 pb-3 text-sm"><p className="font-semibold">{reason.label} · {({ met: 'Meets', not_met: 'Does not meet', unknown: 'Add details', manual_review: 'Check the notice' } as Record<string, string>)[reason.result] ?? labelFor(reason.result)}</p><p className="mt-1 leading-5 text-muted-foreground">{reason.detail}</p>{reason.sourceExcerpt && <blockquote className="mt-1 break-words border-l-2 pl-2 text-xs text-muted-foreground">{reason.sourceExcerpt}</blockquote>}</li>)}</ul>
          <WhoCanApply job={job} />
          <p className="mt-4 text-xs leading-5 text-muted-foreground">{eligibility.disclaimer}</p>
        </TabsContent>
        <TabsContent value="syllabus" className="jobhunt-panel mt-0 p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-bold text-primary">Syllabus</h2>{job.saved && <Button asChild size="sm" variant="ghost"><Link href="/jobhunt/syllabus">Combined study map<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>}</div>
          {syllabus.isLoading ? <LoadingRows count={1} /> : syllabus.error ? <ErrorPanel error={syllabus.error} onRetry={() => syllabus.refetch()} /> : syllabus.data
            && <NoticeSyllabusView syllabus={syllabus.data} officialNoticeUrl={job.officialNoticeUrl} studied={studied} onSave={() => toggle(job)} saving={saving} />}
        </TabsContent>
        <TabsContent value="dates" className="jobhunt-panel mt-0 p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-primary">Dates and official links</h2>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">{[['Notice published', dateFor(job.publishedAt)], ['Applications open', dateFor(job.openDate)], ['Last date', dateFor(job.closeDate)], ['Last source check', dateFor(job.sourceLastCheckedAt)], ['Selection stages', job.selectionStages.join(' → ') || 'See notice']].map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
          <div className="mt-5 flex flex-wrap gap-2"><Button asChild><a href={job.officialNoticeUrl} target="_blank" rel="noreferrer" data-testid="link-official-notice">Official notice<ExternalLink className="ml-2 h-4 w-4" /></a></Button>{job.applicationUrl && <Button variant="secondary" asChild><a href={job.applicationUrl} target="_blank" rel="noreferrer" data-testid="link-official-application">Official application page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>}</div>
        </TabsContent>
      </Tabs>

      <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="jobhunt-panel p-4">
          <MatchBadge match={job.match} size="lg" />
          {job.match.highlights.length > 0 && <ul className="mt-3 space-y-1 text-xs text-muted-foreground">{job.match.highlights.map((h) => <li key={h}>· {h}</li>)}</ul>}
          <p className="mt-3 rounded-lg bg-secondary/70 px-3 py-2 text-sm font-semibold" data-testid="text-eligibility-status">{eligibilityLabel(eligibility.status)}</p>
        </div>
        <div className="jobhunt-panel grid gap-2 p-4">
          <Button type="button" variant={job.saved ? 'secondary' : 'default'} className="min-h-11" onClick={() => toggle(job)} disabled={saving} aria-pressed={job.saved} data-testid="button-detail-save">{job.saved ? <BookmarkCheck className="mr-2 h-4 w-4" /> : <Bookmark className="mr-2 h-4 w-4" />}{saving ? 'Saving…' : job.saved ? 'Saved' : 'Save notice'}</Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={startTracking} disabled={addApplication.isPending || Boolean(job.applicationStatus)} data-testid="button-track-application"><ClipboardList className="mr-2 h-4 w-4" />{job.applicationStatus ? `In tracker · ${STATUS_LABELS[job.applicationStatus] ?? labelFor(job.applicationStatus)}` : 'Track application'}</Button>
          <Button asChild variant="outline" className="min-h-11"><a href={job.officialNoticeUrl} target="_blank" rel="noreferrer">Official notice<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
        </div>
      </aside>
    </div>
  </PageFrame>;
}

/** The notice's rules on who may apply, as read from it. */
function WhoCanApply({ job }: { job: CareerJob }) {
  const r = job.rules;
  if (!r.read) return null;
  const cats = (['general', 'ews', 'obc', 'sc', 'st'] as const);
  const vac = cats.filter((c) => r.vacanciesByCategory[c] != null);
  const ages = cats.filter((c) => r.maximumAgeByCategory[c] != null);
  const relax = ([['PwBD', r.ageRelaxation.pwbd], ['Ex-servicemen', r.ageRelaxation.exServiceman], ['Government employees', r.ageRelaxation.governmentEmployee], ['Women', r.ageRelaxation.women]] as const).filter(([, y]) => y);
  const feeNames: Record<string, string> = { female: 'women', sc: 'SC', st: 'ST', pwbd: 'PwBD', ews: 'EWS', obc: 'OBC', exServiceman: 'ex-servicemen' };
  const rows: [string, ReactNode][] = [];
  if (vac.length) rows.push(['Vacancies by category', vac.map((c) => `${CATEGORY[c]} ${r.vacanciesByCategory[c]}`).join(' · ')]);
  rows.push(['Who may apply', r.openToCategories.length ? <strong className="text-primary">Only {r.openToCategories.map((c) => CATEGORY[c]).join(', ')} candidates</strong> : 'Candidates of every category']);
  if (r.pwbd) rows.push(['Persons with Benchmark Disabilities', r.pwbd === 'only' ? <strong className="text-primary">Only for PwBD{r.pwbdTypes.length ? ` (${r.pwbdTypes.join(', ')})` : ''}</strong> : r.pwbd === 'suitable' ? `Open to all; also suitable for PwBD${r.pwbdTypes.length ? ` with ${r.pwbdTypes.join(', ')}` : ''}` : 'Not identified as suitable for PwBD']);
  if (r.genders.length) rows.push(['Gender', <strong className="text-primary">Only {r.genders.map((g) => g === 'female' ? 'women' : g === 'male' ? 'men' : 'transgender persons').join(', ')}</strong>]);
  if (r.unmarriedOnly) rows.push(['Marital status', 'Unmarried candidates only']);
  if (r.domicileState) rows.push(['Domicile', `Only domiciles of ${r.domicileState}`]);
  if (r.languages.length) rows.push(['Language', `Must know ${r.languages.join(' or ')}`]);
  if (r.experienceYears) rows.push(['Experience', `${r.experienceYears} years${r.experienceSummary ? `: ${r.experienceSummary}` : ''}`]);
  if (ages.length || relax.length) rows.push(['Upper age limit', <>{ages.map((c) => `${CATEGORY[c]} ${r.maximumAgeByCategory[c]}`).join(' · ')}{relax.length ? <span className="block text-muted-foreground">Further relaxation: {relax.map(([n, y]) => `${n} +${y} years`).join(', ')}</span> : null}</>]);
  if (r.physicalStandards) rows.push(['Physical standards', r.physicalStandards]);
  if (r.feeExempt.length) rows.push(['No application fee for', r.feeExempt.map((f) => feeNames[f] ?? f).join(', ')]);
  return <section className="mt-6" data-testid="section-who-can-apply"><h3 className="font-semibold text-primary">The notice's rules</h3>
    <dl className="mt-2 divide-y divide-border rounded-xl border border-border">{rows.map(([k, v]) => <div key={k} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
  </section>;
}

/* ------------------------------------------------------------------ */
/* Saved                                                                */
/* ------------------------------------------------------------------ */

type SavedSort = 'deadline' | 'recent' | 'match';

export function JobHuntSaved() {
  useTitle('Saved notices · JobHunt');
  const query = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey() } });
  const syllabus = useGetJobhuntSavedSyllabus({ query: { queryKey: getGetJobhuntSavedSyllabusQueryKey(), refetchInterval: (q) => (q.state.data?.preparingCount ?? 0) > 0 ? 6000 : false } });
  const { toggle, pending } = useToggleSave();
  const [sort, setSort] = useState<SavedSort>('deadline');
  const syllabusByJob = new Map(syllabus.data?.items.map((item) => [item.jobId, item.syllabus]) ?? []);
  const saved = useMemo(() => {
    const list = [...(query.data?.savedJobs ?? [])];
    if (sort === 'deadline') list.sort((a, b) => (a.job.closeDate ?? '9999').localeCompare(b.job.closeDate ?? '9999'));
    if (sort === 'match') list.sort((a, b) => b.job.match.score - a.job.match.score);
    return list;
  }, [query.data, sort]);

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Saved" title="Saved notices" sub="Your short list. Each saved notice gets its own syllabus, and together they make your study map."
      aside={saved.length ? <Button asChild><Link href="/jobhunt/syllabus" data-testid="link-saved-syllabus"><BookOpenCheck className="mr-2 h-4 w-4" />Study map</Link></Button> : undefined} />
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : saved.length ? <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{saved.length} saved · {saved.filter(({ job }) => job.closeDate && job.closeDate >= new Date().toISOString().slice(0, 10)).length} still open for applications</p>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">Sort by<select value={sort} onChange={(e) => setSort(e.target.value as SavedSort)} className="min-h-9 rounded-md border border-input bg-card px-2 text-sm text-foreground" data-testid="select-saved-sort"><option value="deadline">Last date</option><option value="recent">Recently saved</option><option value="match">Best match</option></select></label>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{saved.map(({ job }) => {
        const status = syllabusByJob.get(job.id)?.status;
        return <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} footer={
          <Link href={`/jobhunt/syllabus?notice=${job.id}`} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-secondary" data-testid={`link-saved-syllabus-${job.id}`}>
            <ListChecks className="h-3.5 w-3.5" aria-hidden />{status === 'ready' ? 'Syllabus' : status === 'preparing' ? 'Preparing syllabus…' : 'Syllabus'}
          </Link>} />;
      })}</div>
    </> : <EmptyNotice title="Nothing saved yet" body="Save the notices you plan to apply for. We will prepare each one's syllabus and combine them into one study map." href="/jobhunt/jobs" action="Discover notices" />}
  </PageFrame>;
}

/* ------------------------------------------------------------------ */
/* Tracker                                                              */
/* ------------------------------------------------------------------ */

export function JobHuntApplications() {
  useTitle('Application tracker · JobHunt');
  const query = useListJobhuntApplications({ query: { queryKey: getListJobhuntApplicationsQueryKey() } });
  const client = useQueryClient();
  const update = useUpdateJobhuntApplication();
  const remove = useDeleteJobhuntApplication();
  const { toast } = useToast();
  const [pending, setPending] = useState('');
  const [editing, setEditing] = useState<CareerApplication | null>(null);
  const refresh = () => Promise.all([getListJobhuntApplicationsQueryKey(), getGetJobhuntInsightsQueryKey()].map((queryKey) => client.invalidateQueries({ queryKey })));
  const change = async (app: CareerApplication, status: string) => {
    setPending(app.id);
    try { await update.mutateAsync({ id: app.id, data: { status: status as CareerApplication['status'] } }); await refresh(); toast({ title: `Moved to ${STATUS_LABELS[status]}` }); }
    catch (e) { toast({ title: 'Could not update status', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' }); }
    finally { setPending(''); }
  };
  const drop = async (app: CareerApplication) => {
    if (!window.confirm(`Remove "${app.job.title}" from your tracker?`)) return;
    setPending(app.id);
    try { await remove.mutateAsync({ id: app.id }); await refresh(); toast({ title: 'Removed from tracker' }); }
    catch (e) { toast({ title: 'Could not remove item', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' }); }
    finally { setPending(''); }
  };
  const apps = query.data?.applications ?? [];

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Tracker" title="Application tracker" sub="Move each application along as you go. These are your own updates, not news from the recruiting authority." />
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : apps.length ? <div className="grid gap-4 lg:grid-cols-4" data-testid="board-applications">
      {PHASES.map((phase) => {
        const items = apps.filter((app) => (phase.statuses as readonly string[]).includes(app.status));
        return <section key={phase.id} className="min-w-0 rounded-2xl bg-secondary/50 p-2.5" aria-labelledby={`phase-${phase.id}`}>
          <h2 id={`phase-${phase.id}`} className="mb-2 flex items-center justify-between px-1.5 text-sm font-semibold text-primary">{phase.label}<span className="rounded-full bg-card px-2 text-xs tabular-nums text-muted-foreground">{items.length}</span></h2>
          <div className="space-y-2.5">{items.length ? items.map((app) => <article key={app.id} className="min-w-0 rounded-xl border border-border bg-card p-3.5 shadow-sm" data-testid={`card-application-${app.id}`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><p className="truncate text-[11px] uppercase tracking-wider text-accent">{app.job.authority}</p><h3 className="mt-0.5 break-words text-sm font-semibold leading-snug text-primary"><Link href={`/jobhunt/jobs/${app.job.id}`} className="hover:underline">{app.job.title}</Link></h3></div>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Remove ${app.job.title} from tracker`} onClick={() => drop(app)} disabled={pending === app.id} data-testid={`button-delete-application-${app.id}`}><Trash2 className="h-4 w-4" /></Button>
            </div>
            <div className="mt-2"><DeadlineChip date={app.job.closeDate} lifecycle={app.job.lifecycle} /></div>
            {editing?.id === app.id ? <ApplicationEditForm app={app} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} /> : <>
              <label className="mt-3 block text-xs font-semibold text-muted-foreground">Status
                <select value={app.status} onChange={(e) => change(app, e.target.value)} disabled={pending === app.id} className="mt-1 min-h-9 w-full rounded-md border border-input bg-card px-2 text-sm text-foreground" aria-label={`Status for ${app.job.title}`} data-testid={`select-application-status-${app.id}`}>{applicationStatuses.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select>
              </label>
              {(app.applicationDate || app.referenceNumber || app.notes) && <div className="mt-2 rounded-lg bg-secondary/70 p-2 text-xs leading-5">{app.applicationDate && <p>Applied {dateFor(app.applicationDate)}</p>}{app.referenceNumber && <p>Ref. {app.referenceNumber}</p>}{app.notes && <p className="line-clamp-3 whitespace-pre-line text-muted-foreground">{app.notes}</p>}</div>}
              <Button variant="ghost" size="sm" className="mt-1 h-8 px-2 text-xs" onClick={() => setEditing(app)} data-testid={`button-edit-application-${app.id}`}>{app.applicationDate || app.referenceNumber || app.notes ? 'Edit details' : 'Add date, reference or notes'}</Button>
            </>}
          </article>) : <p className="px-1.5 py-4 text-xs text-muted-foreground">Nothing here yet.</p>}</div>
        </section>;
      })}
    </div> : <EmptyNotice title="Nothing to track yet" body="Open a notice and choose “Track application”. You can then record your dates, reference number and progress." href="/jobhunt/saved" action="Open saved notices" />}
  </PageFrame>;
}

function ApplicationEditForm({ app, onClose, onSaved }: { app: CareerApplication; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const update = useUpdateJobhuntApplication();
  const form = useForm({ defaultValues: { applicationDate: app.applicationDate || '', referenceNumber: app.referenceNumber || '', notes: app.notes } });
  return <Form {...form}><form className="mt-3 grid gap-2" onSubmit={form.handleSubmit(async (values) => {
    try { await update.mutateAsync({ id: app.id, data: { applicationDate: values.applicationDate || null, referenceNumber: values.referenceNumber || null, notes: values.notes } }); toast({ title: 'Details saved' }); onSaved(); }
    catch (e) { toast({ title: 'Could not save details', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' }); }
  })}>
    <FormField control={form.control} name="applicationDate" render={({ field }) => <FormItem><FormLabel className="text-xs">Application date</FormLabel><FormControl><Input type="date" {...field} data-testid={`input-application-date-${app.id}`} /></FormControl><FormMessage /></FormItem>} />
    <FormField control={form.control} name="referenceNumber" render={({ field }) => <FormItem><FormLabel className="text-xs">Reference number</FormLabel><FormControl><Input {...field} data-testid={`input-application-reference-${app.id}`} /></FormControl><FormMessage /></FormItem>} />
    <FormField control={form.control} name="notes" render={({ field }) => <FormItem><FormLabel className="text-xs">Notes</FormLabel><FormControl><Textarea rows={3} {...field} data-testid={`input-application-notes-${app.id}`} /></FormControl><FormMessage /></FormItem>} />
    <div className="flex gap-2"><Button size="sm" type="submit" disabled={update.isPending} data-testid={`button-save-application-details-${app.id}`}>{update.isPending ? 'Saving…' : 'Save'}</Button><Button size="sm" type="button" variant="outline" onClick={onClose} data-testid={`button-cancel-application-edit-${app.id}`}>Cancel</Button></div>
  </form></Form>;
}

/* ------------------------------------------------------------------ */
/* Exam guides (reviewed catalogue)                                     */
/* ------------------------------------------------------------------ */

export function JobHuntExams() {
  useTitle('Exam guides · JobHunt');
  const [search, setSearch] = useState('');
  const params = useMemo(() => search ? { search } : {}, [search]);
  const query = useListJobhuntExams(params, { query: { queryKey: getListJobhuntExamsQueryKey(params) } });
  return <PageFrame>
    <SectionTitle kicker="JobHunt · Exam guides" title="Reviewed exam guides" sub="Outlines checked by our team. For the notices you saved, see your study map." aside={<Button asChild variant="outline"><Link href="/jobhunt/syllabus">Study map</Link></Button>} />
    <label className="mb-5 block"><span className="sr-only">Search exams</span><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Exam name or authority" data-testid="input-exam-search" /></div></label>
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : query.data?.exams.length
      ? <div className="grid gap-3 md:grid-cols-2">{query.data.exams.map((exam: CareerExamSummary) => <Link href={`/jobhunt/exams/${exam.id}`} key={exam.id} className="jobhunt-panel flex items-center justify-between gap-3 p-5 hover:shadow-md" data-testid={`link-exam-${exam.id}`}><div className="flex gap-3"><GraduationCap className="mt-1 h-5 w-5 shrink-0 text-accent" /><div><p className="font-display text-lg font-bold text-primary">{exam.name}</p><p className="text-sm text-muted-foreground">{exam.authority} · {exam.cycle || 'Cycle not stated'}</p></div></div><ArrowRight className="h-5 w-5 text-accent" /></Link>)}</div>
      : <EmptyNotice title="No reviewed exam guides yet" body="Your saved notices each get their own syllabus in the study map, prepared from the official notice." href="/jobhunt/syllabus" action="Open study map" />}
  </PageFrame>;
}

export function JobHuntExamDetail() {
  const { id = '' } = useParams<{ id: string }>();
  useTitle('Exam guide · JobHunt');
  const query = useGetJobhuntExam(id, { query: { enabled: !!id, queryKey: getGetJobhuntExamQueryKey(id) } });
  if (query.isLoading) return <PageFrame><LoadingRows count={2} /></PageFrame>;
  if (query.error) return <PageFrame><ErrorPanel error={query.error} onRetry={() => query.refetch()} /></PageFrame>;
  const exam = query.data;
  if (!exam) return <PageFrame><EmptyNotice title="This exam guide is not available" body="It may no longer be in the reviewed catalogue." href="/jobhunt/exams" action="Exam guides" /></PageFrame>;
  return <PageFrame>
    <Link href="/jobhunt/exams" className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-exams"><ArrowLeft className="h-4 w-4" />Exam guides</Link>
    <article className="jobhunt-panel p-5 sm:p-8"><p className="font-mono text-xs uppercase tracking-wider text-accent">{exam.authority} · version {exam.version}</p><h1 className="mt-2 font-display text-3xl font-bold text-primary">{exam.name}</h1><p className="mt-2 text-muted-foreground">{exam.cycle || 'Cycle not stated'} · Last verified {dateFor(exam.lastVerifiedAt)}</p>
      <dl className="mt-6 grid gap-4 border-y py-5 sm:grid-cols-2 lg:grid-cols-4">{[['Mode', textOr(exam.mode)], ['Duration', exam.durationMinutes ? `${exam.durationMinutes} minutes` : 'Not stated'], ['Questions', exam.questionCount?.toString() || 'Not stated'], ['Total marks', exam.totalMarks?.toString() || 'Not stated'], ['Negative marking', textOr(exam.negativeMarking)], ['Languages', exam.languages.join(', ') || 'Not stated']].map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}</dl>
      <section className="mt-6"><h2 className="font-display text-xl font-bold text-primary">Stages</h2><ol className="mt-3 grid gap-2 sm:grid-cols-2">{exam.stages.map((stage, i) => <li key={`${i}-${stage}`} className="rounded-lg bg-secondary/70 p-3"><span className="font-mono text-xs text-accent">STAGE {i + 1}</span><p className="mt-1 font-semibold">{stage}</p></li>)}</ol></section>
      <section className="mt-7"><h2 className="font-display text-xl font-bold text-primary">Syllabus</h2>{exam.sections.length ? <div className="mt-3 space-y-3">{exam.sections.map((section) => <div key={section.id} className="border-l-2 border-accent pl-4"><h3 className="font-semibold">{section.title}</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{section.topics.map((topic) => <li key={topic}>{topic}</li>)}</ul></div>)}</div> : <p className="mt-2 text-sm text-muted-foreground">No section details are listed in this guide yet.</p>}</section>
      {exam.officialSyllabusUrl && <Button asChild className="mt-7"><a href={exam.officialSyllabusUrl} target="_blank" rel="noreferrer" data-testid="link-exam-official-syllabus">Open official syllabus<ExternalLink className="ml-2 h-4 w-4" /></a></Button>}
    </article>
  </PageFrame>;
}
