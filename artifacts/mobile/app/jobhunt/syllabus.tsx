import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { BookOpenCheck, Search } from 'lucide-react-native';
import { getGetJobhuntSavedSyllabusQueryKey, useGetJobhuntSavedSyllabus, type SavedSyllabusItem } from '@workspace/api-client-react';
import { BarList, DeadlineChip, EmptyNotice, LoadingRows, PageFrame, SectionTitle } from '../../src/components/jobhunt/UI';
import { NoticeSyllabusView, StudyProgress, SyllabusSourceBadge, TopicCheck } from '../../src/components/jobhunt/Syllabus';
import { useStudiedTopics } from '../../src/components/jobhunt/hooks';
import { KpiCard, Panel, Segmented } from '../../src/components/dashboard/parts';
import { useAuth } from '../../src/lib/auth';
import { colors, fonts, radius, space } from '../../src/theme';
import { ErrorPanel } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';

// Port of JobHuntSyllabus (pages/jobhunt-syllabus.tsx).

type TopicFilter = 'all' | 'shared' | 'todo';
type Studied = ReturnType<typeof useStudiedTopics>;

export default function JobHuntSyllabus() {
  const { user } = useAuth();
  const studied = useStudiedTopics(user?.id);
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const query = useGetJobhuntSavedSyllabus({ query: {
    queryKey: getGetJobhuntSavedSyllabusQueryKey(),
    refetchInterval: (q) => (q.state.data?.preparingCount ?? 0) > 0 ? 5000 : false,
  } });
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [tab, setTab] = useState<'combined' | 'notice'>(notice ? 'notice' : 'combined');
  const [selected, setSelected] = useState<string | null>(notice ?? null);
  const [topicSearch, setTopicSearch] = useState('');
  const [filter, setFilter] = useState<TopicFilter>('all');
  const data = query.data;
  const items = data?.items ?? [];
  const ready = items.filter((item) => item.syllabus.status === 'ready');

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
  const pick = (jobId: string) => { setSelected(jobId); setTab('notice'); };

  return (
    <PageFrame onRefresh={() => query.refetch()} refreshing={query.isRefetching} scrollRef={scrollRef}>
      <SectionTitle kicker="JobHunt · Syllabus" title="Your study map" sub="The syllabus of each notice you saved, and one combined plan across them. Topics shared by the most exams come first, so one study session serves several applications." />
      {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : !items.length
        ? <EmptyNotice title="Save notices to build your study map" body="Each notice you save gets its syllabus, read from the official notice. When a notice does not print one, an AI-prepared outline is shown and clearly labelled." href="/jobhunt/jobs" action="Discover notices" />
        : <>
          <View style={s.kpis}>
            <View style={s.kpi}><KpiCard label="Syllabi ready" value={`${ready.length}/${items.length}`} context={data!.preparingCount ? `Preparing ${data!.preparingCount}` : 'saved notices'} /></View>
            <View style={s.kpi}><KpiCard label="Topics to study" value={String(data!.topicCount)} context={`across ${data!.areas.length} areas`} /></View>
            <View style={s.kpi}><KpiCard label="Shared by 2+ exams" value={String(data!.sharedTopicCount)} context="study once, use often" /></View>
            <View style={s.kpi}><KpiCard label="Studied" value={`${allTopics.length ? Math.round((doneCount / allTopics.length) * 100) : 0}%`} context={`${doneCount} of ${allTopics.length} topics`} /></View>
          </View>

          <Segmented value={tab} onChange={setTab} label="Syllabus view" options={[{ value: 'combined', label: 'Combined syllabus' }, { value: 'notice', label: 'By notice' }]} />

          {tab === 'combined' ? (!ready.length ? (
            <Panel><View style={s.row}><ActivityIndicator size="small" color={colors.mutedForeground} /><T variant="small" style={s.flex}>Reading your saved notices for their syllabi. This page updates on its own.</T></View></Panel>
          ) : <>
            <Panel title="Areas across your exams" sub={`How many of your ${ready.length} syllabi include each area`}>
              <BarList label="Saved notices that include each area" total={ready.length} rows={(data?.areas ?? []).slice(0, 10).map((area) => ({ key: area.area, label: area.area, value: area.jobIds.length, detail: `${area.jobIds.length} of ${ready.length} notices` }))} />
            </Panel>
            <Panel title="Notices in this map">
              {ready.map((item) => <Pressable key={item.jobId} accessibilityRole="button" onPress={() => pick(item.jobId)} style={s.noticeLink}><T numberOfLines={1} style={s.noticeLinkText}>{item.title}</T></Pressable>)}
            </Panel>
            <View style={s.search}>
              <Search size={16} color={colors.mutedForeground} />
              <TextInput value={topicSearch} onChangeText={setTopicSearch} placeholder="Search topics or areas" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Search topics" style={s.searchInput} />
            </View>
            <Segmented<TopicFilter> value={filter} onChange={setFilter} label="Show topics" options={[{ value: 'all', label: 'All' }, { value: 'shared', label: 'Shared' }, { value: 'todo', label: 'Not studied' }]} />
            {areas.length ? areas.map((area) => {
              const done = area.allTopics.filter((topic) => studied.isStudied(topic.topic)).length;
              return (
                <View key={area.area} style={s.panel}>
                  <T variant="h3" accessibilityRole="header">{area.area}</T>
                  <T style={s.tiny}>In {area.jobIds.length} of {ready.length} saved notices</T>
                  <StudyProgress done={done} total={area.allTopics.length} label={area.area} />
                  {area.topics.map((topic) => <TopicCheck key={topic.topic} topic={topic.topic} studied={studied}
                    trailing={topic.jobIds.length > 1 ? <T style={s.shared}>{topic.jobIds.length} exams</T> : undefined} />)}
                </View>
              );
            }) : <Panel><T variant="small" style={s.center}>No topics match this search.</T></Panel>}
            <T style={s.tiny}>Syllabi marked “AI-prepared outline” are not printed in their notices. Confirm them with the recruiting authority before relying on them.</T>
          </>) : <>
            {items.map((item) => <NoticeButton key={item.jobId} item={item} active={item.jobId === current?.jobId} onSelect={() => setSelected(item.jobId)} studied={studied} />)}
            {current ? (
              <View style={s.panel}>
                <T style={s.authority}>{current.authority}</T>
                <Pressable accessibilityRole="link" onPress={() => router.push(`/jobhunt/jobs/${current.jobId}` as Href)}><T variant="h3">{current.title}</T></Pressable>
                <DeadlineChip date={current.closeDate} />
                <NoticeSyllabusView syllabus={current.syllabus} officialNoticeUrl={current.officialNoticeUrl} studied={studied} />
              </View>
            ) : null}
          </>}
        </>}
    </PageFrame>
  );
}

function NoticeButton({ item, active, onSelect, studied }: { item: SavedSyllabusItem; active: boolean; onSelect: () => void; studied: Studied }) {
  const topics = item.syllabus.sections.flatMap((section) => section.topics);
  const done = topics.filter((topic) => studied.isStudied(topic)).length;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onSelect} style={[s.noticeBtn, active && s.noticeOn]}>
      <T numberOfLines={2} style={s.noticeTitle}>{item.title}</T>
      <T numberOfLines={1} style={s.tiny}>{item.authority}</T>
      {item.syllabus.status === 'ready' ? <><SyllabusSourceBadge source={item.syllabus.source} /><StudyProgress done={done} total={topics.length} label={item.title} /></>
        : <View style={s.row}>{item.syllabus.status === 'preparing' ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : <BookOpenCheck size={12} color={colors.mutedForeground} />}
          <T style={s.tiny}>{item.syllabus.status === 'preparing' ? 'Preparing syllabus' : 'See the official notice'}</T></View>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  center: { textAlign: 'center', paddingVertical: space.lg },
  tiny: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  kpi: { flexBasis: '47%', flexGrow: 1 },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  noticeLink: { minHeight: 36, justifyContent: 'center', paddingHorizontal: space.sm },
  noticeLinkText: { fontSize: 14, color: colors.foreground },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, paddingHorizontal: space.md, backgroundColor: colors.white },
  searchInput: { flex: 1, minHeight: 40, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground },
  shared: { borderRadius: radius.full, backgroundColor: '#202b6f1a', paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, color: colors.primary, overflow: 'hidden' },
  authority: { fontSize: 11, fontFamily: fonts.bold, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent },
  noticeBtn: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: 6 },
  noticeOn: { borderColor: colors.primary, backgroundColor: '#202b6f0d' },
  noticeTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.primary },
});
