import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { ArrowLeft, GraduationCap, Lightbulb, Play } from 'lucide-react-native';
import { colors, fonts, radius, space } from '../../theme';
import { BackLink } from '../../ui/bits';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { T } from '../../ui/Text';

export type TutorialStep = { title: string; body: ReactNode; visual?: ReactNode };

/** The web's GameFrame: "‹ Games" and the game's title above the game. */
export function GameScreen({ title, children, scroll = true }: { title: string; children: ReactNode; scroll?: boolean }) {
  return (
    <Screen scroll={scroll}>
      <View style={{ gap: space.sm }}>
        <BackLink label="Games" fallback="/games" />
        <T variant="title" accessibilityRole="header">{title}</T>
      </View>
      {children}
    </Screen>
  );
}

/** A short step-by-step lesson in a sheet. */
export function GameTutorial({ title, steps, open, onOpenChange, onFinish, finishLabel = 'Start playing' }: {
  title: string; steps: TutorialStep[]; open: boolean; onOpenChange: (o: boolean) => void; onFinish: () => void; finishLabel?: string;
}) {
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const step = steps[i]!;
  const last = i === steps.length - 1;
  return (
    <Sheet open={open} onClose={() => onOpenChange(false)}>
      <T variant="kicker">{title} · Step {i + 1} of {steps.length}</T>
      <T variant="h2" accessibilityRole="header">{step.title}</T>
      {step.visual ? <View style={styles.visual} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{step.visual}</View> : null}
      <View style={{ gap: space.sm }}>{typeof step.body === 'string' ? <T>{step.body}</T> : step.body}</View>
      <View style={styles.dots}>
        {steps.map((_, k) => <View key={k} style={[styles.dot, k === i && styles.dotOn]} />)}
      </View>
      <View style={styles.between}>
        <Button variant="ghost" icon={i === 0 ? undefined : ArrowLeft} onPress={() => (i === 0 ? onOpenChange(false) : setI(i - 1))}>{i === 0 ? 'Skip' : 'Back'}</Button>
        {last
          ? <Button icon={Play} onPress={onFinish}>{finishLabel}</Button>
          : <Button onPress={() => setI(i + 1)}>{'Next →'}</Button>}
      </View>
    </Sheet>
  );
}

/** "How to play" and the beginner-tips switch, above each game. */
export function LearnBar({ tips, onTips, onLearn, tipsLabel = 'Beginner tips' }: { tips: boolean; onTips: (on: boolean) => void; onLearn: () => void; tipsLabel?: string }) {
  return (
    <View style={styles.bar}>
      <Button variant="outline" icon={GraduationCap} onPress={onLearn} style={styles.pill}>How to play</Button>
      <View style={[styles.pill, styles.tips]}>
        <Lightbulb size={16} color={colors.turmeric} />
        <T variant="label">{tipsLabel}</T>
        <Switch value={tips} onValueChange={onTips} accessibilityLabel={tipsLabel} trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white} />
      </View>
    </View>
  );
}

/** A tip from the coach, shown during play. */
export function CoachTip({ children, tone = 'tip' }: { children: ReactNode; tone?: 'tip' | 'warn' | 'good' }) {
  return (
    <View style={[styles.coach, tone === 'warn' && styles.coachWarn]} accessibilityRole="text" accessibilityLiveRegion="polite">
      <Lightbulb size={16} color={colors.foreground} style={{ marginTop: 3 }} />
      <T variant="small" style={{ flex: 1, color: colors.foreground }}>{children}</T>
    </View>
  );
}

/** One radio card in a settings list ("Game mode", "Level"). */
export function Choice({ selected, onPress, title, body }: { selected: boolean; onPress: () => void; title: string; body?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} style={[styles.choice, selected && styles.choiceOn]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <T variant="label" style={{ color: colors.primary }}>{title}</T>
        {body ? <T variant="small">{body}</T> : null}
      </View>
    </Pressable>
  );
}

/** A labelled switch row ("Rule switcher"). */
export function ToggleRow({ title, body, value, onChange }: { title: string; body?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.between}>
      <View style={{ flex: 1 }}>
        <T variant="label" style={{ color: colors.primary }}>{title}</T>
        {body ? <T variant="small">{body}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title} trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white} />
    </View>
  );
}

export function Settings({ children }: { children: ReactNode }) {
  return <Card style={{ gap: space.md }}>{children}</Card>;
}

/** The end-of-round dialog: title, a line of context, a grid of metrics, then any extra content. */
export function ResultSheet({ open, title, sub, metrics, children, onClose }: {
  open: boolean; title: string; sub?: string; metrics: { label: string; value: string }[]; children?: ReactNode; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <T variant="h2" accessibilityRole="header">{title}</T>
      {sub ? <T variant="small">{sub}</T> : null}
      <View style={styles.grid}>
        {metrics.map((m) => (
          <View key={m.label} style={styles.metric}>
            <T variant="small" style={{ fontSize: 12 }}>{m.label}</T>
            <T variant="label" style={{ color: colors.primary }}>{m.value}</T>
          </View>
        ))}
      </View>
      {children}
      <Button onPress={onClose}>Done</Button>
    </Sheet>
  );
}

/** A row of chip-style radio buttons with a small caps label. */
export function Segmented<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: { id: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <T style={styles.segLabel}>{label}</T>
      <View style={styles.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = value === o.id;
          return (
            <Pressable key={String(o.id)} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[styles.segBtn, on && styles.segOn]}>
              <T variant="small" style={{ color: on ? colors.primaryForeground : colors.foreground, fontFamily: fonts.bold }}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A centred dialog card over a dim backdrop. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <ScrollView contentContainerStyle={{ gap: space.md, padding: space.xl }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  visual: { backgroundColor: colors.secondary + '80', borderRadius: radius.lg, padding: space.md, alignItems: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 24, backgroundColor: colors.primary },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { borderRadius: radius.full },
  tips: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingLeft: 12, paddingRight: 4, minHeight: 44 },
  coach: { flexDirection: 'row', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.secondary + '80', borderRadius: radius.lg, padding: space.md },
  coachWarn: { borderColor: colors.destructive + '40', backgroundColor: colors.destructive + '0d' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.secondary },
  radio: { height: 20, width: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { height: 10, width: 10, borderRadius: 5, backgroundColor: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metric: { width: '48%', flexGrow: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md },
  segLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.mutedForeground },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segBtn: { minHeight: 40, minWidth: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card },
  segOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,18,40,0.55)', justifyContent: 'center', padding: space.lg },
  dialog: { maxHeight: '90%', backgroundColor: colors.card, borderRadius: radius.card },
});
