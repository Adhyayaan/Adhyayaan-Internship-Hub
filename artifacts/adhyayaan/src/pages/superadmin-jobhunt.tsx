import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, ExternalLink, FileCheck2, LoaderCircle, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { Link } from 'wouter';
import {
  getListJobhuntJobsQueryKey,
  getListSuperadminJobhuntNoticesQueryKey,
  useBulkPublishSuperadminJobhuntNotices,
  useCreateSuperadminJobhuntNotice,
  getListSuperadminJobhuntSourcesQueryKey,
  useListSuperadminJobhuntNotices,
  useListSuperadminJobhuntSources,
  useRefreshSuperadminJobhuntSource,
  useUpdateSuperadminJobhuntNotice,
  useVerifySuperadminJobhuntNotice,
  type CareerJobPostInput,
  type SuperadminJobNotice,
  type SuperadminJobNoticeInput,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { NoticeReadingPanel } from '@/components/app/notice-reading';

const postSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(2, 'Enter the official post title.').max(160),
  postCode: z.string().nullable(),
  vacancies: z.number().nullable(),
  employmentType: z.string().trim().min(2, 'Enter the employment type.').max(80),
  payRange: z.string().nullable(),
  locations: z.array(z.string()),
  categories: z.array(z.string()),
  requiredQualificationLevels: z.array(z.string()),
  requiredSubjects: z.array(z.string()),
  qualificationSummary: z.string(),
  minimumPercentage: z.number().nullable(),
  allowsPursuing: z.boolean(),
  minimumAge: z.number().nullable(),
  maximumAge: z.number().nullable(),
  ageCutoffDate: z.string().nullable(),
  selectionStages: z.array(z.string()),
  description: z.string(),
  examId: z.string().nullable(),
});
const noticeSchema = z.object({
  officialNumber: z.string().nullable(),
  title: z.string().trim().min(3, 'Enter the notice title.').max(200),
  authority: z.string().trim().min(2, 'Enter the recruiting authority.').max(160),
  department: z.string().nullable(),
  governmentLevel: z.string().trim().min(2, 'Enter the government level.'),
  state: z.string().nullable(),
  sector: z.string().trim().min(2, 'Enter the sector.'),
  publishedAt: z.string().nullable(),
  openDate: z.string().nullable(),
  closeDate: z.string().nullable(),
  applicationFee: z.number().nullable(),
  officialNoticeUrl: z.string().url('Enter the official HTTPS notice URL.').startsWith('https://', 'Use an HTTPS source URL.'),
  applicationUrl: z.string().nullable().refine((value) => !value || value.startsWith('https://'), 'Use an HTTPS application URL.'),
  lifecycle: z.enum(['upcoming', 'open', 'closed', 'exam_announced', 'completed', 'cancelled', 'archived', 'unknown']),
  posts: z.array(postSchema).min(1, 'Add at least one official post.'),
});
type NoticeForm = z.infer<typeof noticeSchema>;
const emptyPost: CareerJobPostInput = {
  title: '', postCode: null, vacancies: null, employmentType: '', payRange: null, locations: [], categories: [], requiredQualificationLevels: [], requiredSubjects: [], qualificationSummary: '', minimumPercentage: null, allowsPursuing: false, minimumAge: null, maximumAge: null, ageCutoffDate: null, selectionStages: [], description: '', examId: null,
};
const emptyNotice: SuperadminJobNoticeInput = {
  officialNumber: null, title: '', authority: '', department: null, governmentLevel: '', state: null, sector: '', publishedAt: null, openDate: null, closeDate: null, applicationFee: null, officialNoticeUrl: '', applicationUrl: null, lifecycle: 'upcoming', posts: [{ ...emptyPost }],
};
const inputClass = 'h-11 rounded-lg border-border bg-card focus-visible:ring-2 focus-visible:ring-accent';
const areaClass = 'min-h-24 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent';

function dateValue(value?: string | null) { return value ? value.slice(0, 10) : ''; }
function toInput(value: SuperadminJobNotice): SuperadminJobNoticeInput {
  return {
    officialNumber: value.officialNumber, title: value.title, authority: value.authority, department: value.department,
    governmentLevel: value.governmentLevel, state: value.state, sector: value.sector, publishedAt: dateValue(value.publishedAt),
    openDate: dateValue(value.openDate), closeDate: dateValue(value.closeDate), applicationFee: value.applicationFee,
    officialNoticeUrl: value.officialNoticeUrl, applicationUrl: value.applicationUrl, lifecycle: value.lifecycle,
    posts: value.posts.map((post) => ({
      id: post.id, title: post.title, postCode: post.postCode, vacancies: post.vacancies, employmentType: post.employmentType,
      payRange: post.payRange, locations: post.locations, categories: post.categories, requiredQualificationLevels: post.requiredQualificationLevels,
      requiredSubjects: post.requiredSubjects, qualificationSummary: post.qualificationSummary, minimumPercentage: post.minimumPercentage,
      allowsPursuing: post.allowsPursuing, minimumAge: post.minimumAge, maximumAge: post.maximumAge, ageCutoffDate: dateValue(post.ageCutoffDate),
      selectionStages: post.selectionStages, description: post.description, examId: post.examId,
    })),
  };
}
function splitList(text: string) { return text.split(',').map((part) => part.trim()).filter(Boolean); }
function StateTag({ state }: { state: string }) {
  const styles = state === 'verified' ? 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' : state === 'rejected' ? 'bg-destructive/10 text-destructive' : 'bg-accent/10 text-primary';
  const label = state === 'verified' ? 'Published' : state === 'rejected' ? 'Rejected' : state === 'indexed' ? 'Auto-indexed' : 'Pending review';
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${styles}`}>{label}</span>;
}

export default function SuperadminJobHuntPage() {
  useTitle('JobHunt catalogue');
  const { user, isLoading: authLoading } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const qc = useQueryClient();
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'verified' | 'rejected' | 'indexed'>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<SuperadminJobNotice | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [selectedNoticeIds, setSelectedNoticeIds] = useState<string[]>([]);
  const [allMatchingSelected, setAllMatchingSelected] = useState(false);
  const [excludedNoticeIds, setExcludedNoticeIds] = useState<string[]>([]);
  const [isBulkApproving, setIsBulkApproving] = useState(false);
  const [isSearchingSources, setIsSearchingSources] = useState(false);
  const [sourceProgress, setSourceProgress] = useState({ completed: 0, total: 0 });
  const params = useMemo(() => ({ search: search || undefined, verificationState: filter, page }), [search, filter, page]);
  const directory = useListSuperadminJobhuntNotices(params, { query: { enabled: allowed, queryKey: getListSuperadminJobhuntNoticesQueryKey(params), placeholderData: (previous) => previous } });
  const sourcesDirectory = useListSuperadminJobhuntSources({ query: { enabled: allowed, queryKey: getListSuperadminJobhuntSourcesQueryKey() } });
  const createNotice = useCreateSuperadminJobhuntNotice();
  const updateNotice = useUpdateSuperadminJobhuntNotice();
  const verifyNotice = useVerifySuperadminJobhuntNotice();
  const bulkPublishNotices = useBulkPublishSuperadminJobhuntNotices();
  const refreshSource = useRefreshSuperadminJobhuntSource();
  const form = useForm<NoticeForm>({ resolver: zodResolver(noticeSchema), defaultValues: emptyNotice });
  const posts = useFieldArray({ control: form.control, name: 'posts', keyName: 'fieldKey' });
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchDraft.trim().slice(0, 120)); setPage(1); }, 280);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);
  const clearSelection = () => {
    setSelectedNoticeIds([]);
    setAllMatchingSelected(false);
    setExcludedNoticeIds([]);
  };
  const isNoticeSelected = (id: string) => allMatchingSelected
    ? !excludedNoticeIds.includes(id)
    : selectedNoticeIds.includes(id);
  const setCurrentPageSelection = (noticeIds: string[], checked: boolean) => {
    if (allMatchingSelected) {
      setExcludedNoticeIds((current) => checked
        ? current.filter((id) => !noticeIds.includes(id))
        : [...new Set([...current, ...noticeIds])]);
      return;
    }
    setSelectedNoticeIds(checked ? noticeIds : []);
  };
  const toggleNoticeSelection = (noticeId: string, checked: boolean) => {
    if (allMatchingSelected) {
      setExcludedNoticeIds((current) => checked
        ? current.filter((id) => id !== noticeId)
        : current.includes(noticeId) ? current : [...current, noticeId]);
      return;
    }
    setSelectedNoticeIds((current) => checked
      ? current.includes(noticeId) ? current : [...current, noticeId]
      : current.filter((id) => id !== noticeId));
  };
  const selectAllMatchingNotices = () => {
    setSelectedNoticeIds([]);
    setExcludedNoticeIds([]);
    setAllMatchingSelected(true);
  };
  useEffect(() => { clearSelection(); }, [search, filter]);
  useEffect(() => {
    if (!allMatchingSelected) {
      setSelectedNoticeIds([]);
      setExcludedNoticeIds([]);
    }
  }, [page, allMatchingSelected]);
  const closeForm = () => { setEditing(null); setIsCreating(false); setError(''); form.reset(emptyNotice); };
  const startCreate = () => { clearSelection(); setEditing(null); setIsCreating(true); setError(''); form.reset(emptyNotice); };
  const startEdit = (notice: SuperadminJobNotice) => { clearSelection(); setEditing(notice); setIsCreating(false); setError(''); form.reset(toInput(notice)); };
  const refreshCatalogue = async () => Promise.all([
    qc.invalidateQueries({ queryKey: getListSuperadminJobhuntNoticesQueryKey() }),
    qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() }),
  ]);
  const submit = async (values: NoticeForm) => {
    setError(''); setMessage('');
    const clean = values as SuperadminJobNoticeInput;
    clean.officialNumber = clean.officialNumber?.trim() || null;
    clean.department = clean.department?.trim() || null;
    clean.state = clean.state?.trim() || null;
    clean.publishedAt = clean.publishedAt || null;
    clean.openDate = clean.openDate || null;
    clean.closeDate = clean.closeDate || null;
    clean.applicationUrl = clean.applicationUrl?.trim() || null;
    clean.posts = clean.posts.map((post) => ({
      ...post,
      postCode: post.postCode?.trim() || null,
      vacancies: post.vacancies === undefined || Number.isNaN(post.vacancies) ? null : post.vacancies,
      payRange: post.payRange?.trim() || null,
      minimumPercentage: post.minimumPercentage === undefined || Number.isNaN(post.minimumPercentage) ? null : post.minimumPercentage,
      minimumAge: post.minimumAge === undefined || Number.isNaN(post.minimumAge) ? null : post.minimumAge,
      maximumAge: post.maximumAge === undefined || Number.isNaN(post.maximumAge) ? null : post.maximumAge,
      ageCutoffDate: post.ageCutoffDate || null,
      examId: post.examId?.trim() || null,
      locations: Array.isArray(post.locations) ? post.locations : [],
      categories: Array.isArray(post.categories) ? post.categories as CareerJobPostInput['categories'] : [],
      requiredQualificationLevels: Array.isArray(post.requiredQualificationLevels) ? post.requiredQualificationLevels as CareerJobPostInput['requiredQualificationLevels'] : [],
      requiredSubjects: Array.isArray(post.requiredSubjects) ? post.requiredSubjects : [],
      selectionStages: Array.isArray(post.selectionStages) ? post.selectionStages : [],
    }));
    try {
      if (editing) {
        await updateNotice.mutateAsync({ id: editing.id, data: clean });
        setMessage('Notice saved. It is pending review again and is not visible to students.');
      } else {
        await createNotice.mutateAsync({ data: clean });
        setMessage('Draft notice created. Review the source and notice details before publishing.');
      }
      await refreshCatalogue(); closeForm();
    } catch (cause) { setError(`Notice could not be saved. ${errMsg(cause)}`); }
  };
  const verify = async (notice: SuperadminJobNotice, state: 'verified' | 'rejected') => {
    const note = reviewNote.trim();
    if (state === 'rejected' && note.length < 10) { setError('Enter a clear reason of at least 10 characters before rejecting this notice.'); return; }
    setError(''); setMessage('');
    try {
      await verifyNotice.mutateAsync({ id: notice.id, data: { verificationState: state, note } });
      if (allMatchingSelected) setExcludedNoticeIds((current) => current.includes(notice.id) ? current : [...current, notice.id]);
      else setSelectedNoticeIds((current) => current.filter((id) => id !== notice.id));
      await refreshCatalogue();
      setMessage(state === 'verified' ? 'Notice published to the student JobHunt catalogue.' : 'Notice rejected. It remains hidden from students.');
      setRejecting(null); setReviewNote('');
    } catch (cause) { setError(`Review could not be saved. ${errMsg(cause)}`); }
  };
  const refreshList = async () => {
    setError('');
    clearSelection();
    try {
      await Promise.all([directory.refetch(), sourcesDirectory.refetch()]);
      setMessage('Catalogue list refreshed from indexed records.');
    } catch (cause) { setError(`Catalogue list could not be refreshed. ${errMsg(cause)}`); }
  };
  const searchOfficialPortals = async () => {
    const enabledSources = sourcesDirectory.data?.sources.filter((source) => source.enabled) ?? [];
    if (enabledSources.length === 0) {
      setError(sourcesDirectory.isLoading ? 'Official portal list is still loading.' : 'There are no enabled official portals to search.');
      return;
    }
    setError('');
    setMessage('');
    clearSelection();
    setIsSearchingSources(true);
    setSourceProgress({ completed: 0, total: enabledSources.length });
    let indexedTotal = 0;
    let issueCount = 0;
    try {
      for (let offset = 0; offset < enabledSources.length; offset += 4) {
        const batch = enabledSources.slice(offset, offset + 4);
        const results = await Promise.allSettled(batch.map((source) => refreshSource.mutateAsync({ id: source.id })));
        for (const result of results) {
          if (result.status === 'rejected' || result.value.error) issueCount += 1;
          else indexedTotal += result.value.indexedCount;
        }
        setSourceProgress({ completed: Math.min(offset + batch.length, enabledSources.length), total: enabledSources.length });
      }
      await Promise.all([refreshCatalogue(), sourcesDirectory.refetch()]);
      setMessage(`Official portal search finished. ${enabledSources.length - issueCount} sources checked; ${indexedTotal} listings found.${issueCount ? ` ${issueCount} source checks had an issue or were already running.` : ''}`);
    } catch (cause) {
      setError(`Portal search could not be completed. ${errMsg(cause)}`);
    } finally {
      setIsSearchingSources(false);
    }
  };
  const bulkApproveSelected = async () => {
    const selectedPublishable = (data?.notices ?? [])
      .filter((notice) => isNoticeSelected(notice.id) && ['pending', 'indexed'].includes(notice.verificationState));
    const selectedAutoIndexed = selectedPublishable.filter((notice) => notice.verificationState === 'indexed').length;
    const selectedAcrossPagesCount = Math.max(0, (data?.matchCount ?? 0) - excludedNoticeIds.length);
    const hasSelection = allMatchingSelected ? selectedAcrossPagesCount > 0 : selectedNoticeIds.length > 0;
    const hasPublishableSelection = allMatchingSelected ? hasSelection : selectedPublishable.length > 0;
    if (!hasPublishableSelection) return;
    const requiresConfirmation = allMatchingSelected || selectedAutoIndexed > 0;
    if (requiresConfirmation && !window.confirm(
      allMatchingSelected
        ? `All ${selectedAcrossPagesCount} notices matching the current search and review-state filter are selected across every page. This will publish only notices currently pending review or auto-indexed; published and rejected notices will not change. Confirm that you have reviewed the official sources and extracted details for any auto-indexed notices. Continue?`
        : `You are about to publish ${selectedPublishable.length} selected notices, including ${selectedAutoIndexed} auto-indexed ${selectedAutoIndexed === 1 ? 'notice' : 'notices'}. Confirm that you checked each official source and reviewed the extracted title, eligibility, vacancies, application dates, and links. Published notices will be visible to students.`,
    )) return;
    setError('');
    setMessage('');
    setIsBulkApproving(true);
    try {
      const result = await bulkPublishNotices.mutateAsync({
        data: {
          allMatching: allMatchingSelected,
          noticeIds: allMatchingSelected ? undefined : selectedNoticeIds,
          excludedNoticeIds: allMatchingSelected ? excludedNoticeIds : undefined,
          search: allMatchingSelected ? search || undefined : undefined,
          verificationState: allMatchingSelected ? filter : 'all',
          confirmAutoIndexed: requiresConfirmation,
        },
      });
      clearSelection();
      await refreshCatalogue();
      if (result.publishedCount === 0) setMessage(`No pending or auto-indexed notices were eligible for publication. ${result.skippedCount} other ${result.skippedCount === 1 ? 'notice was' : 'notices were'} left unchanged.`);
      else setMessage(`${result.publishedCount} notice${result.publishedCount === 1 ? '' : 's'} published to the student JobHunt catalogue.${result.skippedCount ? ` ${result.skippedCount} ineligible ${result.skippedCount === 1 ? 'notice was' : 'notices were'} left unchanged.` : ''}`);
    } catch (cause) {
      setError(`Bulk approval stopped. ${errMsg(cause)}`);
    } finally {
      setIsBulkApproving(false);
    }
  };
  if (authLoading) return <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8" aria-busy="true" data-testid="status-jobhunt-auth-loading"><SkeletonBlock className="h-12 w-1/3" /><SkeletonBlock className="h-40" /><SkeletonBlock className="h-64" /></div>;
  if (!allowed) return <div className="mx-auto max-w-xl p-4 sm:p-8"><EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>This catalogue is restricted to Superadmins. Official notices can only be published after review.</p><Button asChild variant="outline" className="mt-3"><Link href={user?.isAdmin ? '/admin' : user?.isGuide ? '/guide' : '/'} data-testid="link-jobhunt-access-home">Return to your workspace</Link></Button></EmptyPanel></div>;
  const data = directory.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.matchCount / Math.max(1, data.pageSize))) : 1;
  const visibleNotices = data?.notices ?? [];
  const selectedVisibleNotices = visibleNotices.filter((notice) => isNoticeSelected(notice.id));
  const selectedPublishableCount = selectedVisibleNotices.filter((notice) => ['pending', 'indexed'].includes(notice.verificationState)).length;
  const selectedAutoIndexedCount = selectedVisibleNotices.filter((notice) => notice.verificationState === 'indexed').length;
  const visiblePublishableCount = visibleNotices.filter((notice) => ['pending', 'indexed'].includes(notice.verificationState)).length;
  const selectedAcrossPagesCount = Math.max(0, (data?.matchCount ?? 0) - excludedNoticeIds.length);
  const hasAnySelection = allMatchingSelected ? selectedAcrossPagesCount > 0 : selectedNoticeIds.length > 0;
  const field = (name: keyof NoticeForm, label: string, options: { type?: string; required?: boolean; hint?: string; testId?: string } = {}) => (
    <label className="block min-w-0 space-y-1.5 text-sm font-semibold text-primary">{label}{options.required && <span className="ml-1 text-accent" aria-hidden="true">*</span>}
      <Input {...form.register(name as never, options.type === 'number' ? { setValueAs: (v: string) => v === '' ? null : Number(v) } : {})} type={options.type || 'text'} className={inputClass} data-testid={options.testId || `input-notice-${name}`} />
      {options.hint && <span className="block text-xs font-normal text-muted-foreground">{options.hint}</span>}{form.formState.errors[name] && <span role="alert" className="block text-xs font-medium text-destructive">{String(form.formState.errors[name]?.message || 'Check this field.')}</span>}
    </label>
  );
  const dateField = (name: 'publishedAt' | 'openDate' | 'closeDate', label: string) => <label className="block space-y-1.5 text-sm font-semibold text-primary">{label}<Input type="date" {...form.register(name)} className={inputClass} data-testid={`input-notice-${name}`} /></label>;
  const listField = (name: `posts.${number}.${'locations' | 'categories' | 'requiredQualificationLevels' | 'requiredSubjects' | 'selectionStages'}`, label: string, hint: string) => {
    const idx = Number(name.split('.')[1]); const key = name.split('.')[2] as 'locations' | 'categories' | 'requiredQualificationLevels' | 'requiredSubjects' | 'selectionStages';
    const current = form.watch(`posts.${idx}.${key}`) || [];
    return <label className="block space-y-1.5 text-sm font-semibold text-primary">{label}<textarea className={areaClass} value={current.join(', ')} onChange={(event) => form.setValue(name, splitList(event.target.value) as never, { shouldDirty: true })} aria-describedby={`${name}-hint`} data-testid={`input-${name.replaceAll('.', '-')}`} /><span id={`${name}-hint`} className="block text-xs font-normal text-muted-foreground">{hint}</span></label>;
  };
  return <main className="mx-auto min-w-0 max-w-6xl space-y-6 p-1 sm:p-2" data-testid="page-superadmin-jobhunt">
    <header className="rise flex min-w-0 flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-accent"><span className="h-px w-6 bg-accent" />Official catalogue</p><h1 className="mt-2 font-display text-3xl font-black leading-tight text-primary sm:text-4xl" data-testid="text-jobhunt-title">JobHunt notices</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">Students can view clearly labeled discoveries from approved portals and reviewed notices. Only reviewed records are marked as published. Search official portals checks enabled sources; Refresh list reloads records already found.</p></div>
      {!isCreating && !editing && <div className="flex w-full flex-col gap-2 lg:mb-1 lg:w-auto lg:flex-row lg:flex-wrap">
        <Button type="button" variant="outline" onClick={() => void searchOfficialPortals()} disabled={isSearchingSources || sourcesDirectory.isLoading || !sourcesDirectory.data?.sources.some((source) => source.enabled)} className="min-h-11 w-full lg:w-auto" data-testid="button-search-jobhunt-portals">
          {isSearchingSources ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
          {isSearchingSources ? `Searching ${sourceProgress.completed}/${sourceProgress.total} portals` : 'Search official portals'}
        </Button>
        <Button type="button" variant="outline" onClick={() => void refreshList()} disabled={directory.isFetching || isSearchingSources} className="min-h-11 w-full lg:w-auto" data-testid="button-refresh-jobhunt-list"><RefreshCw className={`mr-2 h-4 w-4 ${directory.isFetching ? 'animate-spin' : ''}`} />Refresh list</Button>
        <Button onClick={startCreate} className="min-h-11 w-full lg:w-auto" data-testid="button-create-jobhunt-notice"><Plus className="mr-2 h-4 w-4" />Add official notice</Button>
      </div>}
    </header>
    {message && <p role="status" className="rounded-xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] px-4 py-3 text-sm text-[hsl(var(--ledger))]" data-testid="status-jobhunt-result">{message}</p>}
    {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="status-jobhunt-error">{error}</p>}
    {(isCreating || editing) && <section className="jobhunt-panel overflow-hidden" aria-labelledby="notice-form-title">
       <div className="flex items-start gap-3 border-b border-border bg-secondary/40 p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><FileCheck2 className="h-5 w-5" /></span><div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">{editing ? 'Update and return to review' : 'New draft'}</p><h2 id="notice-form-title" className="mt-1 break-words text-xl font-black text-primary">{editing ? editing.verificationState === 'verified' ? 'Edit published notice' : 'Edit official notice' : 'Create official notice'}</h2><p className="mt-1 text-sm text-muted-foreground">Use the notice as published by its recruiting authority. Fields with an asterisk are required.</p>{editing?.verificationState === 'verified' && <p className="mt-2 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-sm leading-relaxed text-primary">Saving changes will temporarily hide this published notice. Review and publish it again after editing.</p>}</div></div>
      <form onSubmit={form.handleSubmit(submit)} className="min-w-0 space-y-6 p-4 sm:p-6" noValidate data-testid="form-jobhunt-notice">
        <section className="min-w-0 space-y-3"><h3 className="border-b border-border pb-2 text-base font-bold text-primary">Notice source and schedule</h3><div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {field('title', 'Official notice title', { required: true, testId: 'input-notice-title' })}{field('authority', 'Recruiting authority', { required: true })}{field('officialNumber', 'Notice number')}{field('department', 'Department')}{field('governmentLevel', 'Government level', { required: true, hint: 'For example: Central or State' })}{field('state', 'State or territory')}{field('sector', 'Sector', { required: true })}{field('applicationFee', 'Application fee (INR)', { type: 'number', hint: 'Leave empty if not stated in the official notice.' })}
          {dateField('publishedAt', 'Published date')}{dateField('openDate', 'Applications open')}{dateField('closeDate', 'Application deadline')}
          <label className="block space-y-1.5 text-sm font-semibold text-primary">Notice lifecycle<select {...form.register('lifecycle')} className={`${inputClass} w-full px-3`} data-testid="select-notice-lifecycle"><option value="upcoming">Upcoming</option><option value="open">Applications open</option><option value="closed">Applications closed</option><option value="exam_announced">Exam announced</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="archived">Archived</option><option value="unknown">Unknown</option></select></label>
          {field('officialNoticeUrl', 'Official notice URL', { required: true, hint: 'HTTPS source link required.', testId: 'input-notice-official-url' })}{field('applicationUrl', 'Application URL', { hint: 'HTTPS link, if the notice provides one.' })}
        </div></section>
        <section className="min-w-0 space-y-4"><div className="flex flex-col items-start justify-between gap-3 border-b border-border pb-2 lg:flex-row lg:items-end"><div className="min-w-0"><h3 className="text-base font-bold text-primary">Official posts</h3><p className="mt-1 text-xs text-muted-foreground">Enter only vacancies and eligibility details stated in the source. Saved posts cannot be removed here.</p></div><Button type="button" variant="outline" onClick={() => posts.append({ ...emptyPost })} className="min-h-11 w-full lg:w-auto" data-testid="button-add-notice-post"><Plus className="mr-2 h-4 w-4" />Add post</Button></div>
           {posts.fields.map((post, index) => <fieldset key={post.fieldKey} className="jobhunt-rail min-w-0 space-y-4 rounded-r-xl bg-background/50 py-3 pl-3 pr-2 sm:pl-5" data-testid={`group-notice-post-${index}`}><legend className="px-1 text-sm font-bold text-primary">Post {index + 1}{post.id && <span className="ml-2 text-xs font-normal text-muted-foreground">Saved post</span>}</legend>
             <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Post title<Input {...form.register(`posts.${index}.title`)} className={inputClass} data-testid={`input-post-title-${index}`} />{form.formState.errors.posts?.[index]?.title && <span role="alert" className="text-xs text-destructive">{form.formState.errors.posts[index]?.title?.message}</span>}</label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Post code<Input {...form.register(`posts.${index}.postCode`)} className={inputClass} data-testid={`input-post-code-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Vacancies<Input type="number" min="0" {...form.register(`posts.${index}.vacancies`, { setValueAs: (v: string) => v === '' ? null : Number(v) })} className={inputClass} data-testid={`input-post-vacancies-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Employment type<Input {...form.register(`posts.${index}.employmentType`)} className={inputClass} data-testid={`input-post-employment-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Pay range<Input {...form.register(`posts.${index}.payRange`)} className={inputClass} data-testid={`input-post-pay-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Minimum percentage<Input type="number" min="0" max="100" {...form.register(`posts.${index}.minimumPercentage`, { setValueAs: (v: string) => v === '' ? null : Number(v) })} className={inputClass} data-testid={`input-post-percentage-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Minimum age<Input type="number" min="0" {...form.register(`posts.${index}.minimumAge`, { setValueAs: (v: string) => v === '' ? null : Number(v) })} className={inputClass} data-testid={`input-post-min-age-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Maximum age<Input type="number" min="0" {...form.register(`posts.${index}.maximumAge`, { setValueAs: (v: string) => v === '' ? null : Number(v) })} className={inputClass} data-testid={`input-post-max-age-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Age cutoff date<Input type="date" {...form.register(`posts.${index}.ageCutoffDate`)} className={inputClass} data-testid={`input-post-age-cutoff-${index}`} /></label>
              <label className="block space-y-1.5 text-sm font-semibold text-primary">Linked exam ID<Input {...form.register(`posts.${index}.examId`)} className={inputClass} data-testid={`input-post-exam-id-${index}`} /><span className="block text-xs font-normal text-muted-foreground">Enter an existing exam ID only when the notice links to one.</span></label>
              {listField(`posts.${index}.locations`, 'Locations', 'Comma-separated locations from the notice.')}{listField(`posts.${index}.categories`, 'Categories', 'Use catalogue category codes separated by commas.')}{listField(`posts.${index}.requiredQualificationLevels`, 'Qualification levels', 'Use qualification codes separated by commas.')}{listField(`posts.${index}.requiredSubjects`, 'Required subjects', 'Comma-separated subjects.')}{listField(`posts.${index}.selectionStages`, 'Selection stages', 'Comma-separated stages, in source order.')}
            </div>
            <label className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-primary"><input type="checkbox" {...form.register(`posts.${index}.allowsPursuing`)} className="h-4 w-4 accent-[hsl(var(--ledger))]" data-testid={`checkbox-post-pursuing-${index}`} />Candidates currently pursuing the qualification are allowed</label>
            <label className="block space-y-1.5 text-sm font-semibold text-primary">Qualification summary<textarea {...form.register(`posts.${index}.qualificationSummary`)} className={areaClass} data-testid={`input-post-qualification-${index}`} /></label>
            <label className="block space-y-1.5 text-sm font-semibold text-primary">Post description<textarea {...form.register(`posts.${index}.description`)} className={areaClass} data-testid={`input-post-description-${index}`} /></label>
          </fieldset>)}
        </section>
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={closeForm} className="min-h-11 w-full sm:w-auto" data-testid="button-cancel-notice">Cancel</Button><Button type="submit" disabled={createNotice.isPending || updateNotice.isPending} className="min-h-11 w-full sm:w-auto" data-testid="button-save-notice">{createNotice.isPending || updateNotice.isPending ? 'Saving notice…' : editing ? 'Save and return to review' : 'Save as draft'}</Button></div>
      </form>
    </section>}
    {!isCreating && !editing && <section aria-labelledby="notice-directory-title" className="space-y-4">
      <div className="flex min-w-0 flex-col gap-3 border-b border-border pb-4 xl:flex-row xl:items-end xl:justify-between"><div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Source-backed listings</p><h2 id="notice-directory-title" className="mt-1 text-xl font-black text-primary">Catalogue directory</h2></div><div className="flex w-full min-w-0 flex-col gap-2 xl:w-auto xl:flex-row">
        <label className="relative min-w-0 flex-1 xl:w-64"><span className="sr-only">Search official notices</span><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} placeholder="Search title, authority…" className={`${inputClass} min-w-0 pl-9`} data-testid="input-jobhunt-search" /></label>
        <label className="sr-only" htmlFor="notice-state-filter">Filter by review state</label><select id="notice-state-filter" value={filter} onChange={(e) => { setFilter(e.target.value as typeof filter); setPage(1); }} className={`${inputClass} w-full min-w-0 px-3 xl:w-auto`} data-testid="select-jobhunt-status"><option value="all">All review states</option><option value="indexed">Auto-indexed</option><option value="pending">Pending review</option><option value="verified">Published</option><option value="rejected">Rejected</option></select>
      </div></div>
       {directory.isLoading ? <div className="space-y-3" aria-busy="true" data-testid="status-jobhunt-loading">{[0, 1, 2].map((key) => <SkeletonBlock key={key} className="h-28" />)}</div>
        : directory.isError || !data ? <ErrorPanel title="Catalogue could not be loaded" message={errMsg(directory.error)} onRetry={() => directory.refetch()} />
          : data.notices.length === 0 ? <EmptyPanel title={search || filter !== 'all' ? 'No notices match these filters' : 'No official notices yet'} icon={<FileCheck2 className="h-6 w-6" />}><p>{search || filter !== 'all' ? 'Change the search or review-state filter to see other notices.' : 'Add a notice only when you have its official source and verified post details.'}</p>{(search || filter !== 'all') && <Button variant="outline" className="mt-3" onClick={() => { setSearchDraft(''); setSearch(''); setFilter('all'); setPage(1); }} data-testid="button-clear-jobhunt-filters">Clear filters</Button>}</EmptyPanel>
              : <div className="space-y-3" data-testid="list-jobhunt-notices">{visibleNotices.length > 0 && <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-secondary/30 p-3">
                <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <label className="flex min-h-10 min-w-0 items-center gap-3 text-sm font-semibold text-primary"><input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--ledger))]" checked={visibleNotices.length > 0 && visibleNotices.every((notice) => isNoticeSelected(notice.id))} onChange={(event) => setCurrentPageSelection(visibleNotices.map((notice) => notice.id), event.target.checked)} disabled={isBulkApproving || directory.isFetching} data-testid="checkbox-select-all-notices" /><span>Select all notices on this page</span></label>
                  <div className="flex flex-wrap items-center gap-2">
                    {!allMatchingSelected && visibleNotices.length > 0 && data.matchCount > visibleNotices.length && visibleNotices.every((notice) => isNoticeSelected(notice.id)) && <Button type="button" variant="outline" onClick={selectAllMatchingNotices} disabled={isBulkApproving || directory.isFetching} className="min-h-10 w-full sm:w-auto" data-testid="button-select-all-jobhunt-pages">Select all {data.matchCount.toLocaleString('en-IN')} notices across all pages</Button>}
                    {allMatchingSelected && <Button type="button" variant="outline" onClick={clearSelection} disabled={isBulkApproving} className="min-h-10 w-full sm:w-auto" data-testid="button-clear-jobhunt-selection">Clear all-page selection</Button>}
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs leading-relaxed text-muted-foreground">{isBulkApproving ? 'Publishing selected notices…' : allMatchingSelected ? `${selectedAcrossPagesCount.toLocaleString('en-IN')} matching notices selected across pages. Only pending and auto-indexed notices will be published.` : hasAnySelection ? `${selectedNoticeIds.length} selected on this page · ${selectedPublishableCount} eligible to publish, including ${selectedAutoIndexedCount} auto-indexed.` : `${visiblePublishableCount} pending or auto-indexed notices can be selected. Auto-indexed notices require source-review confirmation.`}</p>{hasAnySelection && <Button type="button" onClick={() => void bulkApproveSelected()} disabled={isBulkApproving || (allMatchingSelected ? selectedAcrossPagesCount === 0 : selectedPublishableCount === 0)} className="min-h-10 w-full sm:w-auto" data-testid="button-publish-selected-notices">{isBulkApproving && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}{allMatchingSelected ? 'Publish eligible notices' : `Publish ${selectedPublishableCount} selected`}</Button>}</div>
              </div>}
             <div className="space-y-3">{data.notices.map((notice) => <article key={notice.id} className="jobhunt-panel min-w-0 p-4 sm:p-5" data-testid={`row-jobhunt-notice-${notice.id}`}>
               <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><label className="inline-flex min-h-8 items-center gap-2 rounded-md px-1" aria-label={`Select ${notice.title}`}><input type="checkbox" className="h-4 w-4 accent-[hsl(var(--ledger))]" checked={isNoticeSelected(notice.id)} onChange={(event) => toggleNoticeSelection(notice.id, event.target.checked)} disabled={isBulkApproving} data-testid={`checkbox-select-notice-${notice.id}`} /><span className="sr-only">Select notice</span></label><StateTag state={notice.verificationState} />{notice.officialNumber && <span className="break-all font-mono text-xs text-muted-foreground">{notice.officialNumber}</span>}</div><h3 className="mt-2 break-words text-lg font-bold text-primary">{notice.title}</h3><p className="mt-1 break-words text-sm text-muted-foreground">{notice.authority}{notice.department ? ` · ${notice.department}` : ''} · {notice.governmentLevel}{notice.state ? ` · ${notice.state}` : ''}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>{notice.posts.length} {notice.posts.length === 1 ? 'post' : 'posts'}</span><span>Updated {new Date(notice.updatedAt).toLocaleDateString('en-IN')}</span>{notice.closeDate && <span>Deadline {new Date(notice.closeDate).toLocaleDateString('en-IN')}</span>}{notice.sourceId && <span>Official portal · checked {notice.lastSeenAt ? new Date(notice.lastSeenAt).toLocaleDateString('en-IN') : 'date unavailable'}</span>}</div>{notice.verificationState === 'indexed' && <p className="mt-3 rounded-lg bg-accent/10 px-3 py-2 text-xs leading-5 text-primary">Automatically discovered and not independently verified. You can edit it before publishing, or select it for bulk publishing after confirming the official source and extracted details.</p>}<NoticeReadingPanel notice={notice} /></div>
                    <div className="flex w-full shrink-0 flex-col gap-2 lg:w-auto lg:flex-row lg:flex-wrap"><Button type="button" variant="outline" onClick={() => startEdit(notice)} className="min-h-10 w-full lg:w-auto" data-testid={`button-edit-notice-${notice.id}`}>{notice.verificationState === 'indexed' ? 'Review and curate' : notice.verificationState === 'verified' ? 'Edit published notice' : 'Edit notice'}</Button><a href={notice.officialNoticeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`link-source-notice-${notice.id}`}><ExternalLink className="h-4 w-4" />Official source</a></div>
              </div>
               {notice.verificationState === 'pending' && <div className="mt-4 border-t border-border pt-3">{rejecting === notice.id ? <div className="space-y-2"><label className="block text-sm font-semibold text-primary" htmlFor={`reject-note-${notice.id}`}>Reason for rejection</label><textarea id={`reject-note-${notice.id}`} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={500} className={areaClass} placeholder="State what is inaccurate or missing from the source-backed notice." data-testid={`input-rejection-reason-${notice.id}`} /><div className="flex flex-wrap gap-2"><Button type="button" variant="destructive" disabled={verifyNotice.isPending || reviewNote.trim().length < 10} onClick={() => verify(notice, 'rejected')} className="min-h-10" data-testid={`button-confirm-reject-${notice.id}`}>Confirm rejection</Button><Button type="button" variant="outline" onClick={() => { setRejecting(null); setReviewNote(''); }} className="min-h-10" data-testid={`button-cancel-reject-${notice.id}`}>Cancel</Button></div></div> : <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-muted-foreground">Review the linked official source and all post details before publishing.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={verifyNotice.isPending} onClick={() => { setRejecting(notice.id); setReviewNote(''); }} className="min-h-10" data-testid={`button-reject-notice-${notice.id}`}>Reject</Button><Button type="button" disabled={verifyNotice.isPending} onClick={() => verify(notice, 'verified')} className="min-h-10" data-testid={`button-publish-notice-${notice.id}`}><ShieldCheck className="mr-2 h-4 w-4" />Publish after review</Button></div></div>}</div>}
              {notice.verificationState === 'rejected' && notice.verificationNote && <p className="mt-3 rounded-lg bg-destructive/5 px-3 py-2 text-sm text-destructive"><strong>Rejection reason:</strong> {notice.verificationNote}</p>}
             </article>)}</div></div>}
       {data && data.matchCount > 0 && <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-muted-foreground" data-testid="text-jobhunt-pagination">Showing page {data.page} of {totalPages} · {data.matchCount} {data.matchCount === 1 ? 'notice' : 'notices'}</p><div className="grid grid-cols-2 gap-2 sm:flex"><Button type="button" variant="outline" disabled={page <= 1 || directory.isFetching} onClick={() => setPage((current) => Math.max(1, current - 1))} className="min-h-11" data-testid="button-jobhunt-previous">Previous</Button><Button type="button" variant="outline" disabled={page >= totalPages || directory.isFetching} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="min-h-11" data-testid="button-jobhunt-next">Next</Button></div></div>}
    </section>}
    {editing && <div className="text-sm"><Button type="button" variant="ghost" onClick={closeForm} className="min-h-10 px-0 text-muted-foreground" data-testid="button-back-to-jobhunt-list"><ArrowLeft className="mr-2 h-4 w-4" />Back to catalogue</Button></div>}
  </main>;
}
