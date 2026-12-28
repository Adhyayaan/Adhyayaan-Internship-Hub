import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Gauge, TrendingDown, TrendingUp } from 'lucide-react-native';
import { getGetSuperadminAiUsageQueryKey, useGetSuperadminAiUsage, type GetSuperadminAiUsageDays } from '@workspace/api-client-react';
import { formatCount, formatIndiaDate, toDateKey } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, space } from '../../../src/theme';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { Avatar, GPanel, Kpi, KpiGrid } from '../../../src/components/guide/Parts';
import { AdminHero, FilterBar, IconTile, ListPanel, ListRow, Section } from '../../../src/components/superadmin/Parts';
import { ShareRow } from '../../../src/components/superadmin/ShareRow';
import { roleLabel } from '../../../src/components/superadmin/format';

// Port of SuperadminAiUsagePage (superadmin-ai-usage.tsx). Token counts come from the AI service's usage events.

type Days = '7' | '30' | '90';
const PERIODS: { id: Days; label: string }[] = [{ id: '7', label: 'Last 7 days' }, { id: '30', label: 'Last 30 days' }, { id: '90', label: 'Last 90 days' }];
const tokens = (t: { inputTokens: number; outputTokens: number }) => t.inputTokens + t.outputTokens;
const areaLabel = (area: string) => area.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);
const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

export default function SuperadminAiUsage() {
  const { user } = useAuth();
  const [days, setDays] = useState<Days>('30');
  const params = { days: Number(days) as GetSuperadminAiUsageDays };
  const report = useGetSuperadminAiUsage(params, { query: { enabled: !!user?.isSuperadmin, queryKey: getGetSuperadminAiUsageQueryKey(params), placeholderData: (previous) => previous } });
  const r = report.data;
  const total = r ? tokens(r.totals) : 0;
  const busiest = r?.daily.length ? r.daily.reduce((a, b) => (tokens(b) > tokens(a) ? b : a)) : null;
  const peak = busiest ? Math.max(1, tokens(busiest)) : 1;
  const delta = r ? change(total, tokens(r.previous)) : null;

  return (
    <Screen onRefresh={() => report.refetch()} refreshing={report.isRefetching}>
      <BackLink label="Back" fallback={'/superadmin' as never} />
      <AdminHero
        kicker="Platform"
        title="AI usage"
        sub="Calls and tokens across Adhya, the coach and the other AI tools. Platform jobs are counted on their own."
        stats={r ? [['Tokens', formatCount(total)], ['Calls', formatCount(r.totals.calls)], ['People', formatCount(r.people)]] : undefined}
      />
      <FilterBar value={days} options={PERIODS} onChange={setDays} filterLabel="Period" />

      {report.isError && !r ? <ErrorPanel error={report.error} onRetry={() => report.refetch()} />
        : !r ? <CardSkeletons n={3} height={120} />
          : <View style={{ gap: space.lg, opacity: report.isFetching ? 0.6 : 1 }}>
            <KpiGrid>
              <Kpi tone={delta !== null && delta > 0 ? 'coral' : 'teal'} icon={delta !== null && delta < 0 ? TrendingDown : TrendingUp} label="Change"
                value={delta === null ? '—' : `${delta >= 0 ? '+' : ''}${delta}%`} detail={delta === null ? 'no earlier period to compare' : `tokens against the previous ${r.days} days`} />
              <Kpi tone="turmeric" icon={Gauge} label="Busiest day" value={busiest ? formatCount(tokens(busiest)) : '—'} detail={busiest ? `tokens on ${formatIndiaDate(toDateKey(busiest.day), true)}` : 'no calls yet'} />
            </KpiGrid>

            <GPanel kicker="Every day" title="Tokens per day" icon={Gauge}>
              <View style={s.bars} accessibilityRole="image" accessibilityLabel={`Tokens per day over ${r.days} days, busiest day ${formatCount(peak)} tokens`}>
                {r.daily.map((d) => (
                  <View key={d.day} style={s.barCol}>
                    <View style={[s.bar, { height: Math.max(2, (tokens(d) / peak) * 120), backgroundColor: d === busiest ? colors.accent : colors.primary }]} />
                  </View>
                ))}
              </View>
              <View style={s.axis}>
                <T variant="small">{formatIndiaDate(toDateKey(r.from), true)}</T>
                <T variant="small">{formatIndiaDate(toDateKey(r.to), true)}</T>
              </View>
            </GPanel>

            <Section kicker="By area" title="Where the tokens go">
              {r.areas.length ? (
                <ListPanel>
                  {r.areas.map((a) => <ShareRow key={a.area} title={areaLabel(a.area)} detail={`${formatCount(a.calls)} calls · ${formatCount(a.people)} people`} value={formatCount(tokens(a))} share={pct(tokens(a), total)} />)}
                </ListPanel>
              ) : <T variant="small">No AI calls in this period.</T>}
            </Section>

            <Section kicker="By model" title="Models">
              {r.models.length ? (
                <ListPanel>
                  {r.models.map((m) => <ShareRow key={`${m.provider}/${m.model}`} title={m.model} detail={`${m.provider} · ${formatCount(m.calls)} calls`} value={formatCount(tokens(m))} share={pct(tokens(m), total)} color={colors.ledger} />)}
                </ListPanel>
              ) : <T variant="small">No model calls in this period.</T>}
            </Section>

            <Section kicker="Heaviest users" title="People" count={r.users.length}>
              {r.users.length ? (
                <ListPanel>
                  {r.users.map((u) => {
                    const platform = u.userId === 'platform';
                    const name = platform ? 'Platform calls' : u.name || u.email || 'Account removed';
                    return (
                      <ListRow
                        key={u.userId}
                        onPress={() => router.push({ pathname: '/superadmin/ai-usage/[userId]', params: { userId: u.userId, days } } as never)}
                        label={`${name}, ${formatCount(tokens(u))} tokens. Open details`}
                        leading={platform ? <IconTile icon={Gauge} tone="navy" size={40} /> : <Avatar name={name} size={40} />}
                        title={name}
                        meta={`${u.role ? roleLabel(u.role) : 'Platform'} · ${formatCount(u.calls)} calls · mostly ${areaLabel(u.topArea)}`}
                        trailing={<T style={s.value}>{formatCount(tokens(u))}</T>}
                      />
                    );
                  })}
                </ListPanel>
              ) : <Empty title="No one used AI yet" body="Usage appears here once people ask Adhya or the coach." />}
            </Section>
          </View>}
    </Screen>
  );
}

const s = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 124 },
  barCol: { flex: 1, justifyContent: 'flex-end', height: '100%' },
  bar: { width: '100%', borderRadius: 3 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  value: { fontFamily: fonts.black, fontSize: 15, color: colors.primary },
});
