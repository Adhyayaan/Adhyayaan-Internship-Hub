import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useGetSuperadminAiUsageUser, getGetSuperadminAiUsageUserQueryKey, type GetSuperadminAiUsageUserDays } from '@workspace/api-client-react';
import { formatCount, formatIndiaDate, toDateKey } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, space } from '../../../src/theme';
import { T } from '../../../src/ui/Text';
import { BackLink, CardSkeletons, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { AdminHero, IconTile, ListPanel, ListRow, Section } from '../../../src/components/superadmin/Parts';
import { ShareRow } from '../../../src/components/superadmin/ShareRow';
import { roleLabel } from '../../../src/components/superadmin/format';

// Port of SuperadminAiUsagePersonPage (superadmin-ai-usage.tsx): one account's calls, by area and model.

const tokens = (t: { inputTokens: number; outputTokens: number }) => t.inputTokens + t.outputTokens;
const areaLabel = (area: string) => area.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

export default function SuperadminAiUsagePerson() {
  const { userId = '', days } = useLocalSearchParams<{ userId: string; days?: string }>();
  const { user } = useAuth();
  const period = (days === '7' || days === '90' ? Number(days) : 30) as GetSuperadminAiUsageUserDays;
  const params = { userId, days: period };
  const report = useGetSuperadminAiUsageUser(params, { query: { enabled: !!user?.isSuperadmin && !!userId, queryKey: getGetSuperadminAiUsageUserQueryKey(params), placeholderData: (previous) => previous } });
  const r = report.data;
  const who = r ? (r.userId === 'platform' ? 'Platform calls' : r.name || r.email || 'Account removed') : '';
  const total = r ? tokens(r.totals) : 0;

  return (
    <Screen onRefresh={() => report.refetch()} refreshing={report.isRefetching}>
      <BackLink label="AI usage" fallback={'/superadmin/ai-usage' as never} />
      {report.isError && !r ? <ErrorPanel error={report.error} onRetry={() => report.refetch()} />
        : !r ? <CardSkeletons n={2} height={120} />
          : <>
            <AdminHero
              kicker={r.userId === 'platform' ? 'Platform' : `${roleLabel(r.role || 'student')}${r.college ? ` · ${r.college}` : ''}`}
              title={who}
              sub={`${r.email ? `${r.email} · ` : ''}${formatIndiaDate(toDateKey(r.from), true)} to ${formatIndiaDate(toDateKey(r.to), true)}`}
              stats={[['Tokens', formatCount(total)], ['Calls', formatCount(r.totals.calls)], ['Output', formatCount(r.totals.outputTokens)]]}
            />

            <Section kicker="By area" title="What they used AI for">
              {r.areas.length ? (
                <ListPanel>
                  {r.areas.map((a) => <ShareRow key={a.area} title={areaLabel(a.area)} detail={`${formatCount(a.calls)} calls`} value={formatCount(tokens(a))} share={pct(tokens(a), total)} />)}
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

            <Section kicker="Latest first" title="Recent calls" count={r.recent.length}>
              {r.recent.length ? (
                <ListPanel footer={r.recent.length > 25 ? <T variant="small" style={s.more}>Showing the latest 25 of {r.recent.length} calls.</T> : undefined}>
                  {r.recent.slice(0, 25).map((c) => (
                    <ListRow
                      key={c.id}
                      leading={<IconTile icon={Sparkles} tone="navy" size={36} />}
                      title={areaLabel(c.area)}
                      meta={`${formatIndiaDate(toDateKey(c.occurredAt), true)} · ${c.model}`}
                      trailing={<T style={s.value}>{formatCount(c.inputTokens + c.outputTokens)}</T>}
                    />
                  ))}
                </ListPanel>
              ) : <T variant="small">No calls in this period.</T>}
            </Section>
          </>}
      <View style={{ height: space.md }} />
    </Screen>
  );
}

const s = StyleSheet.create({
  value: { fontFamily: fonts.black, fontSize: 15, color: colors.primary },
  more: { textAlign: 'center' },
});
