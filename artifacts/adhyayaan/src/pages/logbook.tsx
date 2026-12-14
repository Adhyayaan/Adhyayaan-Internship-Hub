import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { useDeleteLog, useListEnrollments, useListLogs, getListEnrollmentsQueryKey, getListLogsQueryKey } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { CardSkeletons, Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { errMsg, useAuth, useInvalidateAll, useTitle } from '@/lib/app';
import { LearningJournalHero } from '@/components/logbook/hero';
import { LogbookEntryForm, type EntryFormHandle } from '@/components/logbook/entry-form';
import { JournalEmptyState, JournalSkeleton, JournalTimeline } from '@/components/logbook/timeline';
import { LearningActivityChart } from '@/components/logbook/activity-chart';
import { journalSummary, localToday, sortNewestFirst } from '@/components/logbook/journal';
import { entryFromSearch } from '@/lib/logbook-notes';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function Logbook() {
  useTitle('Logbook');
  const { user, isLoading } = useAuth();
  const enr = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const logs = useListLogs({ query: { enabled: !!user, queryKey: getListLogsQueryKey() } });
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

  useEffect(() => { if (!freshId) return; const t = setTimeout(() => setFreshId(null), 2600); return () => clearTimeout(t); }, [freshId]);
  // Opened from a guide-note notification: bring that entry into view once the journal has loaded.
  const focusReady = !!focusId && sorted.some((l) => l.id === focusId);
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
            {logs.isLoading ? (
              <JournalSkeleton />
            ) : logs.error ? (
              <ErrorPanel error={logs.error} onRetry={() => logs.refetch()} />
            ) : (
              <>
                {sorted.length > 0 && <LearningActivityChart logs={sorted} today={today} />}
                {sorted.length === 0 ? (
                  <section aria-labelledby="lj-timeline-title">
                    <h2 id="lj-timeline-title" className="mb-3 text-[22px] font-bold text-primary">Your timeline</h2>
                    <JournalEmptyState onStart={() => formRef.current?.focusActivity()} />
                  </section>
                ) : (
                  <JournalTimeline ref={timelineHeading} logs={sorted} titles={titles} freshId={freshId} leavingId={leavingId} focusId={focusId} onDelete={remove} />
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
