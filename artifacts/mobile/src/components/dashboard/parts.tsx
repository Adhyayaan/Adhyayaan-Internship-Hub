import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react-native';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';
import { CHART, tone } from './chart';

// Native ports of artifacts/adhyayaan/src/components/dashboard/parts.tsx.

/** Measures its own width, for SVG charts that draw to the pixel. */
export function Measured({ height, children, style }: { height: number; children: (width: number) => ReactNode; style?: StyleProp<ViewStyle> }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  return <View style={[{ height }, style]} onLayout={onLayout}>{width > 0 ? children(width) : null}</View>;
}

/** One surface style for every dashboard block. */
export function Panel({ title, sub, aside, children, style }: { title?: string; sub?: string; aside?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.panel, style]}>
      {title || aside ? (
        <View style={styles.panelHead}>
          <View style={styles.flex}>
            {title ? <T variant="h3" style={styles.panelTitle} accessibilityRole="header">{title}</T> : null}
            {sub ? <T variant="small" style={styles.panelSub}>{sub}</T> : null}
          </View>
          {aside ? <View style={styles.aside}>{aside}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A change badge: arrow + signed text, so direction never depends on colour alone. */
export function Delta({ value, text, goodWhenUp = true, label }: { value: number; text: string; goodWhenUp?: boolean; label?: string }) {
  const t = value === 0 ? tone.neutral : (value > 0) === goodWhenUp ? tone.good : tone.bad;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <View style={[styles.delta, { backgroundColor: t.bg }]} accessible accessibilityLabel={label ?? text}>
      <Icon size={14} color={t.fg} />
      <T style={[styles.deltaText, { color: t.fg }]}>{text}</T>
    </View>
  );
}

/** Compact trend line or bars. Only drawn when there is real history. */
export function Sparkline({ values, label, variant = 'line' }: { values: number[]; label: string; variant?: 'line' | 'bars' }) {
  if (values.length < 2) return null;
  const h = 32;
  return (
    <Measured height={h}>
      {(w) => {
        const max = Math.max(...values, 0) || 1;
        const min = variant === 'bars' ? 0 : Math.min(...values, 0);
        const span = max - min || 1;
        const y = (v: number) => h - 2 - ((v - min) / span) * (h - 4);
        if (variant === 'bars') {
          const step = w / values.length;
          return (
            <Svg width={w} height={h} accessibilityLabel={label} accessible>
              {values.map((v, i) => {
                const top = v > 0 ? Math.min(y(v), h - 3) : h - 1;
                return <Rect key={i} x={i * step + 1} y={top} width={Math.max(1, step - 2)} height={h - top} rx={1} fill={v > 0 ? CHART.navy : colors.border} />;
              })}
            </Svg>
          );
        }
        const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 6) + 3, y(v)] as const);
        const last = pts[pts.length - 1]!;
        return (
          <Svg width={w} height={h} accessibilityLabel={label} accessible>
            <Polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={CHART.navy} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={last[0]} cy={last[1]} r={2.5} fill={CHART.navy} />
          </Svg>
        );
      }}
    </Measured>
  );
}

/** Progress meter with an optional plan marker. The value is also given as text elsewhere. */
export function TargetBar({ value, marker, label }: { value: number; marker?: number; label: string }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  return (
    <View style={styles.target} accessible accessibilityLabel={label}>
      <View style={styles.targetTrack}><View style={[styles.targetFill, { width: `${clamp(value)}%` }]} /></View>
      {marker !== undefined ? <View style={[styles.targetMarker, { left: `${clamp(marker)}%` }]} /> : null}
    </View>
  );
}

export function KpiCard({ label, value, unit, delta, context, visual, valueColor = colors.primary }: {
  label: string; value: ReactNode; unit?: string; delta?: ReactNode; context?: ReactNode; visual?: ReactNode; valueColor?: string;
}) {
  return (
    <View style={styles.kpi}>
      <T variant="small" numberOfLines={1}>{label}</T>
      <View style={styles.kpiValueRow}>
        {typeof value === 'string' ? <T style={[styles.kpiValue, { color: valueColor }]}>{value}</T> : value}
        {unit ? <T variant="small" style={styles.kpiUnit}>{unit}</T> : null}
      </View>
      <View style={styles.kpiContext}>
        {delta}
        {typeof context === 'string' ? <T variant="small" style={styles.kpiContextText}>{context}</T> : context}
      </View>
      {visual ? <View style={styles.kpiVisual}>{visual}</View> : null}
    </View>
  );
}

/** A small radio group for ranges and filters. */
export function Segmented<V extends string>({ value, onChange, options, label }: { value: V; onChange: (v: V) => void; options: { value: V; label: string }[]; label: string }) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.value)} style={[styles.segment, on && styles.segmentOn]} hitSlop={4}>
            <T style={[styles.segmentText, on && styles.segmentTextOn]}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Inline failure for a secondary block, so one failed request never blanks the page. */
export function BlockError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <View style={styles.blockError} accessibilityRole="alert">
      <T variant="small" style={styles.flex}>Could not load {what}.</T>
      <Button size="sm" variant="ghost" onPress={onRetry}>Try again</Button>
    </View>
  );
}

export function EmptyBlock({ children, action, icon }: { children: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <View style={styles.empty}>
      {icon ? <View style={styles.emptyIcon}>{icon}</View> : null}
      <T variant="small" style={styles.center}>{children}</T>
      {action}
    </View>
  );
}

export function LegendKey({ items }: { items: { label: string; color: string; dashed?: boolean; box?: boolean }[] }) {
  return (
    <View style={styles.legend} accessibilityLabel="Legend">
      {items.map((i) => (
        <View key={i.label} style={styles.legendItem}>
          {i.box
            ? <View style={[styles.legendBox, { backgroundColor: i.color }]} />
            : <Svg width={16} height={8}><Line x1={1} y1={4} x2={15} y2={4} stroke={i.color} strokeWidth={2} strokeDasharray={i.dashed ? '3 2' : undefined} strokeLinecap="round" /></Svg>}
          <T variant="small" style={styles.legendText}>{i.label}</T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  panel: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg },
  panelHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: space.sm, marginBottom: space.lg },
  panelTitle: { fontSize: 16, lineHeight: 20 },
  panelSub: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  aside: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  deltaText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  target: { paddingVertical: 4 },
  targetTrack: { height: 6, borderRadius: 999, backgroundColor: colors.secondary, overflow: 'hidden' },
  targetFill: { height: '100%', borderRadius: 999, backgroundColor: colors.primary },
  targetMarker: { position: 'absolute', top: 0, width: 3, height: 14, marginLeft: -1.5, borderRadius: 2, backgroundColor: colors.ledger, borderWidth: 1, borderColor: colors.card },
  kpi: { flex: 1, minWidth: 0, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.lg },
  kpiValueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6, marginTop: 6 },
  kpiValue: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32 },
  kpiUnit: { fontFamily: fonts.bold },
  kpiContext: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8, minHeight: 22 },
  kpiContextText: { fontSize: 12, lineHeight: 17, flexShrink: 1 },
  kpiVisual: { marginTop: 'auto', paddingTop: space.md },
  segmented: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, backgroundColor: '#f2ede3', borderRadius: radius.md, padding: 2 },
  segment: { minHeight: 36, minWidth: 44, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentText: { fontFamily: fonts.bold, fontSize: 12, color: colors.mutedForeground },
  segmentTextOn: { color: colors.primary },
  blockError: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, backgroundColor: '#f2ede3', paddingHorizontal: space.md, paddingVertical: space.sm },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.md, borderRadius: radius.md, backgroundColor: '#f4efe6', paddingHorizontal: space.lg, paddingVertical: space.xl },
  emptyIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendBox: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 12 },
});
