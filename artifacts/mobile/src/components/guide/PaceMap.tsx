import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import type { Pace } from '../../shared';
import { colors, fonts, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { CHART } from '../dashboard/chart';
import { Measured } from '../dashboard/parts';
import { PACE } from './data';

export type PacePoint = { id: string; name: string; course: string; x: number; y: number; status: Pace };

/** Completion against expected progress, one dot per pathway (the web's recharts scatter). Tap a dot to see it. */
export function PaceMap({ points, onOpen }: { points: PacePoint[]; onOpen: (id: string) => void }) {
  const [picked, setPicked] = useState<PacePoint | null>(null);
  const series = (['behind', 'on_track', 'ahead', 'complete'] as Pace[]).map((status) => ({ status, n: points.filter((p) => p.status === status).length })).filter((x) => x.n);
  const h = 240; const L = 34; const B = 30; const top = 8;
  return (
    <View style={s.gap}>
      <View style={s.legend}>
        {series.map((x) => <View key={x.status} style={s.legendItem}><View style={[s.dot, { backgroundColor: PACE[x.status].color }]} /><T style={s.legendText}>{PACE[x.status].label} · {x.n}</T></View>)}
      </View>
      <Measured height={h}>
        {(w) => {
          const right = 10;
          const px = (v: number) => L + (v / 100) * (w - L - right);
          const py = (v: number) => h - B - (v / 100) * (h - B - top);
          return (
            <Svg width={w} height={h} accessible accessibilityLabel={`Completion against expected progress for ${points.length} pathways. Dots above the diagonal are ahead of plan, below are behind.`}>
              {[0, 25, 50, 75, 100].map((v) => (
                <Line key={`h${v}`} x1={L} x2={w - right} y1={py(v)} y2={py(v)} stroke={CHART.grid} />
              ))}
              {[0, 25, 50, 75, 100].map((v) => (
                <Line key={`v${v}`} x1={px(v)} x2={px(v)} y1={top} y2={h - B} stroke={CHART.grid} />
              ))}
              {[0, 50, 100].map((v) => <SvgText key={`yl${v}`} x={L - 5} y={py(v) + 3} fontSize={10} fill={CHART.ink} textAnchor="end">{`${v}%`}</SvgText>)}
              {[0, 50, 100].map((v) => <SvgText key={`xl${v}`} x={px(v)} y={h - B + 13} fontSize={10} fill={CHART.ink} textAnchor="middle">{`${v}%`}</SvgText>)}
              <SvgText x={(L + w) / 2} y={h - 3} fontSize={10} fill={CHART.ink} textAnchor="middle">Expected by now</SvgText>
              <Line x1={px(0)} y1={py(0)} x2={px(100)} y2={py(100)} stroke={colors.primary} strokeOpacity={0.35} strokeDasharray="4 4" />
              {points.map((p, i) => (
                <Circle key={`${p.id}-${i}`} cx={px(p.x)} cy={py(p.y)} r={picked === p ? 9 : 7} fill={PACE[p.status].color} stroke={colors.card} strokeWidth={2} onPress={() => setPicked(p)} />
              ))}
            </Svg>
          );
        }}
      </Measured>
      {picked ? (
        <View style={s.tip} accessibilityLiveRegion="polite">
          <View style={s.flex}>
            <T style={s.tipName}>{picked.name}</T>
            <T variant="small" style={s.tiny}>{picked.course}</T>
            <T variant="small" style={[s.tiny, { color: colors.foreground }]}>{picked.y}% complete · {picked.x}% expected · {PACE[picked.status].label}</T>
          </View>
          <Button size="sm" variant="outline" onPress={() => onOpen(picked.id)}>Open</Button>
        </View>
      ) : <T variant="small" style={s.tiny}>Above the dashed line: ahead of the course plan. Below: behind it. Tap a dot to see the pathway.</T>}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.sm },
  tiny: { fontSize: 12, lineHeight: 17 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: fonts.bold, fontSize: 11, color: colors.foreground },
  dot: { width: 10, height: 10, borderRadius: 5 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: space.md, backgroundColor: colors.background },
  tipName: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
