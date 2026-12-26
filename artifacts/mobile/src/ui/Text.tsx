import { Text as RNText, StyleSheet, type TextProps } from 'react-native';
import { colors, fonts } from '../theme';

type Variant = 'body' | 'muted' | 'small' | 'label' | 'kicker' | 'title' | 'h2' | 'h3' | 'mono';

/** Text in Lato with the web's type scale. `variant` picks the role; `style` adjusts. */
export function T({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  return <RNText {...props} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
  // flexShrink: text in a row wraps inside the screen instead of running off its edge (React Native's default is 0).
  base: { fontFamily: fonts.regular, color: colors.foreground, fontSize: 16, lineHeight: 24, flexShrink: 1 },
  body: {},
  muted: { color: colors.mutedForeground, fontSize: 15, lineHeight: 23 },
  small: { color: colors.mutedForeground, fontSize: 13, lineHeight: 19 },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  // PageHeader kicker: mono, 11px, wide tracking, coral.
  kicker: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 16, letterSpacing: 2.2, textTransform: 'uppercase', color: colors.accent },
  // PageHeader title: font-display, semibold, tight leading, navy.
  title: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 36, letterSpacing: -0.5, color: colors.primary },
  h2: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, color: colors.primary },
  h3: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.primary },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18 },
});
