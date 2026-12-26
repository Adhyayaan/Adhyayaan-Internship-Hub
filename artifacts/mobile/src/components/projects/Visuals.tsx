import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { Check, FileCheck2 } from 'lucide-react-native';
import type { ProjectStage, RubricCriterion } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';

// Port of components/projects/project-visuals.tsx. The desk drawing is left out: the web hides it below md too.

const stageLabels = ['Read brief', 'Submit work', 'AI feedback', 'Guide review'];

export function ProjectStages({ title, stages }: { title: string | null; stages: ProjectStage[] }) {
  return (
    <View accessibilityLabel={title ? `Progress of ${title}` : 'Project progress'} style={s.stagesWrap}>
      {title ? <T variant="small" numberOfLines={1}>Your current project: <T variant="small" style={s.bold}>{title}</T></T> : null}
      <View style={s.stageGrid}>
        {stages.map((stage, i) => (
          <View key={stageLabels[i]} style={[s.stage, stage.state === 'done' ? s.stageDone : stage.state === 'active' ? s.stageActive : null]}
            accessibilityLabel={`${stage.state === 'done' ? 'Done' : stage.state === 'active' ? 'Current' : 'Not started'}: ${stageLabels[i]}, ${stage.note}`}>
            <View style={[s.dot, stage.state === 'done' ? s.dotDone : stage.state === 'active' ? s.dotActive : s.dotPending]}>
              {stage.state === 'done' ? <Check size={16} color={colors.white} strokeWidth={3} /> : stage.state === 'active' ? <View style={s.dotInner} /> : null}
            </View>
            <View style={s.flex}>
              <T numberOfLines={1} style={[s.stageLabel, stage.state === 'active' && { color: colors.accent }]}>{stageLabels[i]}</T>
              <T numberOfLines={1} variant="small" style={s.tiny}>{stage.note}</T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const badgeTone = [['PDF', colors.accent], ['ZIP', colors.primary], ['DOC', colors.ledger], ['IMG', colors.turmeric]] as const;

export function FileTypeBadges() {
  return (
    <View style={s.badges} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {badgeTone.map(([type, tone]) => (
        <View key={type} style={s.badge}>
          <FileCheck2 size={12} color={tone} strokeWidth={2} />
          <T style={[s.badgeText, { color: tone }]}>{type}</T>
        </View>
      ))}
    </View>
  );
}

/** Checked with the data-viz palette validator against the card surface (light mode). */
const rubricColours = ['#3b4bb0', '#e5532e', '#00908a', '#c98a0c', '#8d5bb8', '#c44569'];

export function RubricDonut({ criteria }: { criteria: RubricCriterion[] }) {
  const total = criteria.reduce((sum, c) => sum + c.marks, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  const gap = criteria.length > 1 ? 2.5 : 0;
  let offset = 0;
  return (
    <View style={s.donutRow}>
      <Svg width={112} height={112} viewBox="0 0 112 112" accessibilityLabel={`Rubric marks: ${criteria.map((x) => `${x.criterion} ${x.marks}`).join(', ')}. Total ${total}.`}>
        <Circle cx="56" cy="56" r={r} fill="none" stroke={colors.secondary} strokeWidth="16" />
        {criteria.map((x, i) => {
          const length = (x.marks / total) * c;
          const arc = <Circle key={x.criterion + i} cx="56" cy="56" r={r} fill="none" stroke={rubricColours[i % rubricColours.length]} strokeWidth="16"
            strokeDasharray={`${Math.max(0, length - gap)} ${c}`} strokeDashoffset={-offset} rotation={-90} origin="56, 56" />;
          offset += length;
          return arc;
        })}
        <SvgText x="56" y="62" textAnchor="middle" fill={colors.primary} fontSize="18" fontFamily={fonts.bold}>{total}</SvgText>
      </Svg>
      <View style={s.legend}>
        {criteria.map((x, i) => (
          <View key={x.criterion + i} style={s.legendRow}>
            <View style={[s.swatch, { backgroundColor: rubricColours[i % rubricColours.length] }]} />
            <T variant="small" style={[s.flex, { color: colors.foreground }]}>{x.criterion}</T>
            <T variant="small" style={s.bold}>{x.marks}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

export function HoursTrack({ logged, target }: { logged: number; target: number }) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (logged / target) * 100)) : 0;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(target * f));
  return (
    <View style={s.track} accessibilityRole="image" accessibilityLabel={`${logged} of ${target} hours logged`}>
      <View style={s.trackLabelRow}>
        <T style={[s.trackLabel, { left: `${Math.max(4, Math.min(92, pct))}%` }]}>{logged}h</T>
      </View>
      <View style={s.bar}>
        <View style={[s.barFill, { width: `${pct}%` }]} />
        {ticks.slice(1, -1).map((t) => <View key={t} style={[s.tick, { left: `${(t / target) * 100}%` }]} />)}
        <View style={[s.knob, { left: `${pct}%` }]} />
      </View>
      <View style={s.ticks}>{ticks.map((t, i) => <T key={i} variant="small" style={s.tiny}>{t}h</T>)}</View>
    </View>
  );
}

export function ReadinessRing({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={64} height={64} viewBox="0 0 64 64" accessibilityLabel={`${done} of ${total} checks done`}>
      <Circle cx="32" cy="32" r={r} fill="none" stroke={colors.border} strokeWidth="6" />
      {pct > 0 && <Circle cx="32" cy="32" r={r} fill="none" stroke={pct === 100 ? colors.ledger : colors.accent} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`} rotation={-90} origin="32, 32" />}
      <SvgText x="32" y="37" textAnchor="middle" fill={colors.primary} fontSize="14" fontFamily={fonts.bold}>{`${pct}%`}</SvgText>
    </Svg>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  tiny: { fontSize: 11, lineHeight: 15 },
  stagesWrap: { gap: space.sm },
  stageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stage: {
    flexBasis: '47%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 10,
  },
  stageDone: { borderColor: '#2c6d6a40', backgroundColor: '#2c6d6a12' },
  stageActive: { borderColor: '#e5532e73', backgroundColor: '#e5532e12' },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.ledger },
  dotActive: { backgroundColor: '#e5532e26' },
  dotPending: { borderWidth: 2, borderColor: colors.border },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  stageLabel: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.primary },
  badges: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  badge: {
    width: 28, height: 36, borderRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
    alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, paddingBottom: 3,
  },
  badgeText: { fontFamily: fonts.black, fontSize: 8, lineHeight: 9 },
  donutRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.lg },
  legend: { flex: 1, minWidth: 160, gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  swatch: { width: 12, height: 12, borderRadius: 3, marginTop: 4 },
  track: { paddingTop: 4 },
  trackLabelRow: { height: 20 },
  trackLabel: { position: 'absolute', transform: [{ translateX: -12 }], fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.primary },
  bar: { height: 8, borderRadius: radius.full, backgroundColor: colors.secondary, justifyContent: 'center' },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: radius.full, backgroundColor: colors.primary },
  tick: { position: 'absolute', width: 1, height: 12, backgroundColor: colors.border },
  knob: { position: 'absolute', width: 16, height: 16, marginLeft: -8, borderRadius: 8, borderWidth: 3, borderColor: colors.card, backgroundColor: colors.primary },
  ticks: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
});
