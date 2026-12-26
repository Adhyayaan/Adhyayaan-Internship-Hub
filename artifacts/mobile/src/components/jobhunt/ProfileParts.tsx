import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Check, X, type LucideIcon } from 'lucide-react-native';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// Form pieces of the JobHunt career profile (pages/jobhunt-profile.tsx), at phone width.

export function StepCard({ title, sub, icon: Icon, children, footer }: { title: string; sub: string; icon: LucideIcon; children: ReactNode; footer: ReactNode }) {
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <View style={s.cardIcon}><Icon size={20} color={colors.primary} /></View>
        <View style={s.flex}><T variant="h3" accessibilityRole="header">{title}</T><T variant="small">{sub}</T></View>
      </View>
      <View style={s.cardBody}>{children}</View>
      <View style={s.cardFoot}>{footer}</View>
    </View>
  );
}

export function Chip({ pressed, onPress, children }: { pressed: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: pressed }} onPress={onPress} style={[s.chip, pressed && s.chipOn]}>
      {pressed ? <Check size={14} color={colors.primaryForeground} /> : null}
      {typeof children === 'string' ? <T style={[s.chipText, pressed && { color: colors.primaryForeground }]}>{children}</T> : children}
    </Pressable>
  );
}

export function Group({ title, hint, children }: { title: ReactNode; hint?: string; children: ReactNode }) {
  return (
    <View style={s.group}>
      {typeof title === 'string' ? <T variant="label">{title}</T> : title}
      {hint ? <T style={s.hint}>{hint}</T> : null}
      <View style={s.chips}>{children}</View>
    </View>
  );
}

/** One choice of several; pressing the chosen one again clears it. */
export function SingleChoice<V extends string>({ title, hint, options, value, onChange }: {
  title: string; hint?: string; options: { value: V; label: string; hint?: string }[]; value: V | null; onChange: (next: V | null) => void;
}) {
  const chosen = options.find((o) => o.value === value);
  return (
    <View style={s.group}>
      <Group title={title} hint={hint}>
        {options.map((o) => <Chip key={o.value} pressed={value === o.value} onPress={() => onChange(value === o.value ? null : o.value)}>{o.label}</Chip>)}
      </Group>
      {chosen?.hint ? <T style={s.hint}>{chosen.hint}</T> : null}
    </View>
  );
}

export function ChipGroup({ title, options, value, onChange }: { title: string; options: string[]; value: string[]; onChange: (next: string[]) => void }) {
  // Keep any saved value that is no longer offered, so saving never silently drops it.
  const all = [...options, ...value.filter((v) => !options.includes(v))];
  return (
    <Group title={<T variant="label">{title}{value.length ? <T variant="small"> · {value.length} chosen</T> : null}</T>}>
      {all.map((o) => <Chip key={o} pressed={value.includes(o)} onPress={() => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o])}>{o}</Chip>)}
    </Group>
  );
}

export function Field({ label, optional, hint, error, children }: { label: string; optional?: boolean; hint?: string; error?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <T variant="label">{label}{optional ? <T variant="small"> (optional)</T> : null}</T>
      {children}
      {error ? <T style={s.error} accessibilityLiveRegion="polite">{error}</T> : hint ? <T style={s.hint}>{hint}</T> : null}
    </View>
  );
}

export function Input({ invalid, style, ...props }: TextInputProps & { invalid?: boolean }) {
  return <TextInput placeholderTextColor={colors.mutedForeground} {...props} style={[s.input, invalid && { borderColor: colors.destructive }, props.multiline && s.area, style]} />;
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => onChange(!checked)} style={[s.check, disabled && { opacity: 0.5 }]}>
      <View style={[s.box, checked && s.boxOn]}>{checked ? <Check size={14} color={colors.primaryForeground} /> : null}</View>
      <T>{label}</T>
    </Pressable>
  );
}

/** A list of short entries typed one at a time, as the web's SubjectInput. */
export function SubjectInput({ value, onChange, label = 'Add a subject', placeholder = 'Type a subject, then Add', max = 20 }: {
  value: string[]; onChange: (next: string[]) => void; label?: string; placeholder?: string; max?: number;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(',').map((x) => x.trim().slice(0, 60)).filter(Boolean);
    const next = [...value];
    for (const p of parts) if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next.slice(0, max));
    setDraft('');
  };
  return (
    <View style={s.subjects}>
      {value.length ? (
        <View style={s.chips}>
          {value.map((x) => (
            <View key={x} style={s.tag}>
              <T style={s.tagText}>{x}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${x}`} onPress={() => onChange(value.filter((y) => y !== x))} hitSlop={8} style={s.tagX}><X size={12} color={colors.foreground} /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={s.row}>
        <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={add} blurOnSubmit={false} returnKeyType="done" placeholder={value.length ? 'Add another' : placeholder}
          placeholderTextColor={colors.mutedForeground} accessibilityLabel={label} style={s.subjectInput} />
        <Button size="sm" variant="outline" onPress={add} disabled={!draft.trim()}>Add</Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  cardIcon: { width: 40, height: 40, borderRadius: radius.lg, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: space.lg, gap: space.xl },
  cardFoot: { gap: space.sm, padding: space.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#efe9df4d' },
  group: { gap: 6 },
  hint: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  error: { fontSize: 13, color: colors.destructive },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontSize: 14, color: colors.foreground },
  field: { gap: 6 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, paddingHorizontal: space.md, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.white },
  area: { minHeight: 80, paddingTop: space.sm, textAlignVertical: 'top' },
  check: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start' },
  box: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  boxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  subjects: { gap: space.sm, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, padding: space.sm, backgroundColor: colors.card },
  subjectInput: { flex: 1, minHeight: 40, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: radius.full, backgroundColor: colors.secondary, paddingLeft: 10, paddingRight: 2, minHeight: 28 },
  tagText: { fontSize: 12 },
  tagX: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});
