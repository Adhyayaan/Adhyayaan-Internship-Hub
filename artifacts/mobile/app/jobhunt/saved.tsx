import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { BookOpenCheck, ListChecks } from 'lucide-react-native';
import { getGetJobhuntSavedSyllabusQueryKey, getListJobhuntSavedJobsQueryKey, useGetJobhuntSavedSyllabus, useListJobhuntSavedJobs } from '@workspace/api-client-react';
import { EmptyNotice, JobCard, LoadingRows, PageFrame, SectionTitle } from '../../src/components/jobhunt/UI';
import { useToggleSave } from '../../src/components/jobhunt/hooks';
import { FilterSelect } from '../../src/components/explore/Filters';
import { colors, fonts, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { ErrorPanel } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';

// Port of JobHuntSaved (pages/jobhunt.tsx).

const SORTS = [{ k: 'deadline', l: 'Last date' }, { k: 'recent', l: 'Recently saved' }, { k: 'match', l: 'Best match' }] as const;

export default function JobHuntSaved() {
  const query = useListJobhuntSavedJobs({ query: { queryKey: getListJobhuntSavedJobsQueryKey() } });
  const syllabus = useGetJobhuntSavedSyllabus({ query: { queryKey: getGetJobhuntSavedSyllabusQueryKey(), refetchInterval: (q) => (q.state.data?.preparingCount ?? 0) > 0 ? 6000 : false } });
  const { toggle, pending } = useToggleSave();
  const [sort, setSort] = useState('deadline');
  const syllabusByJob = new Map(syllabus.data?.items.map((item) => [item.jobId, item.syllabus]) ?? []);
  const saved = useMemo(() => {
    const list = [...(query.data?.savedJobs ?? [])];
    if (sort === 'deadline') list.sort((a, b) => (a.job.closeDate ?? '9999').localeCompare(b.job.closeDate ?? '9999'));
    if (sort === 'match') list.sort((a, b) => b.job.match.score - a.job.match.score);
    return list;
  }, [query.data, sort]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <PageFrame onRefresh={() => { void query.refetch(); void syllabus.refetch(); }} refreshing={query.isRefetching}>
      <SectionTitle kicker="JobHunt · Saved" title="Saved notices" sub="Your short list. Each saved notice gets its own syllabus, and together they make your study map."
        aside={saved.length ? <Button icon={BookOpenCheck} onPress={() => router.push('/jobhunt/syllabus' as Href)}>Study map</Button> : undefined} />
      {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : saved.length ? <>
        <View style={s.bar}>
          <T variant="small" style={s.flex}>{saved.length} saved · {saved.filter(({ job }) => job.closeDate && job.closeDate >= today).length} still open for applications</T>
          <FilterSelect value={sort} onChange={setSort} options={SORTS} label="Sort by" prefix="Sort" />
        </View>
        {saved.map(({ job }) => {
          const status = syllabusByJob.get(job.id)?.status;
          return <JobCard key={job.id} job={job} onSave={() => toggle(job)} saving={pending === job.id} footer={
            <Pressable accessibilityRole="link" onPress={() => router.push(`/jobhunt/syllabus?notice=${job.id}` as Href)} hitSlop={6} style={s.link}>
              <ListChecks size={14} color={colors.primary} /><T style={s.linkText}>{status === 'preparing' ? 'Preparing syllabus…' : 'Syllabus'}</T>
            </Pressable>} />;
        })}
      </> : <EmptyNotice title="Nothing saved yet" body="Save the notices you plan to apply for. We will prepare each one's syllabus and combine them into one study map." href="/jobhunt/jobs" action="Discover notices" />}
    </PageFrame>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: space.sm },
  linkText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
});
