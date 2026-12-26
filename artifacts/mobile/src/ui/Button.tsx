import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors, fonts, radius, touch } from '../theme';
import { T } from './Text';

type Variant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link' | 'accent';
type Size = 'default' | 'sm' | 'lg' | 'icon';

const look: Record<Variant, { bg: string; fg: string; border: string }> = {
  default: { bg: colors.primary, fg: colors.primaryForeground, border: colors.primary },
  destructive: { bg: colors.destructive, fg: colors.destructiveForeground, border: colors.destructive },
  outline: { bg: 'transparent', fg: colors.foreground, border: colors.input },
  secondary: { bg: colors.secondary, fg: colors.secondaryForeground, border: colors.secondary },
  ghost: { bg: 'transparent', fg: colors.foreground, border: 'transparent' },
  link: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  accent: { bg: colors.accent, fg: colors.accentForeground, border: colors.accent },
};

/** The web's shadcn Button: same variants and sizes, with a 44 px touch area. */
export function Button({
  children, onPress, variant = 'default', size = 'default', icon: Icon, disabled, loading, label, style,
}: {
  children?: ReactNode;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  disabled?: boolean;
  loading?: boolean;
  /** Accessible name; required for icon-only buttons. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const l = look[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      hitSlop={size === 'sm' ? 6 : 0}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.sm,
        size === 'lg' && styles.lg,
        size === 'icon' && styles.icon,
        { backgroundColor: l.bg, borderColor: l.border },
        off && styles.off,
        pressed && styles.pressed,
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={l.fg} /> : Icon ? <Icon size={16} color={l.fg} /> : null}
      {typeof children === 'string' ? (
        <T style={[styles.text, size === 'sm' && styles.smText, { color: l.fg }, variant === 'link' && styles.link]}>{children}</T>
      ) : children ? <View style={styles.shrink}>{children}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touch, paddingHorizontal: 16, borderRadius: radius.md, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6,
  },
  sm: { minHeight: 36, paddingHorizontal: 12 },
  lg: { minHeight: 50, paddingHorizontal: 28 },
  icon: { width: touch, paddingHorizontal: 0 },
  text: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  shrink: { flexShrink: 1 },
  smText: { fontSize: 13 },
  link: { textDecorationLine: 'underline' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
});
