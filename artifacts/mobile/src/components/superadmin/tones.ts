import { colors } from '../../theme';

/** Badge and icon colours for the superadmin pages: always paired with a text label, never colour alone. */
export const TONE = {
  navy: { bg: '#e4e6f1', fg: colors.primary },
  teal: { bg: colors.ledgerSoft, fg: colors.ledger },
  coral: { bg: '#fbe6e0', fg: '#b93a1b' },
  turmeric: { bg: 'rgba(240,169,25,0.22)', fg: '#7a5200' },
  plum: { bg: '#efe6f3', fg: '#6a4580' },
  neutral: { bg: colors.secondary, fg: colors.mutedForeground },
  danger: { bg: 'rgba(199,35,46,0.1)', fg: colors.destructive },
  solid: { bg: colors.primary, fg: colors.primaryForeground },
} as const;

export type Tone = keyof typeof TONE;

export const ROLE_TONE: Record<string, Tone> = { superadmin: 'solid', admin: 'coral', guide: 'teal', student: 'neutral' };

export const NOTICE_TONE: Record<string, Tone> = { pending: 'turmeric', verified: 'teal', rejected: 'danger', indexed: 'navy' };
