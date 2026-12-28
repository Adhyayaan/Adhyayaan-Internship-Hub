import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarDays, Clock3, X } from 'lucide-react-native';
import { colors, fonts, radius, space, touch } from '../theme';
import { Button } from './Button';
import { T } from './Text';
import { clockOf, dateKeyOf, pickerDate, pickerLabel } from './picker';

/** A labelled date or time field that opens the phone's own picker. value is YYYY-MM-DD or HH:MM; "" means not set. */
export function PickerField({ label, mode, value, onChange, minimumDate, disabled, placeholder }: {
  label: string; mode: 'date' | 'time'; value: string; onChange: (v: string) => void;
  minimumDate?: Date; disabled?: boolean; placeholder?: string;
}) {
  const [draft, setDraft] = useState<Date | null>(null); // iOS only: the wheel's value until Done
  const write = (d: Date) => onChange(mode === 'date' ? dateKeyOf(d) : clockOf(d));
  const open = () => {
    const start = pickerDate(mode, value);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: start, mode, is24Hour: false, minimumDate, onChange: (e, d) => { if (e.type === 'set' && d) write(d); } });
    } else setDraft(start);
  };
  const Icon = mode === 'date' ? CalendarDays : Clock3;
  const shown = pickerLabel(mode, value);
  return (
    <View style={s.wrap}>
      <T variant="label">{label}</T>
      <View style={[s.box, disabled && s.disabled]}>
        <Pressable onPress={open} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${shown || 'not set'}`} accessibilityHint={`Opens the ${mode} picker`} style={s.press}>
          <Icon size={18} color={colors.mutedForeground} />
          <T numberOfLines={1} style={[s.value, !shown && s.placeholder]}>{shown || placeholder || (mode === 'date' ? 'Choose a date' : 'Choose a time')}</T>
        </Pressable>
        {value && !disabled ? (
          <Pressable onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel={`Clear ${label}`} hitSlop={8} style={s.clear}><X size={16} color={colors.mutedForeground} /></Pressable>
        ) : null}
      </View>
      {Platform.OS === 'ios' ? (
        <Modal visible={!!draft} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
          <Pressable style={s.scrim} onPress={() => setDraft(null)} accessibilityLabel="Cancel" />
          <View style={s.sheet}>
            {draft ? <DateTimePicker value={draft} mode={mode} display={mode === 'date' ? 'inline' : 'spinner'} minimumDate={minimumDate} onChange={(_, d) => d && setDraft(d)} /> : null}
            <Button onPress={() => { if (draft) write(draft); setDraft(null); }}>Done</Button>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  box: { minHeight: touch, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, backgroundColor: colors.card },
  disabled: { opacity: 0.6 },
  press: { flex: 1, minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  value: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.foreground },
  placeholder: { color: colors.mutedForeground },
  clear: { width: 32, height: touch, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: '#0006' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
});
