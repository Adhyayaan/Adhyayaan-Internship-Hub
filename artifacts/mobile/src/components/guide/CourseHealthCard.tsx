import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { formatHours, plural, type CourseHealth } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { CHART, tone } from '../dashboard/chart';
import { Fill, PlanBar, StatRow } from './Parts';

// CourseHealthCard in artifacts/adhyayaan/src/pages/guide.tsx (a recharts pie there, SVG here).
export function CourseHealthCard({ course }: { course: CourseHealth }) {
  const slices = [
    { name: 'Behind plan', value: course.behind, color: CHART.coral },
    { name: 'On track or complete', value: course.steady, color: CHART.teal },
    { name: 'Ahead of plan', value: course.ahead, color: CHART.navy },
  ];
  const gap = course.completion - course.expected;
  const hoursPct = course.target ? Math.min(100, (course.logged / course.target) * 100) : 0;
  const total = slices.reduce((n, x) => n + x.value, 0);
  const size = 112; const r = 45; const c = 2 * Math.PI * r;
  const shown = slices.filter((x) => x.value);
  let offset = 0;
  const t = gap < 0 ? tone.bad : tone.good;
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.flex}>
          <T variant="h3">{course.title}</T>
          <T variant="small" style={s.tiny}>{plural(course.learners, 'learner')} · {plural(course.pathways, 'pathway')}</T>
        </View>
        <View style={[s.badge, { backgroundColor: t.bg }]}><T style={[s.badgeText, { color: t.fg }]}>{gap === 0 ? 'On plan' : `${gap > 0 ? '+' : '−'}${Math.abs(gap)} pts vs plan`}</T></View>
      </View>
      <View style={s.donutRow}>
        <View style={{ width: size, height: size }} accessible accessibilityLabel={`${course.behind} behind plan, ${course.steady} on track or complete, ${course.ahead} ahead of plan`}>
          <Svg width={size} height={size}>
            <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
              {shown.map((x) => {
                const len = total ? (x.value / total) * c : 0;
                const el = <Circle key={x.name} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={x.color} strokeWidth={16} strokeDasharray={`${Math.max(0, len - (shown.length > 1 ? 3 : 0))} ${c}`} strokeDashoffset={-offset} />;
                offset += len;
                return el;
              })}
            </G>
          </Svg>
          <View style={s.center} pointerEvents="none">
            <T style={s.big}>{course.completion}%</T>
            <T variant="small" style={s.micro}>complete</T>
          </View>
        </View>
        <View style={[s.flex, s.legend]}>
          {slices.map((x) => (
            <View key={x.name} style={s.legendRow}>
              <View style={[s.dot, { backgroundColor: x.color }]} />
              <T variant="small" style={[s.flex, s.tiny, { color: colors.foreground }]}>{x.name}</T>
              <T style={s.count}>{x.value}</T>
            </View>
          ))}
        </View>
      </View>
      <View style={s.gap}>
        <View style={s.between}><T variant="small" style={s.tiny}>Module completion</T><T style={s.count}>{course.completion}% <T variant="small" style={s.tiny}>/ {course.expected}% expected</T></T></View>
        <PlanBar completion={course.completion} expected={course.expected} />
        <View style={s.between}><T variant="small" style={s.tiny}>Practical hours</T><T style={s.count}>{formatHours(course.logged)} <T variant="small" style={s.tiny}>/ {formatHours(course.target)} h</T></T></View>
        <Fill value={hoursPct} label={`${Math.round(hoursPct)}% of assigned hours logged`} />
      </View>
      <StatRow items={[
        ['Practice avg', course.practiceAverage === null ? '—' : `${Math.round(course.practiceAverage)}%`],
        ['Lessons read', course.lessons],
        ['Secure checks', `${course.secure}/${course.checks}`],
      ]} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: 6 },
  tiny: { fontSize: 12, lineHeight: 17 },
  micro: { fontSize: 10, lineHeight: 12 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg, gap: space.lg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  badge: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: fonts.bold, fontSize: 11 },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  big: { fontFamily: fonts.black, fontSize: 22, lineHeight: 26, color: colors.primary },
  legend: { gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  count: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginTop: 4 },
});
