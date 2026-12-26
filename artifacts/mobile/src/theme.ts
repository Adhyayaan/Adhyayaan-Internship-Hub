import { Platform } from 'react-native';

// The web tokens in artifacts/adhyayaan/src/index.css (:root), converted from HSL to hex. Keep them in step.
export const colors = {
  background: '#f8f4ed',
  foreground: '#161b3b',
  border: '#e0d9cc',
  card: '#fdfbf7',
  cardForeground: '#161b3b',
  sidebar: '#161c46',
  sidebarForeground: '#f3ede2',
  sidebarBorder: '#2b315a',
  sidebarAccent: '#262d59',
  primary: '#202b6f',
  primaryForeground: '#fcf9f3',
  secondary: '#eee7d8',
  secondaryForeground: '#1c224a',
  muted: '#ede8de',
  mutedForeground: '#5c607a',
  accent: '#e5532e',
  accentForeground: '#fcf9f3',
  destructive: '#c7232e',
  destructiveForeground: '#fcf9f3',
  input: '#d3cabb',
  ring: '#e5532e',
  chart1: '#202b6f',
  chart2: '#e5532e',
  chart3: '#f0a919',
  chart4: '#378172',
  chart5: '#7c568f',
  ledger: '#2c6d6a',
  ledgerSoft: '#e4f2f1',
  turmeric: '#f0a919',
  paper: '#fcf9f3',
  rule: '#e6ded1',
  white: '#ffffff',
  // Course groups' own greens (--support-moss, --support-wash).
  supportMoss: '#346a5c',
  supportWash: '#e5f0ed',
} as const;

// Lato is the interface font (design.md). Weights map to the loaded font files.
export const fonts = {
  regular: 'Lato_400Regular',
  bold: 'Lato_700Bold',
  black: 'Lato_900Black',
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;

export const radius = { sm: 8, md: 10, lg: 14, card: 18, full: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** The web's .ink-card shadow: a hairline plus a soft navy drop. */
export const inkShadow = Platform.select({
  ios: { shadowColor: colors.primary, shadowOpacity: 0.12, shadowRadius: 15, shadowOffset: { width: 0, height: 8 } },
  default: { elevation: 2 },
});

/** Smallest comfortable touch target (design.md). */
export const touch = 44;
