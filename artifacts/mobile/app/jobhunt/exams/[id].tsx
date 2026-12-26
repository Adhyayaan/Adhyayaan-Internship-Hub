import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ExternalLink } from 'lucide-react-native';
import { getGetJobhuntExamQueryKey, useGetJobhuntExam } from '@workspace/api-client-react';
import { dateFor, textOr } from '../../../../adhyayaan/src/components/jobhunt/format';
import { EmptyNotice, LoadingRows, PageFrame } from '../../../src/components/jobhunt/UI';
import { openUrl } from '../../../src/components/jobhunt/hooks';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { ErrorPanel } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

// Port of JobHuntExamDetail (pages/jobhunt.tsx).

export default function JobHuntExamDetail() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const query = useGetJobhuntExam(id, { query: { enabled: !!id, queryKey: getGetJobhuntExamQueryKey(id) } });
  if (query.isLoading) return <PageFrame><LoadingRows count={2} /></PageFrame>;
  if (query.error) return <PageFrame><ErrorPanel error={query.error} onRetry={() => query.refetch()} /></PageFrame>;
  const exam = query.data;
  if (!exam) return <PageFrame><EmptyNotice title="This exam guide is not available" body="It may no longer be in the reviewed catalogue." href="/jobhunt/exams" action="Exam guides" /></PageFrame>;
  const facts: [string, string][] = [['Mode', textOr(exam.mode)], ['Duration', exam.durationMinutes ? `${exam.durationMinutes} minutes` : 'Not stated'], ['Questions', exam.questionCount?.toString() || 'Not stated'], ['Total marks', exam.totalMarks?.toString() || 'Not stated'], ['Negative marking', textOr(exam.negativeMarking)], ['Languages', exam.languages.join(', ') || 'Not stated']];
  return (
    <PageFrame onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <Pressable accessibilityRole="link" onPress={() => router.canGoBack() ? router.back() : router.replace('/jobhunt/exams')} style={s.back} hitSlop={6}>
        <ArrowLeft size={16} color={colors.primary} /><T style={s.backText}>Exam guides</T>
      </Pressable>
      <View style={s.panel}>
        <T style={s.kicker}>{exam.authority} · version {exam.version}</T>
        <T accessibilityRole="header" style={s.h1}>{exam.name}</T>
        <T variant="muted">{exam.cycle || 'Cycle not stated'} · Last verified {dateFor(exam.lastVerifiedAt)}</T>
        <View style={s.facts}>{facts.map(([k, v]) => <View key={k} style={s.fact}><T variant="small">{k}</T><T variant="label">{v}</T></View>)}</View>
        <T variant="h3">Stages</T>
        {exam.stages.map((stage, i) => <View key={`${i}-${stage}`} style={s.stage}><T style={s.stageNo}>STAGE {i + 1}</T><T variant="label">{stage}</T></View>)}
        <T variant="h3" style={s.mt}>Syllabus</T>
        {exam.sections.length ? exam.sections.map((section) => (
          <View key={section.id} style={s.section}>
            <T variant="label">{section.title}</T>
            {section.topics.map((topic) => <T key={topic} variant="small">• {topic}</T>)}
          </View>
        )) : <T variant="small">No section details are listed in this guide yet.</T>}
        {exam.officialSyllabusUrl ? <Button icon={ExternalLink} onPress={() => openUrl(exam.officialSyllabusUrl!)} style={s.mt}>Open official syllabus</Button> : null}
      </View>
    </PageFrame>
  );
}

const s = StyleSheet.create({
  mt: { marginTop: space.md },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, alignSelf: 'flex-start' },
  backText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  panel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  kicker: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.accent },
  h1: { fontFamily: fonts.black, fontSize: 26, lineHeight: 32, color: colors.primary },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space.lg, marginVertical: space.sm },
  fact: { width: '50%', paddingRight: space.sm },
  stage: { borderRadius: radius.md, backgroundColor: colors.secondary, padding: space.md, gap: 2 },
  stageNo: { fontFamily: fonts.mono, fontSize: 11, color: colors.accent },
  section: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: space.lg, gap: 2 },
});
