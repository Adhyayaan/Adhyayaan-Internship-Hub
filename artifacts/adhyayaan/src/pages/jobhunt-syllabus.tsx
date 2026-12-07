import { useMemo, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { BookOpenCheck, Loader2, Search } from 'lucide-react';
import { getGetJobhuntSavedSyllabusQueryKey, useGetJobhuntSavedSyllabus } from '@workspace/api-client-react';
import type { SavedSyllabusItem } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorPanel } from '@/components/app/bits';
import { KpiCard, Panel, Segmented } from '@/components/dashboard/parts';
import { BarList, DeadlineChip, EmptyNotice, LoadingRows, PageFrame, SectionTitle } from '@/components/jobhunt/ui';
import { NoticeSyllabusView, StudyProgress, SyllabusSourceBadge, TopicCheck } from '@/components/jobhunt/syllabus';
import { useAuth, useTitle } from '@/lib/app';
import { useStudiedTopics } from '@/lib/jobhunt-study';

type TopicFilter = 'all' | 'shared' | 'todo';

/** The syllabus of every saved notice, and one combined study map across them. */
export function JobHuntSyllabus() {
  useTitle('Study map · JobHunt');
  const { user } = useAuth();
  const studied = useStudiedTopics(user?.id);
  const search = new URLSearchParams(useSearch());
  const requested = search.get('notice');
  const query = useGetJobhuntSavedSyllabus({ query: {
    queryKey: getGetJobhuntSavedSyllabusQueryKey(),
    refetchInterval: (q) => (q.state.data?.preparingCount ?? 0) > 0 ? 5000 : false,
  } });
  const [tab, setTab] = useState(requested ? 'notice' : 'combined');
  const [selected, setSelected] = useState<string | null>(requested);
  const [topicSearch, setTopicSearch] = useState('');
  const [filter, setFilter] = useState<TopicFilter>('all');
  const data = query.data;
  const items = data?.items ?? [];
  const ready = items.filter((item) => item.syllabus.status === 'ready');
  const titleByJob = useMemo(() => new Map(items.map((item) => [item.jobId, item.title])), [items]);

  const areas = useMemo(() => {
    const needle = topicSearch.trim().toLowerCase();
    return (data?.areas ?? []).map((area) => ({
      ...area,
      allTopics: area.topics,
      topics: area.topics.filter((topic) => (!needle || topic.topic.toLowerCase().includes(needle) || area.area.toLowerCase().includes(needle))
        && (filter !== 'shared' || topic.jobIds.length > 1)
        && (filter !== 'todo' || !studied.isStudied(topic.topic))),
    })).filter((area) => area.topics.length);
  }, [data, filter, studied, topicSearch]);

  const allTopics = (data?.areas ?? []).flatMap((area) => area.topics);
  const doneCount = allTopics.filter((topic) => studied.isStudied(topic.topic)).length;
  const current = items.find((item) => item.jobId === selected) ?? items[0];

  return <PageFrame>
    <SectionTitle kicker="JobHunt · Syllabus" title="Your study map" sub="The syllabus of each notice you saved, and one combined plan across them. Topics shared by the most exams come first, so one study session serves several applications." />
    {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : !items.length
      ? <EmptyNotice title="Save notices to build your study map" body="Each notice you save gets its syllabus, read from the official notice. When a notice does not print one, an AI-prepared outline is shown and clearly labelled." href="/jobhunt/jobs" action="Discover notices" />
      : <>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard testId="kpi-syllabus-ready" label="Syllabi ready" value={`${ready.length}/${items.length}`} context={data!.preparingCount ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" aria-hidden />Preparing {data!.preparingCount}</span> : 'saved notices'} />
          <KpiCard testId="kpi-topics" label="Topics to study" value={data!.topicCount} context={`across ${data!.areas.length} areas`} />
          <KpiCard testId="kpi-shared" label="Shared by 2+ exams" value={data!.sharedTopicCount} context="study once, use often" />
          <KpiCard testId="kpi-studied" label="Studied" value={`${allTopics.length ? Math.round((doneCount / allTopics.length) * 100) : 0}%`} context={`${doneCount} of ${allTopics.length} topics`} />
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4 h-auto bg-secondary/70 p-1">
            <TabsTrigger value="combined" className="min-h-9" data-testid="tab-combined-syllabus">Combined syllabus</TabsTrigger>
            <TabsTrigger value="notice" className="min-h-9" data-testid="tab-notice-syllabus">By notice</TabsTrigger>
          </TabsList>

          <TabsContent value="combined" className="mt-0">
            {!ready.length ? <Panel><p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Reading your saved notices for their syllabi. This page updates on its own.</p></Panel> : <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <Panel title="Areas across your exams" sub={`How many of your ${ready.length} syllabi include each area`} testId="panel-area-coverage">
                  <BarList label="Saved notices that include each area" total={ready.length} rows={(data?.areas ?? []).slice(0, 10).map((area) => ({ key: area.area, label: area.area, value: area.jobIds.length, detail: `${area.jobIds.length} of ${ready.length} notices` }))} />
                </Panel>
                <Panel title="Notices in this map">
                  <ul className="space-y-1.5 text-sm">{ready.map((item) => <li key={item.jobId}><button type="button" className="w-full truncate rounded-md px-2 py-1.5 text-left hover:bg-secondary" onClick={() => { setSelected(item.jobId); setTab('notice'); }}>{item.title}</button></li>)}</ul>
                </Panel>
              </div>
              <div className="min-w-0 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label className="relative min-w-0 flex-1"><span className="sr-only">Search topics</span><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden /><Input className="pl-9" value={topicSearch} onChange={(e) => setTopicSearch(e.target.value)} placeholder="Search topics or areas" data-testid="input-topic-search" /></label>
                  <Segmented<TopicFilter> value={filter} onChange={setFilter} label="Show topics" testId="filter-topics" options={[{ value: 'all', label: 'All' }, { value: 'shared', label: 'Shared' }, { value: 'todo', label: 'Not studied' }]} />
                </div>
                {areas.length ? areas.map((area) => {
                  const done = area.allTopics.filter((topic) => studied.isStudied(topic.topic)).length;
                  return <section key={area.area} className="jobhunt-panel p-4" data-testid="panel-combined-area">
                    <header className="mb-2 flex flex-wrap items-start justify-between gap-3">
                      <div><h2 className="font-display text-lg font-bold text-primary">{area.area}</h2><p className="text-xs text-muted-foreground">In {area.jobIds.length} of {ready.length} saved notices</p></div>
                      <div className="w-full sm:w-48"><StudyProgress done={done} total={area.allTopics.length} label={area.area} /></div>
                    </header>
                    <ul className="grid gap-x-4 sm:grid-cols-2">{area.topics.map((topic) => <TopicCheck key={topic.topic} topic={topic.topic} studied={studied}
                      trailing={topic.jobIds.length > 1 ? <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary" title={topic.jobIds.map((id) => titleByJob.get(id)).join('\n')}>{topic.jobIds.length} exams</span> : undefined} />)}</ul>
                  </section>;
                }) : <Panel><p className="py-6 text-center text-sm text-muted-foreground">No topics match this search.</p></Panel>}
                <p className="text-xs leading-5 text-muted-foreground">Syllabi marked “AI-prepared outline” are not printed in their notices. Confirm them with the recruiting authority before relying on them.</p>
              </div>
            </div>}
          </TabsContent>

          <TabsContent value="notice" className="mt-0">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <nav aria-label="Saved notices" className="min-w-0">
                <ul className="space-y-2">{items.map((item) => <NoticeButton key={item.jobId} item={item} active={item.jobId === current?.jobId} onSelect={() => setSelected(item.jobId)} studied={studied} />)}</ul>
              </nav>
              {current && <section className="jobhunt-panel min-w-0 p-5 sm:p-6" aria-labelledby="syllabus-notice-title">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">{current.authority}</p>
                <h2 id="syllabus-notice-title" className="mt-1 font-display text-xl font-bold text-primary"><Link href={`/jobhunt/jobs/${current.jobId}`} className="hover:underline">{current.title}</Link></h2>
                <div className="mt-2 mb-5"><DeadlineChip date={current.closeDate} /></div>
                <NoticeSyllabusView syllabus={current.syllabus} officialNoticeUrl={current.officialNoticeUrl} studied={studied} />
              </section>}
            </div>
          </TabsContent>
        </Tabs>
      </>}
  </PageFrame>;
}

function NoticeButton({ item, active, onSelect, studied }: { item: SavedSyllabusItem; active: boolean; onSelect: () => void; studied: ReturnType<typeof useStudiedTopics> }) {
  const topics = item.syllabus.sections.flatMap((section) => section.topics);
  const done = topics.filter((topic) => studied.isStudied(topic)).length;
  return <li>
    <button type="button" onClick={onSelect} aria-current={active ? 'true' : undefined} data-testid={`button-syllabus-notice-${item.jobId}`}
      className={`w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/60'}`}>
      <p className="line-clamp-2 text-sm font-semibold text-primary">{item.title}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.authority}</p>
      <div className="mt-2">{item.syllabus.status === 'ready'
        ? <><SyllabusSourceBadge source={item.syllabus.source} /><div className="mt-2"><StudyProgress done={done} total={topics.length} label={item.title} /></div></>
        : <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">{item.syllabus.status === 'preparing' ? <><Loader2 className="h-3 w-3 animate-spin" aria-hidden />Preparing syllabus</> : <><BookOpenCheck className="h-3 w-3" aria-hidden />See the official notice</>}</span>}
      </div>
    </button>
  </li>;
}
