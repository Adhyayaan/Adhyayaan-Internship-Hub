import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'wouter';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpenCheck, Check, ClipboardList, ExternalLink, GraduationCap, ListChecks,
  Search, SlidersHorizontal, Trash2, X,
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
  BarList, ColumnChart, DeadlineChip, EligibilityChip, EmptyNotice, JobCard, LoadingRows, MatchBadge, PageFrame, SectionHeading, SectionTitle, VerificationChip,
} from '@/components/jobhunt/ui';
import { PHASES, STATUS_LABELS, dateFor, eligibilityLabel, labelFor, lifecycleLabel, shortDate, textOr } from '@/components/jobhunt/format';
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

  const savedCount = saved.data?.savedJobs.length ?? 0;
  const profileHref = profile.data?.qualifications.length ? '/jobhunt/profile' : '/jobhunt/onboarding';
  const steps = profile.data && saved.data && data ? [
    { done: completeness >= 80, title: completeness >= 80 ? 'Your profile is ready' : `Complete your profile (${completeness}% done)`, body: 'Your qualifications, category and preferences decide which notices match you.', href: profileHref, action: profile.data.qualifications.length ? 'Complete your profile' : 'Set up your profile', testId: 'link-complete-career-profile' },
    { done: savedCount > 0, title: savedCount ? `${savedCount} notice${savedCount === 1 ? '' : 's'} saved` : 'Save the notices you plan to apply for', body: 'Each saved notice gets a syllabus, and they combine into one study map.', href: '/jobhunt/jobs', action: 'Discover notices', testId: 'link-step-discover' },
    { done: tracked > 0, title: tracked ? `${tracked} application${tracked === 1 ? '' : 's'} tracked` : 'Track an application', body: 'Record your form date, reference number and each stage after you apply.', href: tracked ? '/jobhunt/applications' : '/jobhunt/saved', action: tracked ? 'Open tracker' : 'Open saved notices', testId: 'link-step-track' },
  ] : null;
  const stepsDone = steps?.filter((s) => s.done).length ?? 0;
  const nextStep = steps?.findIndex((s) => !s.done) ?? -1;
  const hasDeadlineChart = !!data?.deadlineWeeks.some((week) => week.count);

  return <PageFrame>
    <SectionTitle kicker="JobHunt" title={<>Welcome{firstName ? `, ${firstName}` : ''}</>}
      sub="Government jobs that fit you, the last dates to watch and what to study next."
      aside={<><Button asChild variant="outline" className="min-h-11"><Link href="/jobhunt/syllabus" data-testid="link-overview-syllabus"><BookOpenCheck className="mr-2 h-4 w-4" />Study map</Link></Button><Button asChild className="min-h-11"><Link href="/jobhunt/jobs" data-testid="link-browse-jobs"><Search className="mr-2 h-4 w-4" />Find jobs</Link></Button></>} />

    {steps && stepsDone < steps.length && <section className="jobhunt-panel mb-6 overflow-hidden" aria-labelledby="getting-started" data-testid="panel-career-profile">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
        <div><h2 id="getting-started" className="font-display text-lg font-bold text-primary">Get started with JobHunt</h2><p className="text-sm text-muted-foreground">{stepsDone} of {steps.length} steps done</p></div>
        <div className="flex gap-1" aria-hidden>{steps.map((s, i) => <span key={i} className={`h-1.5 w-8 rounded-full ${s.done ? 'bg-[hsl(var(--ledger))]' : 'bg-secondary'}`} />)}</div>
      </div>
      <ol className="divide-y divide-border">{steps.map((step, i) => <li key={step.testId} className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5 ${i === nextStep ? 'bg-accent/[0.04]' : ''}`}>
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${step.done ? 'bg-[hsl(var(--ledger))] text-white' : i === nextStep ? 'bg-primary text-primary-foreground' : 'border border-border text-muted-foreground'}`}>{step.done ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}</span>
          <div className="min-w-0"><p className={`font-semibold ${step.done ? 'text-foreground/70' : 'text-primary'}`}>{step.title}</p><p className="mt-0.5 text-sm text-muted-foreground">{step.body}</p>
            {i === 0 && !step.done && <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Profile completeness" aria-valuenow={completeness} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-accent" style={{ width: `${completeness}%` }} /></div>}
          </div>
        </div>
        {!step.done && <Button asChild variant={i === nextStep ? 'default' : 'outline'} className="min-h-11 shrink-0 sm:ml-4"><Link href={step.href} data-testid={step.testId}>{step.action}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
      </li>)}</ol>
    </section>}

    {insights.error ? <ErrorPanel error={insights.error} onRetry={() => insights.refetch()} /> : <>
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1" data-testid="panel-jobhunt-kpis">
        <KpiCard testId="kpi-recommended" label="Recommended for you" value={data?.recommendedCount ?? '—'} context={data ? `of ${data.actionableCount.toLocaleString('en-IN')} open notices` : undefined} />
        <KpiCard testId="kpi-closing" label="Closing this week" value={data?.closingThisWeekCount ?? '—'} context="recommended notices" valueClass={data?.closingThisWeekCount ? 'text-[hsl(12_70%_38%)]' : 'text-primary'} />
        <KpiCard testId="kpi-new" label="New this week" value={data?.newThisWeekCount ?? '—'} context="recommended notices" />
        <KpiCard testId="kpi-saved" label="Saved notices" value={saved.data ? savedCount : '—'} context={<Link href="/jobhunt/saved" className="font-semibold text-primary hover:underline">Open list</Link>} />
        <KpiCard testId="kpi-applied" label="Applications sent" value={applied} context={`${tracked} in your tracker`} />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0" aria-labelledby="best-matches">
          <SectionHeading id="best-matches" title="Best matches for you" sub="Open notices, closest to your profile first"
            aside={<Button variant="ghost" asChild className="min-h-10"><Link href="/jobhunt/recommended" data-testid="link-all-recommendations">See all<ArrowRight className="ml-1.5 h-4 w-4" /></Link></Button>} />
          {top.isLoading ? <LoadingRows /> : top.error ? <ErrorPanel error={top.error} onRetry={() => top.refetch()} /> : top.data?.jobs.length
            ? <div className="space-y-3">{top.data.jobs.slice(0, 5).map((job) => <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} />)}</div>
            : <EmptyNotice title="Your matches will appear here" body="No open notice matches your profile closely yet. Add your qualifications and preferences, or look through every notice." href="/jobhunt/jobs" action="Find jobs" />}
        </section>

        <div className="min-w-0 space-y-4">
          <Panel title="Your next last dates" sub="Saved and tracked notices" testId="panel-my-deadlines">
            {data?.upcomingDeadlines.length ? <ul className="-mx-1 divide-y divide-border">{data.upcomingDeadlines.map((entry) => <li key={entry.jobId}>
              <Link href={`/jobhunt/jobs/${entry.jobId}`} className="block rounded-md px-1 py-2.5 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="line-clamp-2 text-sm font-semibold text-primary">{entry.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{entry.authority}{entry.applicationStatus ? ` · ${STATUS_LABELS[entry.applicationStatus] ?? labelFor(entry.applicationStatus)}` : ''}</span>
                <span className="mt-1.5 block"><DeadlineChip date={entry.closeDate} /></span>
              </Link>
            </li>)}</ul> : <p className="text-sm leading-6 text-muted-foreground">{data ? 'Save or track notices and their last dates will be listed here, nearest first.' : 'Loading…'}</p>}
          </Panel>
          <Panel title="Application journey" sub="Your own updates in the tracker" aside={<Button asChild size="sm" variant="ghost"><Link href="/jobhunt/applications">Open<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>} testId="panel-pipeline">
            <ol className="grid grid-cols-4 gap-1.5">{PHASES.map((phase) => {
              const count = data?.pipeline.filter((stage) => (phase.statuses as readonly string[]).includes(stage.status)).reduce((sum, stage) => sum + stage.count, 0) ?? 0;
              return <li key={phase.id} className="min-w-0 rounded-lg bg-secondary/60 px-1.5 py-2.5 text-center"><p className="font-display text-xl font-bold tabular-nums text-primary">{count}</p><p className="truncate text-[11px] font-semibold text-muted-foreground">{phase.label}</p></li>;
            })}</ol>
          </Panel>
          <Panel title="Your study map" sub="One syllabus for every saved notice" aside={<Button asChild size="sm" variant="ghost"><Link href="/jobhunt/syllabus" data-testid="link-study-map">Open<ArrowRight className="ml-1 h-4 w-4" /></Link></Button>} testId="panel-study-map">
            {syllabus.data?.items.length ? <div className="grid grid-cols-3 gap-1.5 text-center">
              {[['Notices', syllabus.data.items.length], ['Topics', syllabus.data.topicCount], ['Shared', syllabus.data.sharedTopicCount]].map(([label, value]) => <div key={label} className="rounded-lg bg-secondary/60 px-1.5 py-2.5"><p className="font-display text-xl font-bold tabular-nums text-primary">{value}</p><p className="text-[11px] font-semibold text-muted-foreground">{label}</p></div>)}
              <p className="col-span-3 mt-1 text-left text-xs text-muted-foreground">“Shared” topics appear in two or more of your exams.{syllabus.data.preparingCount > 0 ? ` Preparing ${syllabus.data.preparingCount} more syllabus${syllabus.data.preparingCount === 1 ? '' : 'es'}…` : ''}</p>
            </div> : <p className="text-sm leading-6 text-muted-foreground">Save notices you want to apply for. Their syllabi combine here into one study plan, with the topics most exams share first.</p>}
          </Panel>
        </div>
      </div>

      {data && data.actionableCount > 0 && <section aria-labelledby="jobhunt-insights">
        <SectionHeading id="jobhunt-insights" title="Where you stand" sub="Built from the open notices and your profile" />
        <div className={`grid gap-4 ${hasDeadlineChart || data.topSectors.length ? 'lg:grid-cols-2' : ''}`}>
          {hasDeadlineChart && <Panel title="Recommended notices closing" sub="Last dates in each of the next 8 weeks" testId="panel-deadline-weeks">
            <ColumnChart label="Recommended notices closing per week" data={data.deadlineWeeks.map((week) => ({ key: week.weekStart, label: shortDate(week.weekStart), value: week.count, detail: `${week.count} notice${week.count === 1 ? '' : 's'} closing from ${shortDate(week.weekStart)}` }))} />
          </Panel>}
          <Panel title="How open notices match you" sub="Every notice you can still act on, by profile match" testId="panel-match-bands">
            <BarList label="Open notices by match" total={Math.max(1, data.actionableCount)} rows={data.matchBands.map((band) => ({ key: band.label, label: band.label, value: band.count, detail: `${band.count} notices` }))} />
          </Panel>
          {data.topSectors.length > 0 && <Panel title="Top sectors for you" sub="Among recommended notices" testId="panel-top-sectors">
            <BarList label="Recommended notices by sector" rows={data.topSectors.map((row) => ({ key: row.sector, label: labelFor(row.sector), value: row.count, detail: `${row.count} notices` }))} />
          </Panel>}
        </div>
      </section>}
    </>}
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
const LIFECYCLE_OPTIONS: { value: Exclude<LifecycleFilter, ''>; label: string }[] = [
  { value: 'upcoming', label: 'Opening soon' }, { value: 'open', label: 'Applications open' }, { value: 'unknown', label: 'Dates not confirmed' },
  { value: 'closed', label: 'Closed' }, { value: 'exam_announced', label: 'Exam announced' }, { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' }, { value: 'archived', label: 'Archived' },
];

export function JobHuntJobs({ recommended = false }: { recommended?: boolean }) {
  useTitle(recommended ? 'Recommended · JobHunt' : 'Discover · JobHunt');
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [lifecycle, setLifecycle] = useState<LifecycleFilter>('');
  const [sector, setSector] = useState('');
  const [view, setView] = useState<View>(recommended ? 'recommended' : 'all');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  const params = useMemo(() => ({ page, view, ...(search ? { search } : {}), ...(state ? { state } : {}), ...(sector ? { sector } : {}), ...(lifecycle ? { lifecycle } : {}) }), [page, view, search, state, sector, lifecycle]);
  const query = useListJobhuntJobs(params, { query: { queryKey: getListJobhuntJobsQueryKey(params), placeholderData: (previous) => previous } });
  const profile = useGetJobhuntProfile({ query: { queryKey: getGetJobhuntProfileQueryKey() } });
  const { toggle, pending } = useToggleSave();
  const missing = profile.data ? [!profile.data.socialCategory && 'category', !profile.data.gender && 'gender', profile.data.pwbd == null && 'disability (PwBD)', !profile.data.qualifications.length && 'qualifications'].filter(Boolean) as string[] : [];
  const activeFilters = [state, sector, lifecycle].filter(Boolean).length;
  const reset = (apply: () => void) => { apply(); setPage(1); };
  const pages = query.data ? Math.max(1, Math.ceil(query.data.matchCount / query.data.pageSize)) : 1;
  const goTo = (next: number) => { setPage(next); window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const first = query.data ? (page - 1) * query.data.pageSize + 1 : 0;
  const last = query.data ? Math.min(query.data.matchCount, page * query.data.pageSize) : 0;
  const chips = [
    state && { key: 'state', label: state, clear: () => setState('') },
    sector && { key: 'sector', label: `Sector: ${sector}`, clear: () => setSector('') },
    lifecycle && { key: 'lifecycle', label: LIFECYCLE_OPTIONS.find((o) => o.value === lifecycle)?.label ?? lifecycle, clear: () => setLifecycle('') },
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[];

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Discover" title="Find government jobs" sub="Official central, state and Union Territory notices, with the ones that best fit your profile first." />
    <section className="jobhunt-panel mb-4 p-3 sm:p-4" aria-label="Search and filter notices">
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search notices</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" className="min-h-11 bg-white pl-10 text-[15px]" value={search} onChange={(e) => reset(() => setSearch(e.target.value))} placeholder="Post, authority or notice no." data-testid="input-job-search" /></label>
        <Button type="button" variant={filtersOpen || activeFilters ? 'secondary' : 'outline'} className="min-h-11 shrink-0 px-3 sm:px-4" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-controls="job-filters" data-testid="button-toggle-filters">
          <SlidersHorizontal className="h-4 w-4 sm:mr-2" aria-hidden /><span className="sr-only sm:not-sr-only">Filters</span>{activeFilters ? <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">{activeFilters}</span> : null}
        </Button>
      </div>
      {filtersOpen && <div id="job-filters" className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-3">
        <label className="jobhunt-label">State or Union Territory<div className="jobhunt-field"><select value={state} onChange={(e) => reset(() => setState(e.target.value))} className={selectClass} data-testid="select-job-state"><option value="">All India</option>{indiaStates.map((place) => <option key={place} value={place}>{place}</option>)}</select></div></label>
        <label className="jobhunt-label">Application stage<div className="jobhunt-field"><select value={lifecycle} onChange={(e) => reset(() => setLifecycle(e.target.value as LifecycleFilter))} className={selectClass} data-testid="select-job-lifecycle"><option value="">Any stage</option>{LIFECYCLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div></label>
        <label className="jobhunt-label">Sector<div className="jobhunt-field"><Input className="min-h-10" value={sector} onChange={(e) => reset(() => setSector(e.target.value))} placeholder="For example, education" data-testid="input-job-sector" /></div></label>
      </div>}
    </section>

    <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="radiogroup" aria-label="Show">
      <div className="flex w-max gap-1.5">{VIEWS.map((option) => <button key={option.value} type="button" role="radio" aria-checked={view === option.value} onClick={() => reset(() => setView(option.value))} data-testid={`chip-view-${option.value}`}
        className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${view === option.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground/75 hover:border-primary/40 hover:text-primary'}`}>
        {view === option.value && <Check className="h-3.5 w-3.5" aria-hidden />}{option.label}</button>)}</div>
    </div>

    {missing.length > 0 && <div className="mb-4 flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-profile-nudge"><p className="text-sm leading-6"><strong className="text-primary">Get better matches.</strong> Add your {missing.join(', ')} so posts reserved for you are matched correctly.</p><Button asChild variant="outline" className="min-h-10 shrink-0 bg-card"><Link href={`/jobhunt/profile?step=${missing.includes('qualifications') && missing.length === 1 ? 'qualifications' : 'eligibility'}`} data-testid="link-profile-nudge">Complete profile<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>}

    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-sm text-muted-foreground" data-testid="text-job-result-count" aria-live="polite">{query.data ? query.data.matchCount ? <>Showing <strong className="text-foreground">{first.toLocaleString('en-IN')}–{last.toLocaleString('en-IN')}</strong> of <strong className="text-foreground">{query.data.matchCount.toLocaleString('en-IN')}</strong> notices · best match first</> : 'No notices found' : 'Searching…'}</p>
      {chips.length > 0 && <ul className="flex flex-wrap gap-1.5" aria-label="Active filters">
        {chips.map((chip) => <li key={chip.key}><button type="button" onClick={() => reset(chip.clear)} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-primary/[0.07] px-3 text-xs font-semibold text-primary hover:bg-primary/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Remove filter ${chip.label}`}>{chip.label}<X className="h-3.5 w-3.5" aria-hidden /></button></li>)}
        <li><button type="button" onClick={() => reset(() => { setState(''); setSector(''); setLifecycle(''); })} className="min-h-8 px-2 text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-primary hover:underline">Clear all</button></li>
      </ul>}
    </div>

    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : query.data?.jobs.length
      ? <div className={`space-y-3 transition-opacity ${query.isFetching ? 'opacity-60' : ''}`} aria-busy={query.isFetching}>{query.data.jobs.map((job) => <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} />)}</div>
      : query.data && !query.data.verifiedCatalogueReady ? <EmptyNotice title="No official notices indexed yet" body="No approved source has returned a notice yet. We do not fill results with sample vacancies." />
      : <EmptyNotice title="No notices match this view" body="Try another view, remove a filter or search with a shorter word." href="/jobhunt/profile" action="Review your profile" />}
    {query.data && pages > 1 && <nav aria-label="Result pages" className="mt-6 flex items-center justify-between gap-3">
      <Button variant="outline" className="min-h-11" onClick={() => goTo(Math.max(1, page - 1))} disabled={page <= 1} data-testid="button-jobs-previous"><ArrowLeft className="h-4 w-4 sm:mr-2" aria-hidden /><span className="sr-only sm:not-sr-only">Previous</span></Button>
      <span className="text-sm text-muted-foreground" data-testid="text-jobs-page">Page <strong className="text-foreground">{page}</strong> of {pages}</span>
      <Button variant="outline" className="min-h-11" onClick={() => goTo(Math.min(pages, page + 1))} disabled={page >= pages} data-testid="button-jobs-next"><span className="sr-only sm:not-sr-only">Next</span><ArrowRight className="h-4 w-4 sm:ml-2" aria-hidden /></Button>
    </nav>}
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
    <Link href="/jobhunt/jobs" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline" data-testid="link-back-jobs"><ArrowLeft className="h-4 w-4" />Back to notices</Link>
    <header className="jobhunt-panel mb-5 overflow-hidden">
      <div className="p-5 sm:p-7">
        <p className="break-words text-sm font-semibold text-accent">{job.authority}<span className="font-normal text-muted-foreground"> · {job.state || 'All India'}</span></p>
        <h1 className={`mt-2 break-words font-display font-bold leading-tight text-primary ${job.title.length > 90 ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'}`}>{job.title}</h1>
        {(job.department || job.sector) && <p className="mt-1.5 break-words text-muted-foreground">{job.department || labelFor(job.sector)}</p>}
        <div className="mt-4 flex flex-wrap gap-1.5">{(job.lifecycle === 'upcoming' ? job.openDate : job.closeDate) || job.lifecycle === 'open' || job.lifecycle === 'upcoming' ? <DeadlineChip date={job.lifecycle === 'upcoming' ? job.openDate : job.closeDate} lifecycle={job.lifecycle} /> : null}<span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground" data-testid="status-job-detail-lifecycle">{lifecycleLabel(job.lifecycle)}</span><EligibilityChip status={eligibility.status} /><VerificationChip job={job} /></div>
      </div>
      <dl className="grid grid-cols-2 divide-border border-t border-border bg-secondary/35 sm:grid-cols-4 sm:divide-x">{[['Last date', dateFor(job.closeDate)], ['Vacancies', job.vacancies?.toLocaleString('en-IN') || 'Not stated'], ['Pay', textOr(job.payRange)], ['Application fee', job.applicationFee === null ? 'See notice' : `₹${job.applicationFee}`]].map(([k, v]) => <div key={k} className="min-w-0 px-5 py-3.5 sm:px-6"><dt className="text-xs font-medium text-muted-foreground">{k}</dt><dd className="mt-0.5 break-words font-semibold text-foreground">{v}</dd></div>)}</dl>
    </header>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Tabs defaultValue="summary" className="order-2 min-w-0 lg:order-1">
        <TabsList className="mb-3 grid h-auto w-full grid-cols-2 gap-1 bg-secondary/70 p-1 sm:flex sm:justify-start">
          <TabsTrigger value="summary" className="min-h-10" data-testid="tab-summary">Summary</TabsTrigger>
          <TabsTrigger value="eligibility" className="min-h-10" data-testid="tab-eligibility">Who can apply</TabsTrigger>
          <TabsTrigger value="syllabus" className="min-h-10" data-testid="tab-syllabus">Syllabus</TabsTrigger>
          <TabsTrigger value="dates" className="min-h-10" data-testid="tab-dates">Dates and links</TabsTrigger>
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

      <aside className="order-1 min-w-0 space-y-3 lg:sticky lg:top-24 lg:order-2 lg:self-start">
        <div className="jobhunt-panel p-4">
          <p className="mb-3 text-xs font-semibold text-muted-foreground">How this notice fits you</p>
          <MatchBadge match={job.match} size="lg" />
          {job.match.highlights.length > 0 && <ul className="mt-3 space-y-1.5 text-sm text-foreground/80">{job.match.highlights.map((h) => <li key={h} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/50" aria-hidden />{h}</li>)}</ul>}
          <p className="mt-3 rounded-lg bg-secondary/70 px-3 py-2 text-sm font-semibold" data-testid="text-eligibility-status">{eligibilityLabel(eligibility.status)}</p>
        </div>
        <div className="jobhunt-panel grid grid-cols-2 gap-2 p-3 lg:grid-cols-1 lg:p-4">
          <Button type="button" variant={job.saved ? 'secondary' : 'default'} className="h-auto min-h-11 whitespace-normal" onClick={() => toggle(job)} disabled={saving} aria-pressed={job.saved} data-testid="button-detail-save">{job.saved ? <BookmarkCheck className="mr-2 h-4 w-4" /> : <Bookmark className="mr-2 h-4 w-4" />}{saving ? 'Saving…' : job.saved ? 'Saved' : 'Save notice'}</Button>
          <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={startTracking} disabled={addApplication.isPending || Boolean(job.applicationStatus)} data-testid="button-track-application"><ClipboardList className="mr-2 h-4 w-4" />{job.applicationStatus ? `In tracker · ${STATUS_LABELS[job.applicationStatus] ?? labelFor(job.applicationStatus)}` : 'Track application'}</Button>
          <Button asChild variant="outline" className="col-span-2 min-h-11 lg:col-span-1"><a href={job.officialNoticeUrl} target="_blank" rel="noreferrer">Official notice<ExternalLink className="ml-2 h-4 w-4" /><span className="sr-only"> (opens in a new tab)</span></a></Button>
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
      aside={saved.length ? <Button asChild className="min-h-11"><Link href="/jobhunt/syllabus" data-testid="link-saved-syllabus"><BookOpenCheck className="mr-2 h-4 w-4" />Study map</Link></Button> : undefined} />
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : saved.length ? <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{saved.length} saved · {saved.filter(({ job }) => job.closeDate && job.closeDate >= new Date().toISOString().slice(0, 10)).length} still open for applications</p>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">Sort by<select value={sort} onChange={(e) => setSort(e.target.value as SavedSort)} className="min-h-9 rounded-md border border-input bg-card px-2 text-sm text-foreground" data-testid="select-saved-sort"><option value="deadline">Last date</option><option value="recent">Recently saved</option><option value="match">Best match</option></select></label>
      </div>
      <div className="space-y-3">{saved.map(({ job }) => {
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
          <h2 id={`phase-${phase.id}`} className="mb-2.5 flex items-center justify-between px-1.5 pt-0.5 text-sm font-semibold text-primary">{phase.label}<span className="rounded-full bg-card px-2 text-xs tabular-nums text-muted-foreground">{items.length}</span></h2>
          <div className="space-y-2.5">{items.length ? items.map((app) => <article key={app.id} className="min-w-0 rounded-xl border border-border bg-card p-3.5 shadow-sm" data-testid={`card-application-${app.id}`}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-accent">{app.job.authority}</p><h3 className="mt-0.5 line-clamp-3 break-words text-sm font-semibold leading-snug text-primary" title={app.job.title}><Link href={`/jobhunt/jobs/${app.job.id}`} className="hover:underline">{app.job.title}</Link></h3></div>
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
          </article>) : <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-xs leading-5 text-muted-foreground">Nothing here yet. Change an application's status to move it here.</p>}</div>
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
