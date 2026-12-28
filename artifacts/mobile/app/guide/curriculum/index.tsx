import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { BookOpen, LockKeyhole, Pencil } from 'lucide-react-native';
import { getListGuideStudyBooksQueryKey, useListGuideStudyBooks } from '@workspace/api-client-react';
import { languageName } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel, PageHeader } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';

// CurriculumList in artifacts/adhyayaan/src/pages/guide-curriculum.tsx.
export default function GuideCurriculum() {
  const q = useListGuideStudyBooks({ query: { queryKey: getListGuideStudyBooksQueryKey() } });
  const books = q.data ?? [];
  return (
    <Screen onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <BackLink label="Guide dashboard" fallback="/guide" />
      <PageHeader kicker="Guide workspace · study books" title="Curriculum, made local." sub="Adapt course material for your learners. Your published edition is visible only to learners assigned to you in that course." />
      <View style={s.scope}><LockKeyhole size={16} color={colors.ledger} /><T variant="small" style={{ color: colors.foreground }}>Guide-scoped publishing</T></View>
      {q.isLoading ? <CardSkeletons n={2} height={150} /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
        : !books.length ? <Empty title="No course books are assigned yet" body="When a course is assigned to your guide account, its shared material and curation workspace will appear here." />
          : books.map((b) => (
            <View key={b.courseId} style={s.card}>
              <T style={s.kicker}>{b.courseId} · {b.learnerCount} ASSIGNED LEARNERS</T>
              <T variant="h3">{b.courseTitle}</T>
              <T variant="small">Shared v{b.sharedVersion}{b.guideVersion ? b.hasDraft ? ` · Guide edition v${b.guideVersion}` : ` · Learners see your v${b.guideVersion}` : ' · Learners see the shared edition'}{b.hasDraft ? ' · Draft in progress' : ''}</T>
              <View style={s.row}>{b.languageCodes.map((c) => <T key={c} style={s.lang}>{languageName(c)}</T>)}</View>
              <View style={s.row}>
                <Button icon={BookOpen} onPress={() => router.push(`/study/${b.courseId}`)}>Read as learner</Button>
                <Button variant="outline" icon={Pencil} onPress={() => router.push(`/guide/curriculum/${b.courseId}/edit`)}>Edit book</Button>
              </View>
            </View>
          ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 8 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  kicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1, color: colors.accent },
  lang: { fontFamily: fonts.bold, fontSize: 12, color: colors.secondaryForeground, backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
});
