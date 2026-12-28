import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { useDeleteLog, useListEnrollments, useListLogs, useListLogsPage, useMarkLogbookNotesRead, getListEnrollmentsQueryKey, getListLogsPageQueryKey, getListLogsQueryKey, getListNotificationsQueryKey } from '@workspace/api-client-react';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Pager } from '@/components/superadmin/parts';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { CardSkeletons, Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { errMsg, useAuth, useInvalidateAll, useTitle } from '@/lib/app';
import { LearningJournalHero } from '@/components/logbook/hero';
import { LogbookEntryForm, type EntryFormHandle } from '@/components/logbook/entry-form';
import { JournalEmptyState, JournalSkeleton, JournalTimeline } from '@/components/logbook/timeline';
import { LearningActivityChart } from '@/components/logbook/activity-chart';
import { journalSummary, localToday, sortNewestFirst } from '@/components/logbook/journal';
import { pageCount, pageHolding } from '@/lib/paging';
import { entryFromSearch } from '@/lib/logbook-notes';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function Logbook() {
  useTitle('Logbook');
  const { user, isLoading } = useAuth();
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  // The full list feeds the totals and the chart; the timeline (with guide notes) is read a page at a time.
  const logs = useListLogs({ query: { enabled: !!user, queryKey: getListLogsQueryKey() } });
  const [page, setPage] = useState(1);
  const timeline = useListLogsPage({ page }, { query: { enabled: !!user, queryKey: getListLogsPageQueryKey({ page }), placeholderData: keepPreviousData } });
  const pages = pageCount(timeline.data);
  const del = useDeleteLog();
  const inval = useInvalidateAll();
  const { toast } = useToast();
  const formRef = useRef<EntryFormHandle>(null);
  const timelineHeading = useRef<HTMLHeadingElement>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const search = useSearch();
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => { setFocusId(entryFromSearch(search)); }, [search]);

  const titles = useMemo(() => Object.fromEntries((enr.data ?? []).map((e) => [e.id, e.course.title])), [enr.data]);
  const sorted = useMemo(() => sortNewestFirst(logs.data ?? []), [logs.data]);
  const totals = useMemo(() => (logs.data ? journalSummary(logs.data) : null), [logs.data]);
  const today = localToday();

  // Guide notes show inline under their entries. Once the timeline shows them, clear exactly those notes' bell
  // notifications on the server (including ones beyond the 50 the bell loads); a note that arrives later stays unread.
  const queryClient = useQueryClient();
  const { mutateAsync: markNotesRead } = useMarkLogbookNotesRead();
  const notesSent = useRef(new Set<string>());
  const pageLogs = timeline.data?.logs;
  const shownNoteIds = useMemo(() => (enr.data?.length && pageLogs && !timeline.error ? pageLogs.flatMap((l) => l.notes.map((n) => n.id)) : []), [enr.data, pageLogs, timeline.error]);
  useEffect(() => {
    const fresh = shownNoteIds.filter((id) => !notesSent.current.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => notesSent.current.add(id));
    void (async () => {
      let updated = 0;
      for (let i = 0; i < fresh.length; i += 1000) updated += (await markNotesRead({ data: { noteIds: fresh.slice(i, i + 1000) } })).updatedCount; // the API takes 1000 ids a call
      if (updated) void queryClient.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
    })().catch(() => fresh.forEach((id) => notesSent.current.delete(id))); // retried when the logbook next refreshes
  }, [shownNoteIds, markNotesRead, queryClient]);

  useEffect(() => { if (!freshId) return; const t = setTimeout(() => setFreshId(null), 2600); return () => clearTimeout(t); }, [freshId]);
  // Opened from a guide-note notification: open the page holding that entry (server order: newest date, then id), then bring it into view.
  useEffect(() => {
    if (!focusId || !logs.data) return;
    const target = pageHolding(logs.data, focusId, timeline.data?.pageSize ?? 20);
    if (target) setPage(target);
  }, [focusId, logs.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // A deleted last entry can leave the page empty: step back to the last page that exists.
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const focusReady = !!focusId && !!pageLogs?.some((l) => l.id === focusId);
  useEffect(() => {
    if (!focusReady || !focusId) return;
    const el = document.getElementById(`entry-${focusId}`);
    el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    const t = setTimeout(() => setFocusId(null), 4000);
    return () => clearTimeout(t);
  }, [focusReady, focusId]);

  /** Runs only after the user confirms. The card collapses only once the server has deleted it. */
  const remove = async (id: string) => {
    try {
      await del.mutateAsync({ id });
    } catch (e) {
      toast({ title: 'Could not delete', description: errMsg(e), variant: 'destructive' });
      throw e;
    }
    setLeavingId(id);
    if (!reducedMotion()) await new Promise((r) => setTimeout(r, 260));
    await inval();
    setLeavingId(null);
    toast({ title: 'Entry deleted' });
    requestAnimationFrame(() => timelineHeading.current?.focus());
  };

  const heroLoading = isLoading || (!!user && logs.isLoading);

  return (
    <div className="min-w-0 space-y-6">
      <LearningJournalHero totals={user && !logs.error ? totals : null} loading={heroLoading} />
      {isLoading ? <CardSkeletons n={2} /> : !user ? <SignInWall what="keep a logbook" /> : enr.isLoading ? <CardSkeletons n={2} /> : enr.error ? <ErrorPanel error={enr.error} onRetry={() => enr.refetch()} /> : !enr.data?.length ? (
        <Empty title="Logs need a pathway" body="Enroll in an internship first; each entry counts toward that pathway's hours." action={<Button asChild data-testid="button-empty-explore"><Link href="/explore">Explore internships</Link></Button>} />
      ) : (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(18rem,38%)_minmax(0,1fr)] lg:gap-7">
          <LogbookEntryForm ref={formRef} enrollments={enr.data} onCreated={setFreshId} />
          <div className="min-w-0 space-y-6">
            {logs.isLoading || timeline.isLoading ? (
              <JournalSkeleton />
            ) : logs.error || timeline.error ? (
              <ErrorPanel error={logs.error ?? timeline.error} onRetry={() => { void logs.refetch(); void timeline.refetch(); }} />
            ) : (
              <>
                {sorted.length > 0 && <LearningActivityChart logs={sorted} today={today} />}
                {sorted.length === 0 ? (
                  <section aria-labelledby="lj-timeline-title">
                    <h2 id="lj-timeline-title" className="mb-3 text-[22px] font-bold text-primary">Your timeline</h2>
                    <JournalEmptyState onStart={() => formRef.current?.focusActivity()} />
                  </section>
                ) : (
                  <>
                    <JournalTimeline ref={timelineHeading} logs={pageLogs ?? []} titles={titles} freshId={freshId} leavingId={leavingId} focusId={focusId} onDelete={remove} />
                    <Pager page={page} pages={pages} onPage={(next) => { setPage(next); requestAnimationFrame(() => timelineHeading.current?.focus()); }} busy={timeline.isFetching} testid="logbook" />
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
