import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Search, SearchX, X } from 'lucide-react-native';
import { getListEnrollmentsQueryKey, useListCourses, useListEnrollments } from '@workspace/api-client-react';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { ErrorPanel } from '../../src/ui/bits';
import { colors, fonts, touch } from '../../src/theme';
import { useAuth } from '../../src/lib/auth';
import { DURATIONS, MODES, SORTS, categoryCounts, disciplineColors, filterCourses, sortCourses, type Duration, type Mode, type Sort } from '../../src/shared';
import { ExploreHero } from '../../src/components/explore/ExploreHero';
import { EnrolledPathwayCard, InternshipCard, InternshipCardSkeleton } from '../../src/components/explore/Cards';
import { DisciplineNav, FilterSelect } from '../../src/components/explore/Filters';

// Port of pages/explore.tsx. Filtering and sorting are the web's own functions (shared catalogue.ts).
export default function Explore() {
  const { user } = useAuth();
  const q = useListCourses();
  const enrollments = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const [term, setTerm] = useState('');
  const [cat, setCat] = useState('All');
  const [dur, setDur] = useState<Duration>('all');
  const [mode, setMode] = useState<Mode>('all');
  const [sort, setSort] = useState<Sort>('catalogue');

  const courses = q.data ?? [];
  const mine = enrollments.data ?? [];
  const cats = useMemo(() => categoryCounts(q.data ?? []), [q.data]);
  const enrolledIds = useMemo(() => new Set(mine.map((e) => e.course.id)), [mine]);
  const list = useMemo(() => filterCourses(q.data ?? [], { term, cat, dur, mode }), [q.data, term, cat, dur, mode]);
  const available = useMemo(() => sortCourses(list.filter((c) => !enrolledIds.has(c.id)), sort), [list, enrolledIds, sort]);
  const enrolledMatching = list.length - available.length;
  const loading = q.isLoading || (!!user && enrollments.isLoading);
  const filtered = !!term.trim() || cat !== 'All' || dur !== 'all' || mode !== 'all';
  const reset = () => { setTerm(''); setCat('All'); setDur('all'); setMode('all'); };

  const chips = [
    term.trim() && { k: 'term', l: `“${term.trim()}”`, clear: () => setTerm('') },
    cat !== 'All' && { k: 'cat', l: disciplineColors(cat).short, clear: () => setCat('All') },
    dur !== 'all' && { k: 'dur', l: DURATIONS.find((d) => d.k === dur)!.l, clear: () => setDur('all') },
    mode !== 'all' && { k: 'mode', l: MODES.find((m) => m.k === mode)!.l, clear: () => setMode('all') },
  ].filter(Boolean) as { k: string; l: string; clear: () => void }[];

  const refresh = () => { q.refetch(); if (user) enrollments.refetch(); };

  return (
    <Screen onRefresh={refresh} refreshing={q.isRefetching || enrollments.isRefetching}>
      <ExploreHero internships={courses.length} disciplines={cats.length} enrolled={user && enrollments.data ? mine.length : undefined}
        loading={q.isLoading} unavailable={!!q.error} />

      {user && mine.length > 0 && (
        <View style={s.section}>
          <View style={s.headRow}>
            <T variant="h3">Pick up where you left off</T>
            <T variant="small">{mine.length} enrolled {mine.length === 1 ? 'pathway' : 'pathways'}</T>
          </View>
          {mine.map((e) => <EnrolledPathwayCard key={e.id} e={e} />)}
        </View>
      )}

      <View style={s.section}>
        <View style={s.search}>
          <Search size={16} color={colors.mutedForeground} />
          <TextInput value={term} onChangeText={setTerm} placeholder="Search internships, skills or disciplines" placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Search internships" returnKeyType="search" autoCorrect={false} style={s.searchInput} />
          {term ? (
            <Pressable onPress={() => setTerm('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} style={s.clear}>
              <X size={16} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
        <View style={s.filters}>
          <FilterSelect value={dur} onChange={(v) => setDur(v as Duration)} options={DURATIONS} label="Duration" />
          <FilterSelect value={mode} onChange={(v) => setMode(v as Mode)} options={MODES} label="Learning mode" />
        </View>
        {courses.length > 0 && <DisciplineNav cats={cats} total={courses.length} value={cat} onChange={setCat} />}
      </View>

      {loading ? (
        <View style={s.section} accessibilityLabel="Loading internships">{[0, 1, 2].map((i) => <InternshipCardSkeleton key={i} />)}</View>
      ) : q.error ? (
        <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
      ) : user && enrollments.error ? (
        <ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} />
      ) : (
        <View style={s.section}>
          <View style={s.resultRow}>
            <T variant="small" accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
              <T style={s.count}>{available.length}</T> {available.length === 1 ? 'internship' : 'internships'}
              {enrolledMatching > 0 ? ` · ${enrolledMatching} enrolled shown above` : ''}
            </T>
            <FilterSelect value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS} label="Sort internships" prefix="Sort:" />
          </View>
          {chips.length > 0 && (
            <View style={s.chipRow}>
              {chips.map((c) => (
                <Pressable key={c.k} onPress={c.clear} accessibilityRole="button" accessibilityLabel={`Remove filter ${c.l}`} style={s.chip}>
                  <T style={s.chipText}>{c.l}</T><X size={12} color={colors.primary} />
                </Pressable>
              ))}
              {chips.length > 1 && <Pressable onPress={reset} accessibilityRole="button" style={s.resetAll}><T style={s.resetText}>Reset all</T></Pressable>}
            </View>
          )}
          {available.length > 0 ? available.map((c) => <InternshipCard key={c.id} course={c} />) : (
            <EmptyState
              title={courses.length === 0 ? 'Blueprints are still being imported' : enrolledMatching > 0 && !filtered ? 'You are enrolled in every internship' : enrolledMatching > 0 ? 'Only your enrolled internships match' : 'No internships found'}
              body={courses.length === 0 ? 'The internship workbooks have not loaded yet. Check back shortly.' : enrolledMatching > 0 ? 'They are listed above. Clear a filter to see other options.' : 'Try a broader word, another discipline or a different duration.'}
              onReset={filtered ? reset : undefined} />
          )}
        </View>
      )}
    </Screen>
  );
}

function EmptyState({ title, body, onReset }: { title: string; body: string; onReset?: () => void }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}><SearchX size={24} color={colors.primary} /></View>
      <T variant="h3" style={s.centerText}>{title}</T>
      <T variant="small" style={s.centerText}>{body}</T>
      {onReset ? <Button variant="outline" onPress={onReset} style={{ marginTop: 12 }}>Clear filters</Button> : null}
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 12 },
  headRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  search: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  searchInput: { flex: 1, minHeight: touch, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground },
  clear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  count: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  chipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  resetAll: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 },
  resetText: { fontSize: 12, fontFamily: fonts.bold, color: colors.accent },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 48, paddingHorizontal: 24, borderRadius: 15, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: 'rgba(255,255,255,0.6)' },
  emptyIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  centerText: { textAlign: 'center' },
});
