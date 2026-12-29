import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowLeft, ArrowRight, Check, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { getGetJobhuntProfileQueryKey, getListJobhuntJobsQueryKey, useGetJobhuntProfile, useListJobhuntJobs } from '@workspace/api-client-react';
import { PLACES } from '../../../../adhyayaan/src/lib/jobhunt-options';
import { FilterSelect } from '../explore/Filters';
import { EmptyNotice, JobCard, LoadingRows, PageFrame, SectionTitle } from './UI';
import { useToggleSave } from './hooks';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { ErrorPanel } from '../../ui/bits';
import { T } from '../../ui/Text';

// Port of JobHuntJobs in pages/jobhunt.tsx.

type View_ = 'all' | 'recommended' | 'eligible' | 'potential' | 'upcoming' | 'future';
type LifecycleFilter = '' | 'upcoming' | 'open' | 'closed' | 'exam_announced' | 'completed' | 'cancelled' | 'archived' | 'unknown';
const VIEWS: { value: View_; label: string }[] = [
  { value: 'recommended', label: 'Recommended' }, { value: 'eligible', label: 'You can apply' }, { value: 'potential', label: 'Needs a check' },
  { value: 'upcoming', label: 'Opening soon' }, { value: 'future', label: 'After your course' }, { value: 'all', label: 'All notices' },
];
const LIFECYCLE_OPTIONS: { value: Exclude<LifecycleFilter, ''>; label: string }[] = [
  { value: 'upcoming', label: 'Opening soon' }, { value: 'open', label: 'Applications open' }, { value: 'unknown', label: 'Dates not confirmed' },
  { value: 'closed', label: 'Closed' }, { value: 'exam_announced', label: 'Exam announced' }, { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' }, { value: 'archived', label: 'Archived' },
];
const STATE_OPTIONS = [{ k: '', l: 'All India' }, ...PLACES.map((p) => ({ k: p, l: p }))];
const STAGE_OPTIONS = [{ k: '', l: 'Any stage' }, ...LIFECYCLE_OPTIONS.map((o) => ({ k: o.value, l: o.label }))];

export function JobHuntJobs({ recommended = false }: { recommended?: boolean }) {
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [lifecycle, setLifecycle] = useState<LifecycleFilter>('');
  const [sector, setSector] = useState('');
  const [view, setView] = useState<View_>(recommended ? 'recommended' : 'all');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const params = useMemo(() => ({ page, view, ...(search ? { search } : {}), ...(state ? { state } : {}), ...(sector ? { sector } : {}), ...(lifecycle ? { lifecycle } : {}) }), [page, view, search, state, sector, lifecycle]);
  const query = useListJobhuntJobs(params, { query: { queryKey: getListJobhuntJobsQueryKey(params), placeholderData: (previous) => previous } });
  const profile = useGetJobhuntProfile({ query: { queryKey: getGetJobhuntProfileQueryKey() } });
  const { toggle, pending } = useToggleSave();
  const missing = profile.data ? [!profile.data.socialCategory && 'category', !profile.data.gender && 'gender', profile.data.pwbd == null && 'disability (PwBD)', !profile.data.qualifications.length && 'qualifications'].filter(Boolean) as string[] : [];
  const activeFilters = [state, sector, lifecycle].filter(Boolean).length;
  const reset = (apply: () => void) => { apply(); setPage(1); };
  const pages = query.data ? Math.max(1, Math.ceil(query.data.matchCount / query.data.pageSize)) : 1;
  const goTo = (next: number) => { setPage(next); scrollRef.current?.scrollTo({ y: 0, animated: true }); };
  const first = query.data ? (page - 1) * query.data.pageSize + 1 : 0;
  const last = query.data ? Math.min(query.data.matchCount, page * query.data.pageSize) : 0;
  const chips = [
    state && { key: 'state', label: state, clear: () => setState('') },
    sector && { key: 'sector', label: `Sector: ${sector}`, clear: () => setSector('') },
    lifecycle && { key: 'lifecycle', label: LIFECYCLE_OPTIONS.find((o) => o.value === lifecycle)?.label ?? lifecycle, clear: () => setLifecycle('') },
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[];

  return (
    <PageFrame scrollRef={scrollRef} onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <SectionTitle kicker="JobHunt · Discover" title="Find government jobs" sub="Official central, state and Union Territory notices, with the ones that best fit your profile first." />
      <View style={s.panel}>
        <View style={s.row}>
          <View style={s.searchBox}>
            <Search size={16} color={colors.mutedForeground} />
            <TextInput value={search} onChangeText={(v) => reset(() => setSearch(v))} placeholder="Post, authority or notice no." placeholderTextColor={colors.mutedForeground}
              accessibilityLabel="Search notices" returnKeyType="search" style={s.search} />
          </View>
          <Button variant={filtersOpen || activeFilters ? 'secondary' : 'outline'} icon={SlidersHorizontal} onPress={() => setFiltersOpen((o) => !o)}
            label={`Filters${activeFilters ? `, ${activeFilters} on` : ''}`}>{activeFilters ? String(activeFilters) : undefined}</Button>
        </View>
        {filtersOpen ? (
          <View style={s.filters}>
            <T style={s.label}>State or Union Territory</T>
            <FilterSelect value={state} onChange={(v) => reset(() => setState(v))} options={STATE_OPTIONS} label="State or Union Territory" prefix=" " />
            <T style={s.label}>Application stage</T>
            <FilterSelect value={lifecycle} onChange={(v) => reset(() => setLifecycle(v as LifecycleFilter))} options={STAGE_OPTIONS} label="Application stage" prefix=" " />
            <T style={s.label}>Sector</T>
            <TextInput value={sector} onChangeText={(v) => reset(() => setSector(v))} placeholder="For example, education" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Sector" style={s.input} />
          </View>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.views} accessibilityRole="radiogroup" accessibilityLabel="Show">
        {VIEWS.map((o) => (
          <Pressable key={o.value} onPress={() => reset(() => setView(o.value))} accessibilityRole="radio" accessibilityState={{ checked: view === o.value }} style={[s.view, view === o.value && s.viewOn]}>
            {view === o.value ? <Check size={14} color={colors.white} /> : null}
            <T style={[s.viewText, view === o.value && { color: colors.white }]}>{o.label}</T>
          </Pressable>
        ))}
      </ScrollView>

      {missing.length > 0 ? (
        <View style={s.nudge}>
          <T variant="small" style={{ color: colors.foreground }}><T style={s.bold}>Get better matches.</T> Add your {missing.join(', ')} so posts reserved for you are matched correctly.</T>
          <Button variant="outline" size="sm" icon={ArrowRight} onPress={() => router.push(`/jobhunt/profile?step=${missing.includes('qualifications') && missing.length === 1 ? 'qualifications' : 'eligibility'}` as Href)}>Complete profile</Button>
        </View>
      ) : null}

      <View style={s.gap}>
        <T variant="small" accessibilityLiveRegion="polite">{query.data ? query.data.matchCount ? `Showing ${first.toLocaleString('en-IN')}–${last.toLocaleString('en-IN')} of ${query.data.matchCount.toLocaleString('en-IN')} notices · best match first` : 'No notices found' : 'Searching…'}</T>
        {chips.length > 0 ? (
          <View style={s.chips}>
            {chips.map((chip) => (
              <Pressable key={chip.key} onPress={() => reset(chip.clear)} accessibilityRole="button" accessibilityLabel={`Remove filter ${chip.label}`} style={s.chip}>
                <T style={s.chipText}>{chip.label}</T><X size={14} color={colors.primary} />
              </Pressable>
            ))}
            <Pressable onPress={() => reset(() => { setState(''); setSector(''); setLifecycle(''); })} accessibilityRole="button" style={s.clear}><T style={s.clearText}>Clear all</T></Pressable>
          </View>
        ) : null}
      </View>

      {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : query.data?.jobs.length
        ? <View style={[s.gap, query.isFetching && { opacity: 0.6 }]}>{query.data.jobs.map((job) => <JobCard key={job.id} job={job} onSave={() => void toggle(job)} saving={pending === job.id} />)}</View>
        : query.data && !query.data.verifiedCatalogueReady ? <EmptyNotice title="No official notices indexed yet" body="No approved source has returned a notice yet. We do not fill results with sample vacancies." />
          : <EmptyNotice title="No notices match this view" body="Try another view, remove a filter or search with a shorter word." href="/jobhunt/profile" action="Review your profile" />}
      {query.data && pages > 1 ? (
        <View style={s.pager}>
          <Button variant="outline" icon={ArrowLeft} onPress={() => goTo(Math.max(1, page - 1))} disabled={page <= 1} label="Previous page" />
          <T variant="small">Page <T style={s.bold}>{page}</T> of {pages}</T>
          <Button variant="outline" icon={ArrowRight} onPress={() => goTo(Math.min(pages, page + 1))} disabled={page >= pages} label="Next page" />
        </View>
      ) : null}
    </PageFrame>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gap: { gap: space.md },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.md, gap: space.md },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, backgroundColor: colors.white, paddingHorizontal: space.md },
  search: { flex: 1, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, paddingVertical: 8 },
  filters: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md },
  label: { fontSize: 13, fontFamily: fonts.bold, color: colors.foreground, marginTop: 4 },
  input: { minHeight: 40, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, paddingHorizontal: space.md, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.white },
  views: { gap: 6 },
  view: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.lg },
  viewOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  viewText: { fontSize: 14, fontFamily: fonts.bold, color: '#161b3bbf' },
  nudge: { borderRadius: radius.md, borderWidth: 1, borderColor: '#e5532e4d', backgroundColor: '#e5532e0d', padding: space.lg, gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, borderRadius: radius.full, backgroundColor: '#202b6f12', paddingHorizontal: space.md },
  chipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  clear: { minHeight: 32, justifyContent: 'center', paddingHorizontal: space.sm },
  clearText: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground, textDecorationLine: 'underline' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
});
