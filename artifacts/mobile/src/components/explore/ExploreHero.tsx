import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Info } from 'lucide-react-native';
import { fonts } from '../../theme';
import { T } from '../../ui/Text';

// Port of ExploreHero (components/explore/hero.tsx). Counts come from the screen's queries; nothing is invented.
const XH = { bg: '#20245E', gold: '#FFCE70', sub: '#D2D5EB', meta: '#C9CDE6', ring: '#8793CF' };

export function ExploreHero({ internships, disciplines, enrolled, loading, unavailable }: {
  internships: number; disciplines: number; enrolled?: number; loading: boolean; unavailable: boolean;
}) {
  const metrics = [
    { label: 'Internships', value: internships },
    { label: 'Disciplines', value: disciplines },
    ...(enrolled !== undefined ? [{ label: 'Enrolled', value: enrolled, gold: true }] : []),
  ];
  const hidden = unavailable || (!loading && internships === 0);
  // As on the web's narrow layout: the eyebrow shares the first row with the compass, and the title gets the full width.
  const { width } = useWindowDimensions();
  const art = Math.min(118, Math.max(88, (width - 72) * 0.3));
  return (
    <View style={s.wrap}>
      <View style={s.row}>
        <T style={s.eyebrow}>Your next chapter starts here</T>
        <View style={{ width: art, height: art * (236 / 260) }}><Compass /></View>
      </View>
      <View>
        <T style={s.title}>Discover your</T>
        <T style={[s.title, { color: XH.gold }]}>next possibility.</T>
      </View>
      <T style={s.sub}>Explore practical experiences. Build skills. Find your direction.</T>
      {!hidden && (
        <View style={s.metrics} accessibilityLabel={loading ? 'Loading counts' : undefined}>
          {metrics.map((m, i) => (
            <View key={m.label} style={[s.metric, i > 0 && s.metricRule]}>
              <T style={[s.num, m.gold && { color: XH.gold }]}>{loading ? '–' : m.value}</T>
              <T style={s.metricLabel}>{m.label}</T>
            </View>
          ))}
        </View>
      )}
      <View style={s.note}>
        <Info size={14} color={XH.meta} strokeWidth={1.8} style={{ marginTop: 3 }} />
        <T style={s.noteText}>Every internship is a planning blueprint drawn from source workbooks. Fees shown are indicative programme fees; enrolling here is a free learning preview.</T>
      </View>
    </View>
  );
}

const sparkle = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;
const CX = 130;
const CY = 118;
const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

// shortcut: the web's orbits and float animate; drawn still here. Add Reanimated if motion is wanted.
function Compass() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 260 236">
      <Defs>
        <RadialGradient id="xhglow">
          <Stop offset="0" stopColor={XH.gold} stopOpacity={0.24} />
          <Stop offset="0.55" stopColor={XH.gold} stopOpacity={0.07} />
          <Stop offset="1" stopColor={XH.gold} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={CX} cy={CY} r="104" fill="url(#xhglow)" />
      <Circle cx={CX} cy={CY} r="64" fill="none" stroke={XH.ring} strokeOpacity={0.42} strokeWidth="1" />
      <Circle cx={CX} cy={CY} r="86" fill="none" stroke={XH.ring} strokeOpacity={0.3} strokeWidth="1" strokeDasharray="2 5" />
      <G transform={`rotate(-16 ${CX} ${CY})`}>
        <Ellipse cx={CX} cy={CY} rx="112" ry="38" fill="none" stroke={XH.ring} strokeOpacity={0.62} strokeWidth="1.1" />
        <Circle cx={CX - 105} cy={CY - 13} r="6.5" fill="#8FA2EE" stroke={XH.bg} strokeWidth="2" />
        <Circle cx={CX + 97} cy={CY + 19} r="4.5" fill="#F08E5D" stroke={XH.bg} strokeWidth="2" />
      </G>
      <G transform={`rotate(32 ${CX} ${CY})`}>
        <Ellipse cx={CX} cy={CY} rx="96" ry="54" fill="none" stroke={XH.ring} strokeOpacity={0.46} strokeWidth="1" strokeDasharray="3 6" />
        <Circle cx={CX - 33} cy={CY + 51} r="4" fill="#B7C4FF" stroke={XH.bg} strokeWidth="2" />
        <Rect x={CX + 79.5} y={CY - 30.5} width="7" height="7" rx="1.2" fill="#B7C4FF" fillOpacity={0.85} transform={`rotate(45 ${CX + 83} ${CY - 27})`} />
        <Circle cx={CX - 62} cy={CY - 41} r="3" fill="none" stroke="#F08E5D" strokeWidth="1.4" />
      </G>
      <Path d={sparkle(216, 40, 7)} fill={XH.gold} />
      <Path d={sparkle(40, 190, 5)} fill={XH.gold} />
      <Path d={sparkle(232, 182, 4.5)} fill={XH.gold} />
      <Path d={sparkle(52, 44, 3.8)} fill={XH.gold} />
      <Ellipse cx={CX} cy={CY + 62} rx="28" ry="3.5" fill="#0B0E33" opacity={0.35} />
      <Circle cx={CX} cy={CY - 52} r="6" fill="none" stroke={XH.gold} strokeWidth="2.6" />
      <Rect x={CX - 4} y={CY - 50} width="8" height="6" rx="1.5" fill={XH.gold} />
      <Circle cx={CX} cy={CY} r="46" fill={XH.gold} />
      <Circle cx={CX} cy={CY} r="38" fill="#FFFFFF" fillOpacity={0.32} stroke={XH.bg} strokeOpacity={0.28} strokeWidth="1" />
      {TICKS.map((a) => {
        const major = a % 90 === 0;
        const r1 = 35.5;
        const r2 = major ? 28.5 : 32;
        const rad = (a * Math.PI) / 180;
        return <Line key={a} x1={CX + r1 * Math.sin(rad)} y1={CY - r1 * Math.cos(rad)} x2={CX + r2 * Math.sin(rad)} y2={CY - r2 * Math.cos(rad)}
          stroke={XH.bg} strokeOpacity={major ? 0.7 : 0.38} strokeWidth={major ? 2 : 1} strokeLinecap="round" />;
      })}
      <Path d={`M${CX - 3.5} ${CY - 41}h7l-3.5 5z`} fill="#E36A42" />
      <G transform={`rotate(38 ${CX} ${CY})`}>
        <Path d={`M${CX} ${CY - 27}L${CX + 5.5} ${CY}H${CX - 5.5}Z`} fill={XH.bg} />
        <Path d={`M${CX} ${CY + 27}L${CX + 5.5} ${CY}H${CX - 5.5}Z`} fill="#E36A42" />
      </G>
      <Circle cx={CX} cy={CY} r="4.6" fill={XH.bg} />
      <Circle cx={CX} cy={CY} r="1.8" fill={XH.gold} />
    </Svg>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: XH.bg, borderRadius: 20, padding: 20, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  eyebrow: { flex: 1, fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase', color: XH.gold, paddingBottom: 4 },
  title: { fontFamily: fonts.black, fontSize: 28, lineHeight: 32, color: '#fff' },
  sub: { fontSize: 15, lineHeight: 22, color: XH.sub },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginTop: 4 },
  metric: { paddingRight: 18 },
  metricRule: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.15)', paddingLeft: 18 },
  num: { fontFamily: fonts.black, fontSize: 28, lineHeight: 32, color: '#fff' },
  metricLabel: { fontSize: 12, lineHeight: 16, color: XH.meta, marginTop: 4 },
  note: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)', paddingTop: 12, marginTop: 6 },
  noteText: { flex: 1, fontSize: 12, lineHeight: 18, color: XH.meta },
});
