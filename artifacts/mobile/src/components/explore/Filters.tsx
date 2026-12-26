import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BarChart3, BookOpen, Calculator, Check, ChevronDown, Compass, FlaskConical, Globe2, HeartPulse, Landmark, LayoutGrid, MessagesSquare, Users, type LucideIcon } from 'lucide-react-native';
import { colors, fonts, touch } from '../../theme';
import { T } from '../../ui/Text';
import { disciplineColors, type DisciplineKey } from '../../shared';

const NAVY = '#20245E';
const NAV_ICON: Record<DisciplineKey, LucideIcon> = {
  tech: BarChart3, education: BookOpen, business: Calculator, environment: Globe2, arts: Landmark,
  languages: MessagesSquare, health: HeartPulse, science: FlaskConical, social: Users, other: Compass,
};

/** The web's FilterSelect: a pill that opens a bottom sheet of options. Active (non-default) values are tinted. */
export function FilterSelect({ value, onChange, options, label, prefix, style }: {
  value: string; onChange: (v: string) => void; options: readonly { k: string; l: string }[]; label: string; prefix?: string; style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const active = value !== options[0].k && !prefix;
  const current = options.find((o) => o.k === value)?.l ?? '';
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${current}`}
        style={[s.select, active && s.selectOn, style]}>
        {prefix ? <T variant="small">{prefix}</T> : null}
        <T numberOfLines={1} style={[s.selectText, { flexShrink: 1 }, active && { color: colors.primary, fontFamily: fonts.bold }]}>{current}</T>
        <ChevronDown size={16} color={colors.mutedForeground} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={s.sheet} onPress={() => {}}>
            <T variant="h3" style={{ marginBottom: 8 }}>{label}</T>
            <ScrollView>
              {options.map((o) => {
                const on = o.k === value;
                return (
                  <Pressable key={o.k} onPress={() => { onChange(o.k); setOpen(false); }} accessibilityRole="radio" accessibilityState={{ selected: on }} style={s.option}>
                    <T style={[s.optionText, on && { fontFamily: fonts.bold, color: colors.primary }]}>{o.l}</T>
                    {on ? <Check size={18} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Discipline chips in a horizontal scroller, with counts. */
export function DisciplineNav({ cats, total, value, onChange }: { cats: [string, number][]; total: number; value: string; onChange: (c: string) => void }) {
  const items = [
    { k: 'All', count: total, Icon: LayoutGrid as LucideIcon },
    ...cats.map(([c, n]) => ({ k: c, count: n, Icon: NAV_ICON[disciplineColors(c).key] })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} accessibilityLabel="Disciplines">
      {items.map(({ k, count, Icon }) => {
        const on = value === k;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
            <Icon size={14} color={on ? '#fff' : colors.mutedForeground} strokeWidth={1.9} />
            <T style={[s.chipText, on && { color: '#fff', fontFamily: fonts.bold }]}>{k}</T>
            <T style={[s.count, on && { color: 'rgba(255,255,255,0.7)' }]}>{count}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  select: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  selectOn: { borderColor: colors.primary, backgroundColor: 'rgba(32,43,111,0.06)' },
  selectText: { fontSize: 14, lineHeight: 20 },
  backdrop: { flex: 1, backgroundColor: 'rgba(22,27,59,0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '80%', backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.rule },
  optionText: { fontSize: 16 },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  chipOn: { backgroundColor: NAVY, borderColor: NAVY },
  chipText: { fontSize: 13, lineHeight: 18 },
  count: { fontSize: 11, color: colors.mutedForeground },
});
