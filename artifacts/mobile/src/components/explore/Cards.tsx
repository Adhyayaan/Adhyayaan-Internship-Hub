import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, ArrowUpRight } from 'lucide-react-native';
import type { Course, Enrollment } from '@workspace/api-client-react';
import { colors, fonts } from '../../theme';
import { T } from '../../ui/Text';
import { Skeleton } from '../../ui/bits';
import { cardSummary, disciplineColors, fmtINR, formatHours, statusLabel } from '../../shared';
import { DisciplineArtwork } from './Discipline';

const NAVY = '#20245E';

/** Port of InternshipCard: pastel artwork, title, hours and mode, navy fee footer. The whole card is one link. */
export function InternshipCard({ course }: { course: Course }) {
  const theme = disciplineColors(course.category);
  const fee = fmtINR(course.price);
  return (
    <Pressable onPress={() => router.push(`/courses/${course.id}`)} accessibilityRole="link"
      accessibilityLabel={`${course.title}. ${course.category}. ${course.hours} hours recommended, ${course.mode}. Indicative fee ${fee}. Explore internship.`}
      style={({ pressed }) => [s.card, pressed && s.pressed]}>
      <View style={s.art}>
        <DisciplineArtwork theme={theme} />
        <T numberOfLines={1} style={[s.cat, { color: theme.label }]}>{course.category}</T>
        <View style={s.corner}><ArrowUpRight size={16} color={theme.label} /></View>
      </View>
      <View style={s.body}>
        <T style={s.title}>{course.title}</T>
        <T variant="small" numberOfLines={2}>{cardSummary(course)}</T>
        <View style={s.meta}>
          <T><T style={s.hours}>{course.hours}</T><T variant="small"> hours</T></T>
          <T style={s.mode}>{course.mode}</T>
        </View>
      </View>
      <View style={s.foot}>
        <View>
          <T style={s.fee}>{fee}</T>
          <T style={s.feeNote}>Indicative fee</T>
        </View>
        <View style={s.explore}><T style={s.exploreText}>Explore</T><ArrowRight size={16} color="#fff" /></View>
      </View>
    </Pressable>
  );
}

export function InternshipCardSkeleton() {
  return <Skeleton height={330} />;
}

/** Port of EnrolledPathwayCard. Only real progress: modules done (pacing) and hours logged. */
export function EnrolledPathwayCard({ e }: { e: Enrollment }) {
  const theme = disciplineColors(e.course.category);
  const pct = Math.max(0, Math.min(100, Math.round(e.pacing.completedPercent)));
  const hourPct = e.hours ? Math.min(100, Math.round((e.loggedHours / e.hours) * 100)) : 0;
  return (
    <View style={s.enrolled}>
      <View style={s.enrolledTop}>
        <View style={s.mini}><DisciplineArtwork theme={theme} size="mini" /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={s.statusRow}>
            <T style={s.status}>{statusLabel(e.status)}</T>
            <T variant="small">{e.hours}-hour pathway</T>
          </View>
          <Pressable onPress={() => router.push(`/courses/${e.course.id}`)} accessibilityRole="link">
            <T numberOfLines={2} style={s.enrolledTitle}>{e.course.title}</T>
          </Pressable>
        </View>
      </View>
      <View style={s.bars}>
        <Bar label={`${pct}%`} rest=" modules done" pct={pct} color={colors.primary} a11y={`${pct}% of modules done`} />
        <Bar label={formatHours(e.loggedHours)} rest={` / ${e.hours} h logged`} pct={hourPct} color={colors.ledger} a11y={`${formatHours(e.loggedHours)} of ${e.hours} hours logged`} />
      </View>
      <Pressable onPress={() => router.push(`/study/${e.course.id}`)} accessibilityRole="button" style={({ pressed }) => [s.continue, pressed && s.pressed]}>
        <T style={s.continueText}>Continue learning</T><ArrowRight size={16} color="#fff" />
      </Pressable>
    </View>
  );
}

function Bar({ label, rest, pct, color, a11y }: { label: string; rest: string; pct: number; color: string; a11y: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <T variant="small"><T style={s.barStrong}>{label}</T>{rest}</T>
      <View style={s.track} accessibilityRole="progressbar" accessibilityLabel={a11y}><View style={[s.fill, { width: `${pct}%`, backgroundColor: color }]} /></View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  pressed: { opacity: 0.9 },
  art: { height: 140 },
  cat: { position: 'absolute', left: 16, top: 14, maxWidth: '70%', fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.3, textTransform: 'uppercase' },
  corner: { position: 'absolute', right: 12, top: 12, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)' },
  body: { padding: 18, paddingBottom: 12, gap: 6 },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, color: colors.primary },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 10 },
  hours: { fontFamily: fonts.black, fontSize: 30, lineHeight: 34, color: colors.primary },
  mode: { fontSize: 13, fontFamily: fonts.bold },
  foot: { marginHorizontal: 12, marginBottom: 12, borderRadius: 10, backgroundColor: NAVY, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fee: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 21, color: '#fff' },
  feeNote: { fontSize: 11.5, lineHeight: 15, color: '#C6C9E2' },
  explore: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  exploreText: { fontFamily: fonts.bold, fontSize: 14, color: '#fff' },
  enrolled: { backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 12 },
  enrolledTop: { flexDirection: 'row', gap: 12 },
  mini: { width: 56, height: 56, borderRadius: 12, overflow: 'hidden' },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  status: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.ledger, backgroundColor: colors.ledgerSoft, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  enrolledTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.primary },
  bars: { flexDirection: 'row', gap: 16 },
  barStrong: { fontFamily: fonts.bold, fontSize: 13, color: colors.foreground },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.secondary, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  continue: { minHeight: 44, borderRadius: 10, backgroundColor: NAVY, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  continueText: { fontFamily: fonts.bold, fontSize: 14, color: '#fff' },
});
