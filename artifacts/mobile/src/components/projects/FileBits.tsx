import { Pressable, StyleSheet, View } from 'react-native';
import { AlertCircle, Archive, FileText, UploadCloud, X } from 'lucide-react-native';
import { fileExtension, fileSize } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { FileTypeBadges } from './Visuals';

/** The web's dashed drop area; on a phone it opens the file picker. */
export function FileChooser({ onPress, disabled, hint, badges }: { onPress: () => void; disabled?: boolean; hint: string; badges?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel="Choose files or a ZIP archive" accessibilityHint={hint}
      style={({ pressed }) => [s.drop, badges && s.dropTall, pressed && s.pressed, disabled && s.off]}>
      {badges ? <FileTypeBadges /> : <UploadCloud size={24} color={colors.accent} />}
      <T style={s.dropTitle}>Choose files or a ZIP archive</T>
      <T variant="small" style={s.center}>{hint}</T>
    </Pressable>
  );
}

/** One file: a chosen one (with Remove) or a saved one. */
export function FileRow({ name, size, archive, onRemove, dashed, disabled }: { name: string; size: number; archive?: boolean; onRemove?: () => void; dashed?: boolean; disabled?: boolean }) {
  const Icon = (archive ?? fileExtension(name) === '.zip') ? Archive : FileText;
  return (
    <View style={[s.row, dashed && s.rowDashed]}>
      <Icon size={16} color={colors.accent} />
      <T numberOfLines={1} style={s.name}>{name}</T>
      <T variant="small" style={s.size}>{fileSize(size)}</T>
      {onRemove ? (
        <Pressable onPress={onRemove} disabled={disabled} accessibilityRole="button" accessibilityLabel={`Remove ${name}`} hitSlop={10} style={s.remove}>
          <X size={16} color={colors.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function FormError({ children }: { children: string }) {
  return (
    <View accessibilityRole="alert" style={s.error}>
      <AlertCircle size={16} color={colors.destructive} style={s.errorIcon} />
      <T variant="small" style={s.errorText}>{children}</T>
    </View>
  );
}

const s = StyleSheet.create({
  center: { textAlign: 'center' },
  drop: {
    minHeight: 112, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg, paddingVertical: space.lg, gap: 4,
  },
  dropTall: { minHeight: 144, gap: 6 },
  dropTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, marginTop: 4 },
  pressed: { backgroundColor: '#eee7d866', borderColor: '#202b6f80' },
  off: { opacity: 0.6 },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.sm, backgroundColor: '#eee7d899', paddingHorizontal: space.md },
  rowDashed: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  name: { flex: 1, fontSize: 14 },
  size: { fontSize: 12 },
  remove: { padding: 4 },
  error: { flexDirection: 'row', gap: space.sm, borderRadius: radius.sm, backgroundColor: '#c7232e1a', padding: space.md },
  errorIcon: { marginTop: 2 },
  errorText: { flex: 1, color: colors.destructive },
});
