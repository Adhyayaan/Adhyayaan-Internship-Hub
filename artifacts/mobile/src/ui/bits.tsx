import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { AlertTriangle, ChevronLeft, RotateCw } from 'lucide-react-native';
import { errMsg } from '../shared';
import { colors, radius, space } from '../theme';
import { Button } from './Button';
import { Card } from './Card';
import { T } from './Text';

/** Kicker, title and optional subtitle, as on every web page. Children are the page's actions. */
export function PageHeader({ kicker, title, sub, children }: { kicker: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <View style={styles.header}>
      <T variant="kicker">{kicker}</T>
      <T variant="title" accessibilityRole="header">{title}</T>
      {sub ? <T variant="muted">{sub}</T> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

/** "‹ Label" above a stack screen: goes back, or to `fallback` when the screen was opened directly (deep link). */
export function BackLink({ label, fallback }: { label: string; fallback: Href }) {
  return (
    <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))} accessibilityRole="link" accessibilityLabel={`Back to ${label}`} hitSlop={8} style={styles.back}>
      <ChevronLeft size={18} color={colors.mutedForeground} /><T variant="small">{label}</T>
    </Pressable>
  );
}

export function ErrorPanel({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card style={styles.error}>
      <View style={styles.row}>
        <AlertTriangle size={20} color={colors.destructive} />
        <T variant="label" style={{ color: colors.destructive }}>We could not load this</T>
      </View>
      <T variant="small">{errMsg(error)}</T>
      {onRetry ? <Button variant="outline" size="sm" icon={RotateCw} onPress={onRetry}>Try again</Button> : null}
    </Card>
  );
}

export function Ring({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx="28" cy="28" r="26" fill="none" stroke={colors.accent} strokeWidth="1.5" strokeDasharray="2 4" />
      <Circle cx="28" cy="28" r="17" fill="none" stroke={colors.primary} strokeWidth="1.5" />
      {Array.from({ length: 8 }).map((_, i) => {
        const a = (i * Math.PI) / 4;
        return <Circle key={i} cx={28 + Math.cos(a) * 17} cy={28 + Math.sin(a) * 17} r="2.4" fill={colors.accent} />;
      })}
      <Circle cx="28" cy="28" r="5" fill={colors.primary} />
    </Svg>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <Card style={styles.empty}>
      <Ring />
      <T variant="h2" style={styles.center}>{title}</T>
      <T variant="small" style={styles.center}>{body}</T>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </Card>
  );
}

/** A pulsing placeholder block, the web's Skeleton. */
export function Skeleton({ height = 160 }: { height?: number }) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[styles.skeleton, { height, opacity: pulse }]} />;
}

export function CardSkeletons({ n = 3, height = 160 }: { n?: number; height?: number }) {
  return (
    <View style={styles.stack} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: n }).map((_, i) => <Skeleton key={i} height={height} />)}
    </View>
  );
}

/** A progress bar, 0–100. */
export function Meter({ value, tone = 'primary', label }: { value: number; tone?: 'primary' | 'accent' | 'ledger'; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  const fill = tone === 'accent' ? colors.accent : tone === 'ledger' ? colors.ledger : colors.primary;
  return (
    <View
      style={styles.meter}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <View style={[styles.meterFill, { width: `${pct}%`, backgroundColor: fill }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', minHeight: 32 },
  header: { gap: 6, marginBottom: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  error: { gap: space.md, borderColor: '#efc4c7' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl },
  emptyAction: { marginTop: space.md, flexDirection: 'row', gap: space.sm },
  center: { textAlign: 'center' },
  skeleton: { backgroundColor: colors.secondary, borderRadius: radius.card },
  stack: { gap: space.lg },
  meter: { height: 8, width: '100%', borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: radius.full },
});
