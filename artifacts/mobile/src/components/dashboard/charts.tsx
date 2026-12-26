import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { formatHours, formatIndiaDate, periodBuckets, type LogPoint, type PacePoint, type Period, type PlanSlice } from '../../shared';
import { colors, fonts } from '../../theme';
import { T } from '../../ui/Text';
import { CHART, PLAN_STATE } from './chart';
import { LegendKey, Measured } from './parts';

// Native ports of artifacts/adhyayaan/src/components/dashboard/charts.tsx (recharts on the web, SVG here).

const r1 = (n: number) => Math.round(n * 10) / 10;
const LEFT = 36;
const BOTTOM = 20;

function YAxis({ max, height, width }: { max: number; height: number; width: number }) {
  // Whole-hour ticks only (the web's allowDecimals={false}): a 2 h axis gets 0/1/2, not 0/0.5/1/1.5/2 rounded.
  const steps = Number.isInteger(max / 4) || max > 8 ? 4 : max;
  return (
    <G>
      {Array.from({ length: steps + 1 }).map((_, i) => {
        const v = (max / steps) * i;
        const y = height - BOTTOM - (v / max) * (height - BOTTOM - 8);
        return (
          <G key={i}>
            <Line x1={LEFT} x2={width} y1={y} y2={y} stroke={CHART.grid} strokeWidth={1} />
            <SvgText x={LEFT - 6} y={y + 4} fontSize={10} fill={CHART.ink} textAnchor="end">{`${Math.round(v)}h`}</SvgText>
          </G>
        );
      })}
    </G>
  );
}

/** Cumulative logged hours against the required pace for the whole pathway. */
export function PaceChart({ points, today, totalHours, courseTitle }: { points: PacePoint[]; today: string; totalHours: number; courseTitle: string }) {
  const nowPoint = points.find((p) => p.date === today) ?? [...points].reverse().find((p) => p.actual !== null);
  const summary = nowPoint && nowPoint.actual !== null
    ? `${courseTitle}: ${formatHours(nowPoint.actual)} hours logged by ${formatIndiaDate(nowPoint.date)}; the required pace for that day is ${formatHours(nowPoint.required)} hours of ${totalHours}.`
    : `${courseTitle}: required pace from 0 to ${totalHours} hours.`;
  const height = 240;
  return (
    <View style={styles.gap}>
      <LegendKey items={[{ label: 'Logged hours', color: CHART.navy }, { label: 'Required pace', color: CHART.teal, dashed: true }]} />
      <Measured height={height}>
        {(width) => {
          if (points.length < 2) return null;
          const max = Math.max(totalHours, 1);
          const x = (i: number) => LEFT + (i / (points.length - 1)) * (width - LEFT - 6);
          const y = (v: number) => height - BOTTOM - (v / max) * (height - BOTTOM - 8);
          const required = points.map((p, i) => `${x(i)},${y(p.required)}`).join(' ');
          const actual = points.flatMap((p, i) => (p.actual === null ? [] : [[x(i), y(p.actual)] as const]));
          const area = actual.length > 1 ? `M${actual[0]![0]},${y(0)} ${actual.map(([a, b]) => `L${a},${b}`).join(' ')} L${actual[actual.length - 1]![0]},${y(0)}Z` : '';
          const todayIndex = points.findIndex((p) => p.date === today);
          const ticks = points.map((p, i) => ({ p, i })).filter(({ i }) => i % Math.max(7, Math.ceil(points.length / 4 / 7) * 7) === 0);
          return (
            <Svg width={width} height={height} accessible accessibilityLabel={summary}>
              <YAxis max={max} height={height} width={width} />
              {ticks.map(({ p, i }) => <SvgText key={p.date} x={x(i)} y={height - 4} fontSize={10} fill={CHART.ink} textAnchor="middle">{formatIndiaDate(p.date)}</SvgText>)}
              {todayIndex >= 0 ? <Line x1={x(todayIndex)} x2={x(todayIndex)} y1={8} y2={height - BOTTOM} stroke={CHART.ink} strokeDasharray="2 3" /> : null}
              <Polyline points={required} fill="none" stroke={CHART.teal} strokeWidth={2} strokeDasharray="5 4" />
              {area ? <Path d={area} fill={CHART.navy} fillOpacity={0.1} /> : null}
              {actual.length > 1 ? <Polyline points={actual.map((p) => p.join(',')).join(' ')} fill="none" stroke={CHART.navy} strokeWidth={2} strokeLinejoin="round" /> : null}
              {actual.length ? <Circle cx={actual[actual.length - 1]![0]} cy={actual[actual.length - 1]![1]} r={3.5} fill={CHART.navy} stroke={colors.white} strokeWidth={1.5} /> : null}
            </Svg>
          );
        }}
      </Measured>
      {nowPoint && nowPoint.actual !== null ? (
        <T variant="small">
          {formatHours(nowPoint.actual)} h logged by {formatIndiaDate(nowPoint.date, true)} · required {formatHours(nowPoint.required)} h ·{' '}
          {nowPoint.actual - nowPoint.required >= 0 ? `${formatHours(r1(nowPoint.actual - nowPoint.required))} h ahead of pace` : `${formatHours(r1(nowPoint.required - nowPoint.actual))} h behind pace`}
        </T>
      ) : null}
    </View>
  );
}

/** Hours per day (short ranges) or per week (long ranges), stacked by pathway, against the plan. */
export function PeriodHoursChart({ logs, period, focusId, planPerDay, hasOthers }: { logs: LogPoint[]; period: Period; focusId: string; planPerDay: number; hasOthers: boolean }) {
  const { unit, buckets } = useMemo(() => periodBuckets(logs, period, focusId), [logs, period, focusId]);
  const plan = r1(unit === 'day' ? planPerDay : planPerDay * 7);
  const total = buckets.reduce((s, b) => s + b.focus + b.other, 0);
  const max = Math.max(1, Math.ceil(Math.max(plan, ...buckets.map((b) => b.focus + b.other))));
  const height = 200;
  const label = `Hours logged per ${unit}: ${buckets.map((b) => `${formatIndiaDate(b.start)} ${formatHours(b.focus + b.other)} hours`).join('; ')}. Plan ${formatHours(plan)} hours a ${unit}.`;
  return (
    <View style={styles.gap}>
      <LegendKey items={[
        { label: 'This pathway', color: CHART.navy, box: true },
        ...(hasOthers ? [{ label: 'Other pathways', color: 'rgba(92,96,122,0.35)', box: true }] : []),
        { label: `Plan ${formatHours(plan)} h/${unit}`, color: CHART.teal, dashed: true },
      ]} />
      <Measured height={height}>
        {(width) => {
          const n = Math.max(1, buckets.length);
          const slot = (width - LEFT - 4) / n;
          const bw = Math.min(28, slot * 0.75);
          const y = (v: number) => height - BOTTOM - (v / max) * (height - BOTTOM - 8);
          const every = Math.ceil(n / 5);
          return (
            <Svg width={width} height={height} accessible accessibilityLabel={label}>
              <YAxis max={max} height={height} width={width} />
              {buckets.map((b, i) => {
                const cx = LEFT + slot * i + slot / 2;
                const fTop = y(b.focus);
                const oTop = y(b.focus + b.other);
                return (
                  <G key={b.start}>
                    {b.focus > 0 ? <Rect x={cx - bw / 2} y={fTop} width={bw} height={y(0) - fTop} fill={CHART.navy} rx={hasOthers ? 0 : 3} /> : null}
                    {b.other > 0 ? <Rect x={cx - bw / 2} y={oTop} width={bw} height={fTop - oTop} fill="rgba(92,96,122,0.35)" rx={3} /> : null}
                    {i % every === 0 ? <SvgText x={cx} y={height - 4} fontSize={10} fill={CHART.ink} textAnchor="middle">{formatIndiaDate(b.start)}</SvgText> : null}
                  </G>
                );
              })}
              <Line x1={LEFT} x2={width} y1={y(plan)} y2={y(plan)} stroke={CHART.teal} strokeWidth={2} strokeDasharray="5 4" />
            </Svg>
          );
        }}
      </Measured>
      {total === 0 ? <T variant="small" style={styles.center}>No hours logged in this period.</T> : null}
    </View>
  );
}

/** Donut: how the pathway's planned hours split by module status. */
export function PlanDonut({ slices, totalHours }: { slices: PlanSlice[]; totalHours: number }) {
  const done = slices.find((s) => s.state === 'done')?.hours ?? 0;
  const pct = (h: number) => (totalHours ? Math.round((h / totalHours) * 100) : 0);
  const size = 128;
  const r = 52;
  const stroke = 16;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <View style={styles.donutRow}>
      <View style={{ width: size, height: size }} accessible accessibilityLabel={`Planned hours by module status: ${slices.map((s) => `${PLAN_STATE[s.state].label} ${formatHours(s.hours)} hours`).join('; ')}.`}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            {slices.map((s) => {
              const len = totalHours ? (s.hours / totalHours) * c : 0;
              const gap = slices.length > 1 ? Math.min(3, len) : 0;
              const el = <Circle key={s.state} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={PLAN_STATE[s.state].color} strokeWidth={stroke} strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-offset} />;
              offset += len;
              return el;
            })}
          </G>
        </Svg>
        <View style={styles.donutCenter} pointerEvents="none">
          <T style={styles.donutPct}>{pct(done)}%</T>
          <T variant="small" style={styles.donutLabel}>of plan done</T>
        </View>
      </View>
      <View style={styles.donutList}>
        {slices.map((s) => (
          <View key={s.state} style={styles.donutItem}>
            <View style={[styles.swatch, { backgroundColor: PLAN_STATE[s.state].color }]} />
            <T variant="small" style={styles.flex}>{PLAN_STATE[s.state].label}</T>
            <T style={styles.donutHours}>{formatHours(s.hours)} h</T>
            <T variant="small">{pct(s.hours)}%</T>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 12 },
  center: { textAlign: 'center' },
  donutRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 20 },
  donutCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  donutPct: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary },
  donutLabel: { fontSize: 11 },
  donutList: { flex: 1, minWidth: 160, gap: 8 },
  donutItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  donutHours: { fontFamily: fonts.bold, fontSize: 14 },
});
