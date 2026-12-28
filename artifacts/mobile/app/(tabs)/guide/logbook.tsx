import { useEffect, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronDown, Clock3, MessageSquareText } from 'lucide-react-native';
import { getListGuideLogbookQueryKey, useListGuideLogbook, type GuideLogbookEntry, type ListGuideLogbookParams } from '@workspace/api-client-react';
import { formatHours, formatIndiaDate } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { FilterSelect } from '../../../src/components/explore/Filters';
import { GuideHero, SearchBox } from '../../../src/components/guide/Parts';
import { GuideNoteThread } from '../../../src/components/guide/NoteThread';
import { Pager } from '../../../src/components/superadmin/Parts';
import { pageCount } from '../../../../adhyayaan/src/lib/paging';

// Port of artifacts/adhyayaan/src/pages/guide-logbook.tsx. Viewing an entry does not approve or certify hours.

type Row = GuideLogbookEntry;

function Entry({ entry, userId }: { entry: Row; userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.card}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${entry.learnerName}, ${entry.courseTitle}, ${formatHours(entry.hours)} hours`} style={s.summary}>
        <View style={s.row}>
          <View style={s.icon}><Clock3 size={16} color={colors.ledger} /></View>
          <View style={s.flex}>
            <T numberOfLines={1} style={s.name}>{entry.learnerName}</T>
            <T numberOfLines={1} variant="small" style={s.tiny}>{entry.college || entry.discipline || entry.email}</T>
          </View>
          <ChevronDown size={18} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </View>
        <View style={[s.row, s.indent]}>
          <View style={s.flex}>
            <T numberOfLines={1} style={s.course}>{entry.courseTitle}</T>
            <T variant="small" style={s.tiny}>{formatIndiaDate(entry.date, true)}</T>
          </View>
          {entry.notes.length ? <View style={s.notes}><MessageSquareText size={13} color={colors.primary} /><T style={s.pillText}>{entry.notes.length}</T></View> : null}
          <View style={s.hours}><T style={s.pillText}>{formatHours(entry.hours)} {entry.hours === 1 ? 'hour' : 'hours'}</T></View>
        </View>
      </Pressable>
      {open ? (
        <View style={s.body}>
          <View style={s.block}><T style={s.label}>ACTIVITY</T><T style={s.text}>{entry.activity}</T></View>
          <View style={s.block}><T style={s.label}>WHAT THE LEARNER LEARNED</T><T style={s.text}>{entry.learning}</T></View>
          <GuideNoteThread logId={entry.id} learnerName={entry.learnerName} notes={entry.notes} currentUserId={userId} />
          <View style={s.foot}>
            <T numberOfLines={1} variant="small" style={[s.tiny, s.flex]}>{entry.discipline || entry.email}</T>
            <Button size="sm" variant="outline" onPress={() => router.push(`/mentorship/${entry.enrollmentId}`)}>Open conversation</Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function GuideLogbook() {
  const { user } = useAuth();
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [courseId, setCourseId] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchDraft.trim().slice(0, 120)); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchDraft]);
  const params: ListGuideLogbookParams = { page, ...(courseId ? { courseId } : {}), ...(search ? { search } : {}) };
  const query = useListGuideLogbook(params, { query: { enabled: !!user?.isGuide, queryKey: [...getListGuideLogbookQueryKey(params), user?.id ?? 'anonymous'], placeholderData: keepPreviousData, refetchOnMount: 'always' } });
  const visible = query.data?.entries ?? [];
  const count = query.data?.total ?? 0;
  const total = query.data?.totalHours ?? 0;
  const learnerCount = query.data?.learnerCount ?? 0;
  const filtered = !!(search || courseId);
  const courses = [{ k: '', l: 'All assigned courses' }, ...(query.data?.supportedCourses ?? []).map((c) => ({ k: c.id, l: c.title }))];
  if (!user) return null;

  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <BackLink label="Guide dashboard" fallback="/guide" />
      <GuideHero kicker="Guide workspace · Practical work" title="Learner logbooks"
        sub="Review what assigned learners did, what they learned, and how their recorded hours add up. Viewing an entry does not approve or certify hours." />
      <View style={s.totals}>
        {([['Assigned learners', String(learnerCount), 'with entries in this view'], ['Log entries', String(count), 'matching the filters'], ['Hours recorded', formatHours(total), 'sum of matching entries']] as const).map(([k, v, n]) => (
          <View key={k} style={s.total}><T variant="small" style={s.tiny}>{k}</T><T style={s.totalValue}>{v}</T><T variant="small" style={s.micro}>{n}</T></View>
        ))}
      </View>
      <View style={s.filters}>
        <SearchBox value={searchDraft} onChange={setSearchDraft} placeholder="Search learner, college or entry text" label="Search logbook entries" />
        <FilterSelect value={courseId} onChange={(next) => { setCourseId(next); setPage(1); }} options={courses} label="Filter logbook entries by course" />
      </View>
      {query.isLoading ? <CardSkeletons n={3} height={110} />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
          : !visible.length ? <Empty title={filtered ? 'No entries match these filters' : 'No logbook entries yet'}
            body={filtered ? 'Try a different learner name, course or search term.' : 'Practical-hour entries from learners assigned to you will appear here.'}
            action={filtered ? <Button variant="outline" onPress={() => { setSearchDraft(''); setSearch(''); setCourseId(''); setPage(1); }}>Clear filters</Button> : undefined} />
            : <>
              <T variant="small" style={s.tiny} accessibilityLiveRegion="polite">{count} {count === 1 ? 'entry' : 'entries'} for {learnerCount} {learnerCount === 1 ? 'learner' : 'learners'}, newest first</T>
              {visible.map((e) => <Entry key={e.id} entry={e} userId={user.id} />)}
              <Pager page={page} pages={pageCount(query.data)} onPage={setPage} busy={query.isFetching} />
            </>}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  indent: { paddingLeft: 52 },
  tiny: { fontSize: 12, lineHeight: 17 },
  micro: { fontSize: 11, lineHeight: 15 },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { flexGrow: 1, flexBasis: '30%', minWidth: 100, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  totalValue: { fontFamily: fonts.black, fontSize: 22, lineHeight: 28, color: colors.primary },
  filters: { gap: space.sm, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.md },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  summary: { padding: space.md, gap: space.sm },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.ledgerSoft, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  course: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  notes: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(32,43,111,0.07)', borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 4 },
  hours: { backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  body: { borderTopWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(238,231,216,0.15)', padding: space.md, gap: space.md },
  block: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, padding: space.md, gap: 4 },
  label: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: colors.mutedForeground },
  text: { fontSize: 14, lineHeight: 21 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
