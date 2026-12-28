import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import {
  getListEnrollmentsQueryKey, getListLogsPageQueryKey, getListLogsQueryKey, getListNotificationsQueryKey, useDeleteLog, useListEnrollments, useListLogs,
  useListLogsPage, useMarkLogbookNotesRead,
} from '@workspace/api-client-react';
import { Screen } from '../src/ui/Screen';
import { Button } from '../src/ui/Button';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../src/ui/bits';
import { useAuth } from '../src/lib/auth';
import { errMsg, journalSummary, localToday, sortNewestFirst } from '../src/shared';
import { LearningJournalHero } from '../src/components/logbook/Hero';
import { LogbookEntryForm } from '../src/components/logbook/EntryForm';
import { JournalEmptyState, JournalTimeline, LearningActivityChart } from '../src/components/logbook/Timeline';
import { Pager } from '../src/components/superadmin/Parts';
import { pageCount } from '../../adhyayaan/src/lib/paging';

// Port of pages/logbook.tsx.
export default function Logbook() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  // All entries feed the totals and the chart; the timeline shows one server page at a time.
  const logs = useListLogs({ query: { enabled: !!user, queryKey: getListLogsQueryKey() } });
  const [page, setPage] = useState(1);
  const timeline = useListLogsPage({ page }, { query: { enabled: !!user, queryKey: getListLogsPageQueryKey({ page }), placeholderData: keepPreviousData } });
  const pageLogs = timeline.data?.logs;
  const pages = pageCount(timeline.data);
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const del = useDeleteLog();

  const titles = useMemo(() => Object.fromEntries((enr.data ?? []).map((e) => [e.id, e.course.title])), [enr.data]);
  const sorted = useMemo(() => sortNewestFirst(logs.data ?? []), [logs.data]);
  const totals = useMemo(() => (logs.data ? journalSummary(logs.data) : null), [logs.data]);
  const today = localToday();

  // Guide notes show inline under their entries. Once shown, clear exactly those notes' bell notifications on the server.
  const { mutateAsync: markNotesRead } = useMarkLogbookNotesRead();
  const notesSent = useRef(new Set<string>());
  const shownNoteIds = useMemo(() => (enr.data?.length && pageLogs && !timeline.error ? pageLogs.flatMap((l) => l.notes.map((n) => n.id)) : []), [enr.data, pageLogs, timeline.error]);
  useEffect(() => {
    const fresh = shownNoteIds.filter((id) => !notesSent.current.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => notesSent.current.add(id));
    void (async () => {
      let updated = 0;
      for (let i = 0; i < fresh.length; i += 1000) updated += (await markNotesRead({ data: { noteIds: fresh.slice(i, i + 1000) } })).updatedCount; // the API takes 1000 ids a call
      if (updated) void qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
    })().catch(() => fresh.forEach((id) => notesSent.current.delete(id))); // retried when the logbook next refreshes
  }, [shownNoteIds, markNotesRead, qc]);

  const remove = async (id: string) => {
    try {
      await del.mutateAsync({ id });
    } catch (e) {
      Alert.alert('Could not delete', errMsg(e));
      throw e;
    }
    await qc.invalidateQueries();
  };

  return (
    <Screen onRefresh={() => { enr.refetch(); logs.refetch(); timeline.refetch(); }} refreshing={logs.isRefetching || timeline.isRefetching}>
      <BackLink label="Back" fallback="/" />
      <LearningJournalHero totals={user && !logs.error ? totals : null} loading={!user || logs.isLoading} />
      {!user || enr.isLoading ? <CardSkeletons n={2} /> : enr.error ? <ErrorPanel error={enr.error} onRetry={() => enr.refetch()} /> : !enr.data?.length ? (
        <Empty title="Logs need a pathway" body="Enroll in an internship first; each entry counts toward that pathway's hours." action={<Button onPress={() => router.push('/explore')}>Explore internships</Button>} />
      ) : (
        <View style={{ gap: 16 }}>
          <LogbookEntryForm enrollments={enr.data} />
          {logs.isLoading || timeline.isLoading ? <CardSkeletons n={3} /> : logs.error || timeline.error ? <ErrorPanel error={logs.error ?? timeline.error} onRetry={() => { logs.refetch(); timeline.refetch(); }} /> : (
            <>
              {sorted.length > 0 && <LearningActivityChart logs={sorted} today={today} />}
              {!pageLogs?.length ? <JournalEmptyState /> : <JournalTimeline logs={pageLogs} titles={titles} onDelete={remove} />}
              <Pager page={page} pages={pages} onPage={setPage} busy={timeline.isFetching} />
            </>
          )}
        </View>
      )}
    </Screen>
  );
}
