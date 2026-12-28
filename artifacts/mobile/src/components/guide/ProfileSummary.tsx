import { StyleSheet, View } from 'react-native';
import { Compass, HandHeart, Sparkles, Target, type LucideIcon } from 'lucide-react-native';
import { getGetLearnerProfileSummaryQueryKey, useGetLearnerProfileSummary } from '@workspace/api-client-react';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { Skeleton } from '../../ui/bits';
import { fmtDay } from './data';

// LearnerProfileSummaryCard in artifacts/adhyayaan/src/components/learning-profile/summary-card.tsx:
// how to support the learner, never raw trait scores or answers.
export function LearnerProfileSummary({ learnerId }: { learnerId: string }) {
  const q = useGetLearnerProfileSummary(learnerId, { query: { queryKey: getGetLearnerProfileSummaryQueryKey(learnerId), retry: false } });
  const status = (q.error as { status?: number } | null)?.status;
  const d = q.data;
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.icon}><Sparkles size={16} color={colors.accent} /></View>
        <T variant="h3" style={s.flex}>Learning profile: how to support</T>
      </View>
      {d ? <T variant="small" style={s.tiny}>{d.fullCompletedAt ? `Complete · ${fmtDay(d.fullCompletedAt)}` : d.coreCompletedAt ? `Part 1 · ${fmtDay(d.coreCompletedAt)}` : ''}{d.quality === 'retake' ? ' · Answers looked rushed' : ''}</T> : null}
      {q.isLoading ? <Skeleton height={96} /> : !d ? (
        <T variant="small">{status === 404 ? 'This learner has not built their learning profile yet.' : 'The learning profile could not be loaded.'}</T>
      ) : (
        <>
          <T style={s.headline}>{d.headline}</T>
          <List icon={HandHeart} title="How to help" items={d.support} empty="No specific support needs stood out." />
          <List icon={Target} title="Strengths" items={d.strengths} empty="No strong tendencies stood out." />
          {d.interests.length ? (
            <View style={s.interests}>
              <Compass size={14} color={colors.accent} /><T style={s.enjoys}>Enjoys:</T>
              {d.interests.map((i) => <View key={i} style={s.tag}><T style={s.tagText}>{i}</T></View>)}
            </View>
          ) : null}
          <T variant="small" style={s.micro}>A self-reported snapshot to guide support. Do not use it to grade, rank or judge the learner.</T>
        </>
      )}
    </View>
  );
}

function List({ icon: Icon, title, items, empty }: { icon: LucideIcon; title: string; items: string[]; empty: string }) {
  return (
    <View style={s.list}>
      <View style={s.head}><Icon size={14} color={colors.accent} /><T style={s.listTitle}>{title.toUpperCase()}</T></View>
      {items.length ? items.map((t) => <View key={t} style={s.item}><View style={s.bullet} /><T style={[s.flex, s.body]}>{t}</T></View>)
        : <T variant="small">{empty}</T>}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tiny: { fontSize: 12, lineHeight: 17 },
  micro: { fontSize: 11, lineHeight: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  icon: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#fbe6e0', alignItems: 'center', justifyContent: 'center' },
  headline: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  list: { backgroundColor: colors.background, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, gap: 6 },
  listTitle: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.mutedForeground },
  item: { flexDirection: 'row', gap: 8 },
  bullet: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary, marginTop: 9 },
  interests: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  enjoys: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  tag: { backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 12, color: colors.primary },
});
