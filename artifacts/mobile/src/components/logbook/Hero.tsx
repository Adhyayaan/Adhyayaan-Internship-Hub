import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { fonts } from '../../theme';
import { T } from '../../ui/Text';
import { journalHours } from '../../shared';

// Port of LearningJournalHero (components/logbook/hero.tsx). Totals come from the learner's full log list.
export type JournalTotals = { hours: number; entries: number; activeDays: number };
const LJ = { bg: '#20245E', gold: '#FFCE70', sub: '#D2D5EB', meta: '#C9CDE6' };

export function LearningJournalHero({ totals, loading }: { totals: JournalTotals | null; loading: boolean }) {
  const items = totals ? [
    { k: 'hours', value: `${journalHours(totals.hours)}h`, label: 'Hours logged' },
    { k: 'entries', value: String(totals.entries), label: totals.entries === 1 ? 'Journal entry' : 'Journal entries' },
    { k: 'days', value: String(totals.activeDays), label: totals.activeDays === 1 ? 'Active day' : 'Active days' },
  ] : [];
  return (
    <View style={s.wrap}>
      {/* The title gets the full width below the art row, as the web does on narrow screens (Explore hero likewise). */}
      <View style={s.row}>
        <T style={[s.eyebrow, { flex: 1 }]}>Your practical learning journey</T>
        <View style={s.art}><Notebook /></View>
      </View>
      <T style={s.title}>Every experience <T style={[s.title, { color: LJ.gold }]}>counts.</T></T>
      <T style={s.sub}>Capture what you did. Reflect on what you learned.</T>
      {(loading || totals) && (
        <View style={s.metrics} accessibilityLabel={loading ? 'Loading your totals' : undefined}>
          {(loading ? [{ k: 'a', value: '–', label: ' ' }, { k: 'b', value: '–', label: ' ' }, { k: 'c', value: '–', label: ' ' }] : items).map((m, i) => (
            <View key={m.k} style={[s.metric, i > 0 && s.metricRule]}>
              <T style={s.num}>{m.value}</T>
              <T style={s.metricLabel}>{m.label}</T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;
function scribble(x: number, y: number, width: number) {
  let d = `M${x} ${y}`;
  for (let i = 0, cx = x; cx < x + width; i++, cx += 7) d += ` q2.2 ${i % 3 === 1 ? -6 : -4.2} 4.2 -0.6 q1.4 2.6 2.8 0.6`;
  return d;
}
const CX = 146;
const CY = 108;

// shortcut: the web floats the notebook and animates the pencil writing; drawn still here.
function Notebook() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 290 216">
      <Defs>
        <RadialGradient id="ljglow">
          <Stop offset="0" stopColor={LJ.gold} stopOpacity={0.2} />
          <Stop offset="0.6" stopColor={LJ.gold} stopOpacity={0.05} />
          <Stop offset="1" stopColor={LJ.gold} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={CX} cy={CY} r="104" fill="url(#ljglow)" />
      <Circle cx={CX} cy={CY} r="70" fill="none" stroke="#8793CF" strokeOpacity={0.36} strokeWidth="1" />
      <Circle cx={CX} cy={CY} r="92" fill="none" stroke="#8793CF" strokeOpacity={0.26} strokeWidth="1" strokeDasharray="2 5" />
      <G transform={`rotate(-14 ${CX} ${CY})`}>
        <Ellipse cx={CX} cy={CY} rx="122" ry="36" fill="none" stroke="#8793CF" strokeOpacity={0.55} strokeWidth="1.1" />
        <Circle cx={CX - 115} cy={CY - 12} r="6" fill="#8FA2EE" stroke={LJ.bg} strokeWidth="2" />
        <Circle cx={CX + 110} cy={CY + 15} r="4.2" fill="#F08E5D" stroke={LJ.bg} strokeWidth="2" />
      </G>
      <G transform={`rotate(26 ${CX} ${CY})`}>
        <Ellipse cx={CX} cy={CY} rx="100" ry="58" fill="none" stroke="#8793CF" strokeOpacity={0.4} strokeWidth="1" strokeDasharray="3 6" />
        <Circle cx={CX + 40} cy={CY + 53} r="3.8" fill="#B7C4FF" stroke={LJ.bg} strokeWidth="2" />
      </G>
      <Path d={sparkle(238, 30, 6.5)} fill={LJ.gold} />
      <Path d={sparkle(40, 176, 4.6)} fill={LJ.gold} />
      <Path d={sparkle(56, 38, 3.8)} fill={LJ.gold} />
      <Ellipse cx={CX} cy={CY + 76} rx="54" ry="4" fill="#0B0E33" opacity={0.32} />
      <G transform={`rotate(-7 ${CX} ${CY})`}>
        <Rect x="100" y="46" width="112" height="136" rx="8" fill="#6575BA" />
        <Rect x="97" y="43" width="112" height="136" rx="7" fill="#F2D9A6" />
        <Rect x="94" y="40" width="112" height="136" rx="7" fill="#FFEDCA" />
        <Rect x="94" y="40" width="15" height="136" rx="7" fill="#6575BA" />
        <Rect x="102" y="40" width="7" height="136" fill="#6575BA" />
        {[56, 78, 100, 122, 144, 166].map((y) => <Circle key={y} cx="101.5" cy={y - 4} r="2.2" fill={LJ.bg} fillOpacity={0.55} />)}
        {[94, 112, 130, 148].map((y) => <Line key={y} x1="120" x2="196" y1={y + 4} y2={y + 4} stroke="#E3C98F" strokeWidth=".8" />)}
        <Rect x="120" y="54" width="50" height="14" rx="3.5" fill={LJ.gold} />
        <Rect x="126" y="59.5" width="26" height="3" rx="1.5" fill={LJ.bg} fillOpacity={0.35} />
        <Path d="M186 34h10v26l-5-4.5-5 4.5z" fill="#E36A42" />
        <Path d={scribble(122, 94, 66)} fill="none" stroke={LJ.bg} strokeOpacity={0.72} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={scribble(122, 112, 56)} fill="none" stroke={LJ.bg} strokeOpacity={0.72} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={scribble(122, 130, 38)} fill="none" stroke="#34796A" strokeOpacity={0.85} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <G transform="translate(122 94) rotate(-48)">
          <Path d="M0 0L13 -4.6V4.6Z" fill="#F6CF96" />
          <Path d="M0 0L4.4 -1.6V1.6Z" fill={LJ.bg} />
          <Rect x="13" y="-4.6" width="54" height="9.2" fill="#E36A42" />
          <Rect x="13" y="-4.6" width="54" height="3" fill="#F08E5D" />
          <Rect x="67" y="-4.9" width="7" height="9.8" fill="#B7C4FF" />
          <Rect x="74" y="-4.6" width="8" height="9.2" rx="2.4" fill="#F08E5D" />
        </G>
      </G>
    </Svg>
  );
}

/** Small static notebook for the empty state. */
export function NotebookMark({ size = 64 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx="32" cy="32" r="30" fill="#E9EBF7" />
      <G transform="rotate(-7 32 32)">
        <Rect x="21" y="16" width="28" height="36" rx="3" fill="#6575BA" />
        <Rect x="19" y="14" width="28" height="36" rx="3" fill="#FFEDCA" />
        <Rect x="19" y="14" width="5" height="36" rx="2" fill="#6575BA" />
        <Rect x="28" y="19" width="13" height="4" rx="1.2" fill={LJ.gold} />
        <Path d="M28 29h13M28 34h11M28 39h7" stroke={LJ.bg} strokeOpacity={0.45} strokeWidth="1.4" strokeLinecap="round" />
        <Path d="M40 12h4v8l-2-1.6-2 1.6z" fill="#E36A42" />
      </G>
    </Svg>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: LJ.bg, borderRadius: 20, padding: 20, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 17, letterSpacing: 1.8, textTransform: 'uppercase', color: LJ.gold, marginBottom: 6 },
  title: { fontFamily: fonts.black, fontSize: 28, lineHeight: 33, color: '#fff' },
  art: { width: 120, height: 92 },
  sub: { fontSize: 15, lineHeight: 22, color: LJ.sub },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, marginTop: 4 },
  metric: { paddingRight: 16 },
  metricRule: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.15)', paddingLeft: 16 },
  num: { fontFamily: fonts.black, fontSize: 28, lineHeight: 32, color: LJ.gold },
  metricLabel: { fontSize: 12, lineHeight: 16, color: LJ.meta, marginTop: 4 },
});
