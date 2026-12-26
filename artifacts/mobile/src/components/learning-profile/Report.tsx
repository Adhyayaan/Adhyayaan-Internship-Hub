import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Brain, Check, Compass, Lock, Puzzle, Sparkles, type LucideIcon } from 'lucide-react-native';
import { saveLearningProfileFeedback, type LearningProfileReport, type LearningProfileScale } from '@workspace/api-client-react';
import { profileText as tr, type Lang } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';

// Port of components/learning-profile/report.tsx (the parts the student's page shows).

type Band = LearningProfileScale['band'];
// Bands describe tendencies, not good or bad results, so the chips stay neutral.
const BAND_CHIP: Record<Band, { bg: string; fg: string; border?: string }> = {
  lower: { bg: colors.secondary, fg: colors.primary },
  typical: { bg: colors.background, fg: colors.mutedForeground, border: colors.border },
  higher: { bg: '#202b6f1a', fg: colors.primary },
};
const bandKey = (b: Band) => (b === 'lower' ? 'lower' : b === 'higher' ? 'higher' : 'typical') as 'lower' | 'typical' | 'higher';

export function ReportCard({ title, Icon, aside, children, style }: { title: string; Icon?: LucideIcon; aside?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.card, style]}>
      <View style={s.cardHead}>
        {Icon ? <View style={s.cardIcon}><Icon size={16} color={colors.accent} /></View> : null}
        <T accessibilityRole="header" style={s.cardTitle}>{title}</T>
        {aside}
      </View>
      {children}
    </View>
  );
}

function ScaleRow({ lang, scale }: { lang: Lang; scale: LearningProfileScale }) {
  const chip = BAND_CHIP[scale.band];
  return (
    <View style={s.scale}>
      <View style={s.row}>
        <T style={s.scaleTitle}>{scale.title}</T>
        <View style={[s.band, { backgroundColor: chip.bg }, chip.border ? { borderWidth: 1, borderColor: chip.border } : null]}>
          <T style={[s.bandText, { color: chip.fg }]}>{tr(lang, bandKey(scale.band))}</T>
        </View>
      </View>
      <View style={s.track} accessibilityRole="image" accessibilityLabel={`${scale.title}: ${tr(lang, bandKey(scale.band))}`}>
        <View style={s.middle} />
        <View style={[s.mark, { left: `${Math.min(97, Math.max(3, scale.score))}%` }]} />
      </View>
      <T style={s.scaleText}>{scale.text}</T>
    </View>
  );
}

export function ScaleGroup({ lang, title, scales, Icon }: { lang: Lang; title: string; scales: LearningProfileScale[]; Icon: LucideIcon }) {
  return (
    <ReportCard title={title} Icon={Icon}>
      {scales.map((sc, i) => <View key={sc.id} style={i > 0 && s.divider}><ScaleRow lang={lang} scale={sc} /></View>)}
      <T style={s.note}>{tr(lang, 'scaleNote')}</T>
    </ReportCard>
  );
}

/** RIASEC interests as one-colour bars; the top three are solid and show their reading, others show it when tapped. */
export function InterestChart({ lang, interests }: { lang: Lang; interests: NonNullable<LearningProfileReport['interests']> }) {
  const [open, setOpen] = useState<string | null>(null);
  const topThree = new Set(interests.types.slice(0, 3).map((t) => t.type));
  return (
    <ReportCard title={tr(lang, 'interests')} Icon={Compass}
      aside={interests.differentiated ? <View style={s.code}><T style={s.codeText}>{interests.code}</T></View> : undefined}>
      {!interests.differentiated ? <T style={[s.scaleText, s.mb]}>{tr(lang, 'interestsBroad')}</T> : null}
      <View style={s.gap10}>
        {interests.types.map((t) => {
          const top = interests.differentiated && topThree.has(t.type);
          return (
            <Pressable key={t.type} onPress={() => setOpen((o) => (o === t.type ? null : t.type))} accessibilityRole="button" accessibilityState={{ expanded: top || open === t.type }}>
              <View style={s.row}>
                <T style={[s.interestTitle, !top && { color: '#161b3bb3' }]}>{t.title}</T>
                <T variant="small" style={s.score}>{t.score}</T>
              </View>
              <View style={s.bar}><View style={[s.barFill, { width: `${Math.max(3, t.score)}%`, backgroundColor: top ? colors.accent : '#202b6f40' }]} /></View>
              {top || open === t.type ? <T style={[s.scaleText, s.mt4]}>{t.text}</T> : null}
            </Pressable>
          );
        })}
      </View>
    </ReportCard>
  );
}

export function ReasoningCard({ lang, reasoning }: { lang: Lang; reasoning: NonNullable<LearningProfileReport['reasoning']> }) {
  return (
    <ReportCard title={tr(lang, 'reasoning')} Icon={Puzzle} aside={<T style={s.solved}>{tr(lang, 'solved', { c: reasoning.correct, t: reasoning.total })}</T>}>
      <T style={s.scaleText}>{reasoning.text}</T>
      <View style={s.skills}>
        {reasoning.skills.map((sk) => (
          <View key={sk.skill} style={s.skill}>
            <T style={s.skillTitle}>{sk.title}</T>
            <View style={s.pips} accessibilityRole="image" accessibilityLabel={`${sk.correct}/${sk.total}`}>
              {Array.from({ length: sk.total }, (_, i) => <View key={i} style={[s.pip, { backgroundColor: i < sk.correct ? colors.ledger : colors.border }]} />)}
            </View>
          </View>
        ))}
      </View>
    </ReportCard>
  );
}

export function AdaptList({ lang, adapt }: { lang: Lang; adapt: LearningProfileReport['adapt'] }) {
  if (!adapt.length) return null;
  return (
    <ReportCard title={tr(lang, 'howWeAdapt')} Icon={Sparkles} style={s.adaptCard}>
      <View style={s.gap8}>
        {adapt.map((a) => (
          <View key={a.key} style={s.adapt}>
            <View style={s.tick}><Check size={12} color={colors.white} strokeWidth={3} /></View>
            <T style={s.adaptText}>{a.text}</T>
          </View>
        ))}
      </View>
    </ReportCard>
  );
}

/** One first-look insight with "does this sound like you?" chips; each tap saves the student's view. */
export function FitQuestion({ lang, scale, options }: { lang: Lang; scale: LearningProfileScale; options: string[] }) {
  const [fit, setFit] = useState<number | null>(scale.fit);
  const [busy, setBusy] = useState(false);
  const chip = BAND_CHIP[scale.band];
  const choose = async (v: number) => {
    setFit(v); setBusy(true);
    try { await saveLearningProfileFeedback({ insight: scale.id, fit: v }); } catch { setFit(scale.fit); } finally { setBusy(false); }
  };
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Brain size={16} color={colors.accent} />
        <T style={s.scaleTitle}>{scale.title}</T>
        <View style={[s.band, { backgroundColor: chip.bg }, chip.border ? { borderWidth: 1, borderColor: chip.border } : null]}>
          <T style={[s.bandText, { color: chip.fg }]}>{tr(lang, bandKey(scale.band))}</T>
        </View>
      </View>
      <T style={s.scaleText}>{scale.text}</T>
      <T style={s.note}>{tr(lang, 'soundsLikeYou')}</T>
      <View style={s.fits} accessibilityRole="radiogroup" accessibilityLabel={tr(lang, 'soundsLikeYou')}>
        {options.map((o, i) => (
          <Pressable key={i} accessibilityRole="radio" accessibilityState={{ checked: fit === i, disabled: busy }} disabled={busy} onPress={() => void choose(i)}
            style={[s.fit, fit === i && s.fitOn]}>
            <T style={[s.fitText, fit === i && { color: colors.primaryForeground }]}>{o}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Locked({ lang }: { lang: Lang }) {
  return (
    <View style={s.locked}>
      <Lock size={16} color={colors.mutedForeground} /><Puzzle size={16} color={colors.mutedForeground} />
      <T variant="small" style={s.flex}>{tr(lang, 'partTwoPending')}</T>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mb: { marginBottom: space.md },
  mt4: { marginTop: 4 },
  gap8: { gap: space.sm },
  gap10: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 4 },
  cardIcon: { width: 28, height: 28, borderRadius: radius.sm, backgroundColor: '#e5532e1a', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 16, color: colors.primary },
  scale: { paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: '#e0d9cc99' },
  scaleTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  band: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  bandText: { fontFamily: fonts.black, fontSize: 11, lineHeight: 15 },
  track: { height: 8, marginTop: 6, borderRadius: radius.full, backgroundColor: colors.secondary, justifyContent: 'center' },
  middle: { position: 'absolute', left: '37.5%', width: '25%', top: 0, bottom: 0, backgroundColor: '#e0d9ccb3' },
  mark: { position: 'absolute', width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.primary, elevation: 2 },
  scaleText: { marginTop: 6, fontSize: 13, lineHeight: 18, color: '#161b3bbf' },
  note: { marginTop: 4, fontSize: 11, lineHeight: 15, color: colors.mutedForeground },
  code: { borderRadius: 6, backgroundColor: colors.primary, paddingHorizontal: 8, paddingVertical: 2 },
  codeText: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 2, fontWeight: '700', color: colors.primaryForeground },
  interestTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  score: { fontSize: 12 },
  bar: { height: 10, marginTop: 4, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.full },
  solved: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  skill: { flexBasis: '47%', flexGrow: 1, borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.md, paddingVertical: space.sm },
  skillTitle: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.primary },
  pips: { flexDirection: 'row', gap: 4, marginTop: 6 },
  pip: { flex: 1, height: 6, borderRadius: 3 },
  adaptCard: { backgroundColor: '#e4f2f173' },
  adapt: { flexDirection: 'row', gap: 10 },
  tick: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  adaptText: { flex: 1, fontSize: 14, lineHeight: 21 },
  fits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fit: { minHeight: 36, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 10 },
  fitOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  fitText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  locked: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: '#ffffff99', borderRadius: radius.lg, padding: space.lg },
});
