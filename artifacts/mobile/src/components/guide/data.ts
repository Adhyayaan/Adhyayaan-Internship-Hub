import { useMemo } from 'react';
import {
  getGetGuideDashboardQueryKey, getListGuideProjectsQueryKey, getListMentorshipThreadsQueryKey,
  useGetGuideDashboard, useListGuideProjects, useListMentorshipThreads,
} from '@workspace/api-client-react';
import { CheckCircle2, Clock3, FolderGit2, MessagesSquare, NotebookPen, Sparkles, Target, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../lib/auth';
import { summarise, type FlagKind, type Pace } from '../../shared';
import { colors } from '../../theme';
import { CHART, tone } from '../dashboard/chart';

/** The three queries behind the guide dashboard and Students overview (as on the web, so both screens share the cache). */
export function useGuideData() {
  const { user } = useAuth();
  const enabled = !!user?.isGuide;
  const dashboard = useGetGuideDashboard(undefined, { query: { enabled, queryKey: getGetGuideDashboardQueryKey() } });
  const projects = useListGuideProjects(undefined, { query: { enabled, queryKey: getListGuideProjectsQueryKey() } });
  const threads = useListMentorshipThreads({ query: { enabled, queryKey: getListMentorshipThreadsQueryKey() } });
  const summaries = useMemo(() => (dashboard.data?.learners ?? [])
    .map((l) => summarise(l, projects.data?.assignments ?? [], threads.data ?? []))
    .sort((a, b) => b.flags.length - a.flags.length || a.learner.name.localeCompare(b.learner.name)), [dashboard.data, projects.data, threads.data]);
  const refetch = () => { void dashboard.refetch(); void projects.refetch(); void threads.refetch(); };
  const refreshing = dashboard.isRefetching || projects.isRefetching || threads.isRefetching;
  return { user, dashboard, projects, threads, summaries, refetch, refreshing, partial: projects.isError || threads.isError };
}

// PACE in artifacts/adhyayaan/src/components/guide/insights.tsx.
export const PACE: Record<Pace, { label: string; color: string; bg: string; fg: string; icon: LucideIcon }> = {
  behind: { label: 'Behind plan', color: CHART.coral, ...tone.bad, icon: TrendingDown },
  on_track: { label: 'On track', color: CHART.teal, ...tone.good, icon: Target },
  complete: { label: 'Complete', color: CHART.teal, ...tone.good, icon: CheckCircle2 },
  ahead: { label: 'Ahead of plan', color: CHART.navy, ...tone.primary, icon: TrendingUp },
  none: { label: 'No pathway', color: CHART.ink, ...tone.neutral, icon: Clock3 },
};

export const FLAG_ICON: Record<FlagKind, LucideIcon> = { behind: TrendingDown, quiet: NotebookPen, unread: MessagesSquare, overdue: FolderGit2, failed: Sparkles };
export const FLAG_TONE = {
  coral: { bg: '#fdf0ec', border: 'rgba(229,83,46,0.3)', fg: colors.accent },
  turmeric: { bg: 'rgba(240,169,25,0.12)', border: 'rgba(240,169,25,0.5)', fg: colors.primary },
  navy: { bg: 'rgba(32,43,111,0.05)', border: 'rgba(32,43,111,0.2)', fg: colors.primary },
};
export const KPI_TONE = {
  navy: { bg: tone.primary.bg, fg: colors.primary, bar: colors.primary },
  teal: { bg: colors.ledgerSoft, fg: colors.ledger, bar: colors.ledger },
  coral: { bg: tone.bad.bg, fg: colors.accent, bar: colors.accent },
  turmeric: { bg: 'rgba(240,169,25,0.25)', fg: colors.primary, bar: colors.turmeric },
};

/** dd MMM yyyy, as the web's fmtDate (assessment/parts). */
export const fmtDay = (value: string | Date | null | undefined) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

