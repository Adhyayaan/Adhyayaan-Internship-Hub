import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Text as SvgText, TSpan } from 'react-native-svg';
import { Brain, Layers, Mountain, Sprout, Workflow, type LucideIcon } from 'lucide-react-native';
import { DIFF, SKILLS, solutionBlocks, type LevelStats } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';

// Port of components/practice/visuals.tsx and the small parts of pages/practice.tsx. The concept map is left
// out: the web hides it below the sm breakpoint, which is every phone.

const LEVEL: Record<string, { l: string; bn: string; Icon: LucideIcon; bg: string; fg: string }> = {
  understand: { l: 'Understand', bn: 'বোঝা', Icon: Brain, bg: 'rgba(32,43,111,0.1)', fg: colors.primary },
  apply: { l: 'Apply', bn: 'প্রয়োগ', Icon: Workflow, bg: 'rgba(229,83,46,0.1)', fg: colors.accent },
  analyze: { l: 'Analyse', bn: 'বিশ্লেষণ', Icon: Layers, bg: 'rgba(55,129,114,0.12)', fg: '#2e6b60' },
};

export function LevelTag({ level }: { level: string }) {
  const L = LEVEL[level] ?? { l: level, bn: '', Icon: Brain, bg: colors.secondary, fg: colors.foreground };
  return (
    <View style={[s.tag, { backgroundColor: L.bg }]}>
      <L.Icon size={14} color={L.fg} />
      <T style={[s.tagText, { color: L.fg }]}>{L.l}{L.bn ? <T style={[s.tagText, { color: L.fg, opacity: 0.7 }]}> · {L.bn}</T> : null}</T>
    </View>
  );
}

export function DiffDots({ n }: { n: number }) {
  return (
    <View style={s.row} accessibilityLabel={`Difficulty ${n} of 3`}>
      {[1, 2, 3].map((i) => <View key={i} style={[s.diffDot, { backgroundColor: i <= n ? colors.accent : colors.border }]} />)}
      <T variant="small" style={s.diffText}>{DIFF[n] ?? n}</T>
    </View>
  );
}

export function QuestionMeta({ n, level, difficulty, concept, tone = 'navy' }: { n: number; level: string; difficulty: number; concept: string; tone?: 'navy' | 'correct' | 'wrong' }) {
  const bg = { navy: colors.primary, correct: colors.ledger, wrong: colors.destructive }[tone];
  return (
    <View style={s.meta}>
      <View style={[s.qNo, { backgroundColor: bg }]}><T style={s.qNoText}>{n}</T></View>
      <View style={s.metaRule} />
      <View style={s.pill}><T style={s.pillText}><T style={[s.pillText, s.bold]}>Level:</T> {DIFF[difficulty] ?? difficulty}</T></View>
      <LevelTag level={level} />
      <View style={s.pill}><T style={s.pillText}>{concept}</T></View>
    </View>
  );
}

/** A worked solution: list lines become bullets; a closing line after a list is the conclusion. */
export function Solution({ text }: { text: string }) {
  const blocks = solutionBlocks(text);
  const hasList = blocks.some((b) => b.kind === 'list');
  return (
    <View style={s.solution}>
      {blocks.map((b, i) => b.kind === 'list'
        ? <View key={i} style={s.list}>{b.items.map((item, j) => <View key={j} style={s.li}><T style={s.bullet}>•</T><T style={[s.solText, s.flex]}>{item}</T></View>)}</View>
        : <T key={i} style={[s.solText, hasList && i === blocks.length - 1 && s.conclusion]}>{b.text}</T>)}
    </View>
  );
}

const LEVELS = [
  { n: 1, name: 'Foundation', what: 'Short examples with guided reasoning', Icon: Sprout },
  { n: 2, name: 'Intermediate', what: 'Use ideas in new situations', Icon: Workflow },
  { n: 3, name: 'Advanced', what: 'Analyse evidence and trade-offs', Icon: Mountain },
];

export function LevelPath({ value, suggested, disabled, onChange }: { value: number | null; suggested: number | undefined; disabled: boolean; onChange: (level: number) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Choose a practice level" style={s.levels}>
      {LEVELS.map((level) => {
        const on = value === level.n;
        return (
          <Pressable key={level.n} accessibilityRole="radio" accessibilityState={{ selected: on, disabled }} disabled={disabled} onPress={() => onChange(level.n)} style={[s.level, on && s.levelOn]}>
            <View style={[s.levelIcon, on && s.levelIconOn]}><level.Icon size={18} strokeWidth={1.9} color={on ? colors.primaryForeground : colors.mutedForeground} /></View>
            <View style={s.flex}>
              <T style={s.levelName}>{level.name}</T>
              <T variant="small" style={s.tiny}>{level.what}</T>
              {suggested === level.n ? <T style={s.suggested}>Suggested</T> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A ring gauge for a 0–100 value, with the number in the middle. */
export function ScoreRing({ value, label, size = 112 }: { value: number | null; label: string; size?: number }) {
  const r = 42, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={value === null ? `${label}: no score yet` : `${label}: ${Math.round(v)}%`}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={r} fill="none" stroke={colors.secondary} strokeWidth={8} />
        {value !== null && v > 0 ? <Circle cx={50} cy={50} r={r} fill="none" stroke={colors.primary} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 50 50)" /> : null}
      </Svg>
      <View style={s.ringCenter}>
        <T style={s.ringValue}>{value === null ? '—' : `${Math.round(v)}%`}</T>
        <T style={s.ringLabel}>{label}</T>
      </View>
    </View>
  );
}

/** The small score ring on a history row. */
export function AttemptRing({ score, total }: { score: number; total: number }) {
  const pct = (score / total) * 100;
  const stroke = pct >= 80 ? colors.ledger : pct <= 40 ? colors.accent : colors.primary;
  return (
    <View style={s.attemptRing}>
      <Svg width={52} height={52} viewBox="0 0 36 36" style={StyleSheet.absoluteFill}>
        <Circle cx={18} cy={18} r={15.5} fill="none" stroke={colors.secondary} strokeWidth={3} />
        {pct > 0 ? <Circle cx={18} cy={18} r={15.5} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} transform="rotate(-90 18 18)" /> : null}
      </Svg>
      <T style={s.attemptScore}>{score}<T style={s.attemptTotal}>/{total}</T></T>
    </View>
  );
}

/** A three-axis radar of accuracy by question type. With no data it shows a dashed outline. */
export function SkillRadar({ stats }: { stats: LevelStats }) {
  const S = 220, cx = S / 2, cy = S / 2 + 8, R = 78;
  const point = (i: number, f: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f] as const; };
  const has = SKILLS.some((k) => stats[k.key]?.t);
  const values = SKILLS.map((k) => (stats[k.key]?.t ? stats[k.key]!.c / stats[k.key]!.t : 0));
  const poly = (f: (i: number) => number) => SKILLS.map((_, i) => point(i, f(i)).join(',')).join(' ');
  const desc = has ? SKILLS.map((k, i) => `${k.label} ${Math.round(values[i]! * 100)}%`).join(', ') : 'No answers yet';
  return (
    <View style={s.radar} accessibilityRole="image" accessibilityLabel={`Accuracy by question type: ${desc}`}>
      <Svg width="100%" height="100%" viewBox={`-28 0 ${S + 56} ${S}`}>
        {[1 / 3, 2 / 3, 1].map((f) => <Polygon key={f} points={poly(() => f)} fill="none" stroke={colors.border} strokeWidth={1} />)}
        {SKILLS.map((_, i) => { const [x, y] = point(i, 1); return <Line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={colors.border} strokeWidth={1} />; })}
        {has ? (
          <G>
            <Polygon points={poly((i) => Math.max(0.06, values[i]!))} fill={colors.primary} fillOpacity={0.12} stroke={colors.primary} strokeWidth={2} strokeLinejoin="round" />
            {SKILLS.map((_, i) => { const [x, y] = point(i, Math.max(0.06, values[i]!)); return <Circle key={i} cx={x} cy={y} r={4} fill={colors.primary} stroke={colors.card} strokeWidth={2} />; })}
          </G>
        ) : <Polygon points={poly(() => 0.55)} fill={colors.primary} fillOpacity={0.04} stroke={colors.primary} strokeOpacity={0.35} strokeWidth={1.5} strokeDasharray="4 4" />}
        {SKILLS.map((k, i) => {
          const [x, y] = point(i, 1.22);
          return (
            <SvgText key={k.key} x={x} y={y + 4} textAnchor="middle" fill={colors.primary} fontSize={11} fontFamily={fonts.bold}>
              {k.label}{has ? <TSpan dx={4} fill={colors.mutedForeground}>{`${Math.round(values[i]! * 100)}%`}</TSpan> : null}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

/** Scores of the last sets, oldest to newest. */
export function ScoreTrend({ percentages }: { percentages: number[] }) {
  if (percentages.length < 2) return null;
  const W = 260, H = 80, pad = 8, step = (W - pad * 2) / (percentages.length - 1);
  const pts = percentages.map((p, i) => [pad + i * step, H - pad - (p / 100) * (H - pad * 2)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  return (
    <View accessibilityRole="image" accessibilityLabel={`Scores of your last ${percentages.length} sets, oldest first: ${percentages.map((p) => `${Math.round(p)}%`).join(', ')}`}>
      <Svg width="100%" height={80} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0, 0.5, 1].map((f) => <Line key={f} x1={0} x2={W} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)} stroke={colors.border} strokeDasharray={f === 1 ? undefined : '3 5'} vectorEffect="non-scaling-stroke" />)}
        <Path d={`${d}L${pts[pts.length - 1]![0]},${H - pad}L${pad},${H - pad}Z`} fill={colors.ledger} opacity={0.1} />
        <Path d={d} fill="none" stroke={colors.ledger} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bold: { fontFamily: fonts.bold },
  tiny: { fontSize: 12, lineHeight: 17 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  diffDot: { width: 8, height: 8, borderRadius: 4 },
  diffText: { fontSize: 12, marginLeft: 4 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  qNo: { minWidth: 32, height: 32, borderRadius: 6, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  qNoText: { color: colors.primaryForeground, fontFamily: fonts.bold, fontSize: 14 },
  metaRule: { width: 1, height: 28, backgroundColor: colors.border, marginHorizontal: 4 },
  pill: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2, flexShrink: 1 },
  pillText: { fontSize: 12, lineHeight: 18 },
  solution: { gap: 10 },
  list: { gap: 6, paddingLeft: 4 },
  li: { flexDirection: 'row', gap: 8 },
  bullet: { color: colors.primary, opacity: 0.6, fontSize: 15, lineHeight: 25 },
  solText: { fontSize: 15, lineHeight: 25, color: colors.foreground },
  conclusion: { fontFamily: fonts.bold, color: colors.primary },
  levels: { gap: space.md },
  level: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 12 },
  levelOn: { borderColor: colors.primary, backgroundColor: 'rgba(32,43,111,0.04)' },
  levelIcon: { width: 40, height: 40, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  levelIconOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  levelName: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.primary },
  suggested: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 17, color: colors.accent },
  ringCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontFamily: fonts.black, fontSize: 26, lineHeight: 28, color: colors.primary },
  ringLabel: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, color: colors.mutedForeground, marginTop: 2 },
  attemptRing: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  attemptScore: { fontFamily: fonts.black, fontSize: 16, lineHeight: 20, color: colors.primary },
  attemptTotal: { fontFamily: fonts.bold, fontSize: 10, color: colors.mutedForeground },
  radar: { width: 260, height: 207, maxWidth: '100%', alignSelf: 'center' },
});
