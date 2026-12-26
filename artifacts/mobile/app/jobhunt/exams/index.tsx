import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { ArrowRight, GraduationCap, Search } from 'lucide-react-native';
import { getListJobhuntExamsQueryKey, useListJobhuntExams } from '@workspace/api-client-react';
import { EmptyNotice, LoadingRows, PageFrame, SectionTitle } from '../../../src/components/jobhunt/UI';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { ErrorPanel } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

// Port of JobHuntExams (pages/jobhunt.tsx).

export default function JobHuntExams() {
  const [search, setSearch] = useState('');
  const params = useMemo(() => search ? { search } : {}, [search]);
  const query = useListJobhuntExams(params, { query: { queryKey: getListJobhuntExamsQueryKey(params) } });
  return (
    <PageFrame onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <SectionTitle kicker="JobHunt · Exam guides" title="Reviewed exam guides" sub="Outlines checked by our team. For the notices you saved, see your study map."
        aside={<Button variant="outline" onPress={() => router.push('/jobhunt/syllabus' as Href)}>Study map</Button>} />
      <View style={s.search}>
        <Search size={16} color={colors.mutedForeground} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Exam name or authority" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Search exams" style={s.input} />
      </View>
      {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : query.data?.exams.length
        ? query.data.exams.map((exam) => (
          <Pressable key={exam.id} accessibilityRole="link" onPress={() => router.push(`/jobhunt/exams/${exam.id}` as Href)} style={s.card}>
            <GraduationCap size={20} color={colors.accent} />
            <View style={s.flex}><T style={s.name}>{exam.name}</T><T variant="small">{exam.authority} · {exam.cycle || 'Cycle not stated'}</T></View>
            <ArrowRight size={20} color={colors.accent} />
          </Pressable>
        ))
        : <EmptyNotice title="No reviewed exam guides yet" body="Your saved notices each get their own syllabus in the study map, prepared from the official notice." href="/jobhunt/syllabus" action="Open study map" />}
    </PageFrame>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, paddingHorizontal: space.md, backgroundColor: colors.white },
  input: { flex: 1, minHeight: 40, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg },
  name: { fontFamily: fonts.bold, fontSize: 17, color: colors.primary },
});
