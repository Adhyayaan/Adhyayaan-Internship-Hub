import { colors } from '../../theme';
import type { ModuleRowState } from '../../shared';

// CHART in artifacts/adhyayaan/src/components/guide/insights.tsx and PLAN_STATE in dashboard/charts.tsx.
export const CHART = { navy: '#3a4aa8', teal: '#009486', coral: '#e5532e', grid: colors.border, ink: colors.mutedForeground };

export const PLAN_STATE: Record<ModuleRowState, { label: string; color: string }> = {
  done: { label: 'Done', color: CHART.navy },
  current: { label: 'This window', color: CHART.teal },
  overdue: { label: 'Overdue', color: CHART.coral },
  upcoming: { label: 'Scheduled', color: 'rgba(92,96,122,0.3)' },
};

export const tone = {
  good: { bg: colors.ledgerSoft, fg: colors.ledger },
  bad: { bg: '#fbe6e0', fg: '#ad3a1f' },
  neutral: { bg: colors.secondary, fg: colors.mutedForeground },
  primary: { bg: '#e4e6f1', fg: colors.primary },
};
