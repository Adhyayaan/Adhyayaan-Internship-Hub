import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Activity, ExternalLink, Globe2, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'wouter';
import {
  getListJobhuntJobsQueryKey,
  getListSuperadminJobhuntSourcesQueryKey,
  useCreateSuperadminJobhuntSource,
  useListSuperadminJobhuntSources,
  useRefreshSuperadminJobhuntSource,
  useUpdateSuperadminJobhuntSource,
  type JobhuntSourceInput,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SkeletonBlock, EmptyPanel, ErrorPanel } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';

const places = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir','Ladakh','Lakshadweep','Puducherry',
];
const controlClass = 'h-11 rounded-lg border-border bg-card';
const prettyDate = (value?: string | null) => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'No successful fetch yet';
const isAllowedPortal = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'gov.in' || url.hostname.endsWith('.gov.in') || url.hostname === 'nic.in' || url.hostname.endsWith('.nic.in'));
  } catch { return false; }
};

export default function SuperadminJobHuntSourcesPage() {
  useTitle('JobHunt sources');
  const { user, isLoading: authLoading } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const client = useQueryClient();
  const query = useListSuperadminJobhuntSources({ query: { enabled: allowed, queryKey: getListSuperadminJobhuntSourcesQueryKey() } });
  const createSource = useCreateSuperadminJobhuntSource();
  const updateSource = useUpdateSuperadminJobhuntSource();
  const refreshSource = useRefreshSuperadminJobhuntSource();
  const [formOpen, setFormOpen] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState({
    name: '', authority: '', governmentLevel: 'Central' as JobhuntSourceInput['governmentLevel'],
    state: '', sourceUrl: '', sourceType: 'html' as JobhuntSourceInput['sourceType'], pollIntervalMinutes: '360',
  });
  const invalidate = async () => Promise.all([
    client.invalidateQueries({ queryKey: getListSuperadminJobhuntSourcesQueryKey() }),
    client.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() }),
  ]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setMessage('');
    if (!isAllowedPortal(draft.sourceUrl.trim())) {
      setError('Use an HTTPS portal URL on a .gov.in or .nic.in domain.');
      return;
    }
    const interval = Number(draft.pollIntervalMinutes);
    if (!Number.isInteger(interval) || interval < 60 || interval > 1440) {
      setError('Polling interval must be between 60 and 1,440 minutes.');
      return;
    }
    if (draft.governmentLevel !== 'Central' && !draft.state) {
      setError('Choose the state or Union Territory covered by this portal.');
      return;
    }
    try {
      await createSource.mutateAsync({ data: {
        name: draft.name.trim(), authority: draft.authority.trim(), governmentLevel: draft.governmentLevel,
        state: draft.governmentLevel === 'Central' ? null : draft.state,
        sourceUrl: draft.sourceUrl.trim(), sourceType: draft.sourceType, pollIntervalMinutes: interval,
      } });
      await invalidate();
      setMessage('Official portal added to the approved source list.');
      setFormOpen(false);
      setDraft({ name: '', authority: '', governmentLevel: 'Central', state: '', sourceUrl: '', sourceType: 'html', pollIntervalMinutes: '360' });
    } catch (cause) { setError(`Portal could not be added. ${errMsg(cause)}`); }
  };
  const toggle = async (id: string, enabled: boolean) => {
    setBusyId(id); setError(''); setMessage('');
    try {
      await updateSource.mutateAsync({ id, data: { enabled } });
      await invalidate();
      setMessage(enabled ? 'Indexer enabled for this portal.' : 'Indexer paused for this portal.');
    } catch (cause) { setError(`Source status could not be changed. ${errMsg(cause)}`); }
    finally { setBusyId(''); }
  };
  const refresh = async (id: string) => {
    setBusyId(id); setError(''); setMessage('');
    try {
      const result = await refreshSource.mutateAsync({ id });
      await invalidate();
      setMessage(result.error ? `Refresh finished with an error: ${result.error}` : `Refresh finished. ${result.indexedCount} listing${result.indexedCount === 1 ? '' : 's'} indexed.`);
    } catch (cause) { setError(`Portal refresh failed. ${errMsg(cause)}`); }
    finally { setBusyId(''); }
  };

  if (authLoading) return <main className="mx-auto max-w-6xl space-y-4 p-2" aria-busy="true" data-testid="status-jobhunt-sources-auth-loading"><SkeletonBlock className="h-12 w-1/3"/><SkeletonBlock className="h-40"/><SkeletonBlock className="h-56"/></main>;
  if (!allowed) return <main className="mx-auto max-w-xl p-2"><EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6"/>}><p>Only Superadmins can manage approved official portals and indexer health.</p><Button asChild variant="outline" className="mt-3"><Link href="/superadmin" data-testid="link-sources-access-home">Return to your workspace</Link></Button></EmptyPanel></main>;

  const coverage = query.data?.coverage ?? [];
  return <main className="mx-auto min-w-0 max-w-6xl space-y-6 p-1 sm:p-2" data-testid="page-superadmin-jobhunt-sources">
    <header className="rise flex flex-col gap-4 border-b border-border pb-5 md:flex-row md:items-end md:justify-between">
      <div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-accent"><span className="h-px w-6 bg-accent"/>JobHunt · source desk</p><h1 className="mt-2 font-display text-3xl font-black leading-tight text-primary sm:text-4xl" data-testid="text-jobhunt-sources-title">Official portals</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">Approve the recruitment portals the indexer can check. Indexed notices still need human review before they become verified catalogue listings.</p></div>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href="/superadmin/jobhunt" data-testid="link-source-notice-catalogue">Manual review catalogue</Link></Button>
        <Button onClick={() => { setFormOpen((value) => !value); setError(''); }} className="min-h-11 w-full sm:w-auto" data-testid="button-add-jobhunt-source"><Plus className="mr-2 h-4 w-4"/>{formOpen ? 'Close form' : 'Add portal'}</Button>
      </div>
    </header>
    {query.data?.reader && <section aria-label="AI notice reader" className="jobhunt-panel mb-3 flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-reader-progress">
      <div className="min-w-0"><p className="font-semibold text-primary">AI notice reader</p><p className="mt-0.5 text-xs leading-5 text-muted-foreground">{query.data.reader.enabled ? 'Opens each auto-indexed notice and fills in dates, posts and eligibility rules. Runs every 3 minutes.' : 'Background reading is off on this server. Use “Read with AI” on a notice in the catalogue.'}</p></div>
      <dl className="grid shrink-0 grid-cols-4 gap-3 text-center">{([['Read', query.data.reader.read], ['Waiting', query.data.reader.waiting], ['Failed', query.data.reader.failed], ['Skipped', query.data.reader.skipped]] as const).map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="font-mono text-sm font-semibold tabular-nums text-foreground">{value.toLocaleString('en-IN')}</dd></div>)}</dl>
    </section>}
    <section aria-label="State coverage" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {coverage.length ? coverage.map((item) => <article key={item.state} className="jobhunt-panel flex items-center justify-between gap-3 px-4 py-3" data-testid={`coverage-source-${item.state.toLowerCase().replaceAll(' ','-')}`}><div className="min-w-0"><p className="truncate font-semibold text-primary">{item.state}</p><p className="mt-1 text-xs text-muted-foreground">{item.enabledCount} enabled / {item.sourceCount} portals · last success {prettyDate(item.latestSuccessAt)}</p></div><span className="font-mono text-lg font-bold text-accent" aria-label={`${item.indexedCount} indexed listings`}>{item.indexedCount}</span></article>) : <div className="col-span-full rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground" data-testid="status-source-coverage-empty">State coverage will appear as official sources are added.</div>}
    </section>
    {message && <p role="status" className="rounded-xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] px-4 py-3 text-sm text-[hsl(var(--ledger))]" data-testid="status-jobhunt-source-result">{message}</p>}
    {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="status-jobhunt-source-error">{error}</p>}
    {formOpen && <section className="jobhunt-panel overflow-hidden" aria-labelledby="source-form-title">
      <div className="flex items-start gap-3 border-b border-border bg-secondary/40 p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Globe2 className="h-5 w-5"/></span><div><p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Approved source</p><h2 id="source-form-title" className="mt-1 text-xl font-black text-primary">Add an official portal</h2><p className="mt-1 text-sm text-muted-foreground">Only HTTPS URLs on .gov.in or .nic.in domains are accepted.</p></div></div>
      <form onSubmit={submit} className="grid min-w-0 gap-4 p-4 sm:grid-cols-2 sm:p-6" data-testid="form-jobhunt-source">
        <label className="space-y-1.5 text-sm font-semibold text-primary">Portal name<Input required minLength={2} maxLength={160} value={draft.name} onChange={(e) => setDraft({...draft,name:e.target.value})} className={controlClass} data-testid="input-source-name"/></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary">Recruiting authority<Input required minLength={2} maxLength={160} value={draft.authority} onChange={(e) => setDraft({...draft,authority:e.target.value})} className={controlClass} data-testid="input-source-authority"/></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary">Government level<select value={draft.governmentLevel} onChange={(e) => setDraft({...draft,governmentLevel:e.target.value as JobhuntSourceInput['governmentLevel'],state:''})} className={`${controlClass} w-full px-3`} data-testid="select-source-government-level"><option value="Central">Central</option><option value="State">State</option><option value="Union Territory">Union Territory</option></select></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary">State or Union Territory{draft.governmentLevel === 'Central' && <span className="ml-2 font-normal text-muted-foreground">Not required for Central</span>}<select disabled={draft.governmentLevel === 'Central'} required={draft.governmentLevel !== 'Central'} value={draft.state} onChange={(e) => setDraft({...draft,state:e.target.value})} className={`${controlClass} w-full px-3 disabled:opacity-60`} data-testid="select-source-state"><option value="">Choose a place</option>{places.map((place) => <option key={place} value={place}>{place}</option>)}</select></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary sm:col-span-2">Portal URL<Input required type="url" value={draft.sourceUrl} onChange={(e) => setDraft({...draft,sourceUrl:e.target.value})} placeholder="https://recruitment.example.gov.in" className={controlClass} data-testid="input-source-url"/><span className="block text-xs font-normal text-muted-foreground">Domain must end in .gov.in or .nic.in; HTTPS is required.</span></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary">Source format<select value={draft.sourceType} onChange={(e) => setDraft({...draft,sourceType:e.target.value as JobhuntSourceInput['sourceType']})} className={`${controlClass} w-full px-3`} data-testid="select-source-type"><option value="html">HTML page</option><option value="rss">RSS feed</option><option value="atom">Atom feed</option></select></label>
        <label className="space-y-1.5 text-sm font-semibold text-primary">Polling interval (minutes)<Input required type="number" min={60} max={1440} step={1} value={draft.pollIntervalMinutes} onChange={(e) => setDraft({...draft,pollIntervalMinutes:e.target.value})} className={controlClass} data-testid="input-source-poll-interval"/><span className="block text-xs font-normal text-muted-foreground">Between 60 minutes and 24 hours.</span></label>
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:col-span-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" className="min-h-11" onClick={() => setFormOpen(false)} data-testid="button-cancel-source">Cancel</Button><Button type="submit" className="min-h-11" disabled={createSource.isPending} data-testid="button-save-source">{createSource.isPending ? 'Adding portal…' : 'Approve portal'}</Button></div>
      </form>
    </section>}
    <section aria-labelledby="source-list-title" className="space-y-4">
      <div className="flex items-end justify-between gap-3 border-b border-border pb-3"><div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Indexer health</p><h2 id="source-list-title" className="mt-1 text-xl font-black text-primary">Approved sources</h2></div><span className="shrink-0 text-right text-xs text-muted-foreground">{query.data?.sources.length ?? '—'} portals</span></div>
      {query.isLoading ? <div className="space-y-3" aria-busy="true" data-testid="status-sources-loading">{[0,1,2].map((i) => <SkeletonBlock key={i} className="h-36"/>)}</div>
        : query.isError || !query.data ? <ErrorPanel title="Sources could not be loaded" message={errMsg(query.error)} onRetry={() => query.refetch()}/>
          : !query.data.sources.length ? <EmptyPanel title="No official portals approved yet" icon={<Globe2 className="h-6 w-6"/>}><p>Add a government recruitment portal to start building source coverage. No sample sources are shown.</p></EmptyPanel>
            : <div className="space-y-3" data-testid="list-jobhunt-sources">{query.data.sources.map((source) => <article key={source.id} className="jobhunt-panel min-w-0 p-4 sm:p-5" data-testid={`row-jobhunt-source-${source.id}`}>
              <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${source.enabled ? 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' : 'bg-secondary text-muted-foreground'}`}><span className={`h-1.5 w-1.5 rounded-full ${source.enabled ? 'bg-[hsl(var(--ledger))]' : 'bg-muted-foreground'}`}/>{source.enabled ? 'Indexer enabled' : 'Paused'}</span><span className="rounded-full bg-accent/10 px-2.5 py-1 text-xs font-bold uppercase text-primary">{source.sourceType}</span><span className="text-xs text-muted-foreground">{source.governmentLevel}{source.state ? ` · ${source.state}` : ''}</span></div>
                  <h3 className="mt-2 break-words text-lg font-bold text-primary">{source.name}</h3><p className="mt-0.5 break-words text-sm text-muted-foreground">{source.authority}</p>
                  <a href={source.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex max-w-full items-start gap-1.5 break-all text-xs font-medium text-primary underline underline-offset-2" data-testid={`link-source-url-${source.id}`}><span className="min-w-0 break-all">{source.sourceUrl}</span><ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0"/></a>
                  <div className="mt-4 grid gap-x-5 gap-y-2 border-t border-border pt-3 text-xs sm:grid-cols-2 xl:grid-cols-4">
                    <p className="min-w-0 break-words"><span className="text-muted-foreground">Last success</span><strong className="mt-0.5 block break-words text-foreground">{prettyDate(source.lastSuccessAt)}</strong></p>
                    <p className="min-w-0 break-words"><span className="text-muted-foreground">Last fetched</span><strong className="mt-0.5 block break-words text-foreground">{prettyDate(source.lastFetchedAt)}</strong></p>
                    <p className="min-w-0 break-words"><span className="text-muted-foreground">Last attempt</span><strong className="mt-0.5 block break-words text-foreground">{prettyDate(source.lastAttemptAt)}</strong></p>
                    <p><span className="text-muted-foreground">Last HTTP status</span><strong className="mt-0.5 block text-foreground">{source.lastHttpStatus ?? 'Not reported'}</strong></p>
                    <p><span className="text-muted-foreground">Last indexed</span><strong className="mt-0.5 block text-foreground">{source.lastIndexedCount} listings</strong></p>
                    <p className="min-w-0 break-words"><span className="text-muted-foreground">Next scheduled check</span><strong className="mt-0.5 block break-words text-foreground">{prettyDate(source.nextFetchAt)}</strong></p>
                    <p><span className="text-muted-foreground">Polling interval</span><strong className="mt-0.5 block text-foreground">{source.pollIntervalMinutes} min</strong></p>
                  </div>
                  {source.lastError && <p className="mt-3 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs leading-5 text-destructive" role="status" data-testid={`text-source-error-${source.id}`}>{source.lastError}</p>}
                </div>
                <div className="grid w-full shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:w-auto lg:grid-cols-1 xl:grid-cols-2">
                  <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busyId === source.id} onClick={() => void toggle(source.id, !source.enabled)} data-testid={`button-toggle-source-${source.id}`}>{busyId === source.id ? 'Updating…' : source.enabled ? 'Pause indexer' : 'Enable indexer'}</Button>
                  <Button type="button" className="min-h-11 w-full" disabled={!source.enabled || busyId === source.id} onClick={() => void refresh(source.id)} data-testid={`button-refresh-source-${source.id}`}><RefreshCw className={`mr-2 h-4 w-4 ${busyId === source.id ? 'animate-spin' : ''}`}/>{busyId === source.id ? 'Refreshing…' : 'Refresh now'}</Button>
                </div>
              </div>
            </article>)}</div>}
    </section>
     <aside className="flex gap-3 rounded-xl border border-border bg-secondary/55 p-4 text-sm leading-6 text-muted-foreground" data-testid="notice-indexer-policy"><Activity className="mt-0.5 h-5 w-5 shrink-0 text-accent"/><p><strong className="text-primary">Discovery is not verification.</strong> Students can see indexed records with a clear warning and a link to the official notice. Review and curate a record before marking it as published.</p></aside>
  </main>;
}
