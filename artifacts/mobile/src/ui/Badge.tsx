import { StyleSheet, View } from 'react-native';
import { colors, fonts } from '../theme';
import { T } from './Text';

type Variant = 'default' | 'secondary' | 'destructive' | 'outline' | 'accent' | 'ledger';

const look: Record<Variant, { bg: string; fg: string; border: string }> = {
  default: { bg: colors.primary, fg: colors.primaryForeground, border: colors.primary },
  secondary: { bg: colors.secondary, fg: colors.secondaryForeground, border: colors.secondary },
  destructive: { bg: colors.destructive, fg: colors.destructiveForeground, border: colors.destructive },
  outline: { bg: 'transparent', fg: colors.foreground, border: colors.border },
  accent: { bg: '#fbe3dc', fg: '#a8361a', border: '#fbe3dc' },
  ledger: { bg: colors.ledgerSoft, fg: colors.ledger, border: colors.ledgerSoft },
};

/** The web's shadcn Badge. */
export function Badge({ children, variant = 'default' }: { children: string; variant?: Variant }) {
  const l = look[variant];
  return (
    <View style={[styles.badge, { backgroundColor: l.bg, borderColor: l.border }]}>
      <T numberOfLines={1} style={[styles.text, { color: l.fg }]}>{children}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 2 },
  text: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18 },
});
