import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpenText, BriefcaseBusiness, Clapperboard, FileText, GraduationCap, KeyRound, Layers3, ShieldCheck, Sparkles, Sprout, UserRoundCheck, UserRoundX, UsersRound,
} from 'lucide-react-native';
import {
  getGetSuperadminAnalyticsQueryKey, getListSuperadminAccountsQueryKey, useGetSuperadminAnalytics, useListSuperadminAccounts,
  useResetSuperadminGuidePassword, useUpdateSuperadminAccountRole, type ListSuperadminAccountsRole, type SuperadminAccount,
} from '@workspace/api-client-react';
import { errMsg, formatIndiaDate, plural, toDateKey } from '../../../src/shared';
import { useAuth } from '../../../src/lib/auth';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { T } from '../../../src/ui/Text';
import { CardSkeletons, Empty, ErrorPanel } from '../../../src/ui/bits';
import { Screen } from '../../../src/ui/Screen';
import { Avatar, GPanel, HourBars, Kpi, KpiGrid } from '../../../src/components/guide/Parts';
import { Sheet } from '../../../src/components/games/Kit';
import {
  AdminHero, AreaGrid, AreaTile, Badge, CredentialCard, FilterBar, IconTile, ListPanel, ListRow, Notice, OptionSheet, Pager, Section,
} from '../../../src/components/superadmin/Parts';
import { ROLE_TONE } from '../../../src/components/superadmin/tones';
import { num, roleLabel } from '../../../src/components/superadmin/format';

// Port of SuperadminPage in artifacts/adhyayaan/src/pages/superadmin.tsx. Guide accounts are created from Guide overview.

type EditableRole = 'student' | 'admin' | 'superadmin';
const ROLE_OPTIONS: { value: EditableRole; label: string; hint: string }[] = [
  { value: 'student', label: 'Student', hint: 'Learns on the platform. No staff access.' },
  { value: 'admin', label: 'Admin', hint: 'Sees learner progress and reports.' },
  { value: 'superadmin', label: 'Superadmin', hint: 'Full platform access, including roles.' },
];
const ROLE_FILTERS: { id: ListSuperadminAccountsRole; label: string }[] = [
  { id: 'all', label: 'Everyone' }, { id: 'student', label: 'Students' }, { id: 'guide', label: 'Guides' }, { id: 'admin', label: 'Admins' }, { id: 'superadmin', label: 'Superadmins' },
];
const shortDate = (iso: string) => formatIndiaDate(toDateKey(iso), true);
const weekLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export default function SuperadminOverview() {
  const { user } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<ListSuperadminAccountsRole>('all');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<SuperadminAccount | null>(null);
  const [picking, setPicking] = useState<SuperadminAccount | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [credential, setCredential] = useState<{ name: string; email: string; password: string } | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  const analytics = useGetSuperadminAnalytics({ query: { enabled: allowed, queryKey: getGetSuperadminAnalyticsQueryKey() } });
  const params = { search: search || undefined, role, sort: 'joined' as const, dir: 'desc' as const, page };
  const directory = useListSuperadminAccounts(params, { query: { enabled: allowed, queryKey: getListSuperadminAccountsQueryKey(params), placeholderData: (previous) => previous } });
  const updateRole = useUpdateSuperadminAccountRole();
  const resetPassword = useResetSuperadminGuidePassword();

  const refreshAll = () => Promise.all([
    qc.invalidateQueries({ queryKey: getListSuperadminAccountsQueryKey() }),
    qc.invalidateQueries({ queryKey: getGetSuperadminAnalyticsQueryKey() }),
  ]);

  const changeRole = (account: SuperadminAccount, next: EditableRole) => {
    setPicking(null);
    if (account.role === next) return;
    Alert.alert('Change role?', `Change ${account.name}'s role from ${roleLabel(account.role)} to ${roleLabel(next)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Change role',
        onPress: async () => {
          setSavingId(account.id);
          setNotice(null);
          try {
            await updateRole.mutateAsync({ id: account.id, data: { role: next } });
            await refreshAll();
            setNotice({ tone: 'ok', text: `${account.name}'s role is now ${roleLabel(next)}.` });
          } catch (error) {
            setNotice({ tone: 'error', text: `Role could not be changed. ${errMsg(error)}` });
          } finally {
            setSavingId(null);
          }
        },
      },
    ]);
  };

  const issuePassword = (account: SuperadminAccount) => {
    Alert.alert('Issue a new password?', `Issue a new temporary password for ${account.name}? Their current password will stop working, all their sessions end, and they must change it at next sign-in.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Issue password',
        style: 'destructive',
        onPress: async () => {
          setCredential(null);
          setResettingId(account.id);
          setNotice(null);
          try {
            const result = await resetPassword.mutateAsync({ id: account.id });
            setCredential({ name: account.name, email: account.email, password: result.temporaryPassword });
          } catch (error) {
            setNotice({ tone: 'error', text: `A new temporary password could not be issued. ${errMsg(error)}` });
          } finally {
            setResettingId(null);
          }
        },
      },
    ]);
  };

  const a = analytics.data;
  const d = directory.data;
  const pages = d ? Math.max(1, Math.ceil(d.matchCount / Math.max(1, d.pageSize))) : 1;
  const trend = a?.weeklyTrend.slice(-8).map((w) => ({ label: weekLabel(w.weekStart), hours: w.loggedHours })) ?? [];
  const self = open?.id === user?.id;

  return (
    <Screen onRefresh={() => { analytics.refetch(); directory.refetch(); }} refreshing={analytics.isRefetching || directory.isRefetching}>
      <AdminHero
        kicker="Platform operations"
        title="Platform overview"
        sub="Internship progress, account access and guide cover, at a glance."
        stats={a ? [['Students', num(a.studentCount)], ['Guides', num(a.guideCount)], ['Active', num(a.activeEnrollmentCount)]] : undefined}
      />

      {analytics.isLoading ? <CardSkeletons n={2} height={120} />
        : analytics.isError || !a ? <ErrorPanel error={analytics.error} onRetry={() => analytics.refetch()} />
          : <>
            {a.unassignedActiveEnrollmentCount ? (
              <View style={s.alert}>
                <IconTile icon={UserRoundX} tone="coral" size={40} />
                <View style={s.flex}>
                  <T style={s.alertTitle}>{plural(a.unassignedActiveEnrollmentCount, 'active enrolment')} without a guide</T>
                  <T variant="small">These learners have no one to review their logbook or projects.</T>
                </View>
                <Button size="sm" variant="accent" onPress={() => router.push({ pathname: '/superadmin/enrollments', params: { filter: 'unassigned' } } as never)}>Review</Button>
              </View>
            ) : (
              <Notice tone="ok">Every active enrolment has a guide.</Notice>
            )}

            <KpiGrid>
              <Kpi tone="teal" icon={Sprout} label="Active this week" value={num(a.activeLearnersLast7Days)} detail="learners who logged work in 7 days" />
              <Kpi tone="navy" icon={Layers3} label="Hours logged" value={num(a.loggedPracticalHours)} detail="practical hours, all time" />
              <Kpi tone="turmeric" icon={GraduationCap} label="Completed" value={num(a.completedEnrollmentCount)} detail={`of ${num(a.enrollmentCount)} enrolments`} />
              <Kpi tone="coral" icon={FileText} label="Saved reports" value={num(a.savedReportCount)} detail={`${num(a.adminReportViews + a.guideReportViews)} report views`} />
            </KpiGrid>

            {trend.length ? (
              <GPanel kicker="Last 8 weeks" title="Practical hours per week" icon={Layers3}>
                <HourBars data={trend} label={`Practical hours per week: ${trend.map((w) => `${w.label} ${w.hours}`).join(', ')}`} every={2} />
              </GPanel>
            ) : null}

            <Section kicker="Workspace" title="Manage the platform">
              <AreaGrid>
                <AreaTile icon={GraduationCap} tone="navy" label="Enrolments" detail={`${num(a.activeEnrollmentCount)} active`} href="/superadmin/enrollments" />
                <AreaTile icon={UserRoundCheck} tone="teal" label="Guides" detail={`${num(a.guideCount)} guides`} href="/superadmin/guides" />
                <AreaTile icon={BookOpenText} tone="turmeric" label="Courses" detail="Books and modules" href="/superadmin/courses" />
                <AreaTile icon={BriefcaseBusiness} tone="coral" label="JobHunt" detail="Review notices" href="/superadmin/jobhunt" />
                <AreaTile icon={Clapperboard} tone="plum" label="Reels" detail="Hide or show" href="/superadmin/reels" />
                <AreaTile icon={Sparkles} tone="navy" label="AI usage" detail="Calls and tokens" href="/superadmin/ai-usage" />
              </AreaGrid>
            </Section>

            <Section kicker="Access" title="Recent role changes">
              {a.recentRoleChanges.length ? (
                <ListPanel>
                  {a.recentRoleChanges.slice(0, 5).map((r) => (
                    <ListRow
                      key={r.id}
                      leading={<IconTile icon={ShieldCheck} tone="navy" size={36} />}
                      title={`${r.targetName ?? 'An account'} is now ${roleLabel(r.newRole)}`}
                      meta={`Was ${roleLabel(r.previousRole)} · by ${r.actorName ?? 'someone'} · ${shortDate(r.createdAt)}`}
                    />
                  ))}
                </ListPanel>
              ) : <T variant="small">No role changes yet.</T>}
            </Section>
          </>}

      <Section kicker="Directory" title="Accounts" count={d ? num(d.matchCount) : undefined}>
        <FilterBar
          search={search} onSearch={(v) => { setSearch(v); setPage(1); }} placeholder="Name, email or college" searchLabel="Search accounts"
          value={role} options={ROLE_FILTERS} onChange={(v) => { setRole(v); setPage(1); }} filterLabel="Role"
        />
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        {credential ? (
          <CredentialCard {...credential} note="Shown once. The old password no longer works. Share it through a secure channel." onDismiss={() => setCredential(null)} />
        ) : null}

        {directory.isError && !d ? <ErrorPanel error={directory.error} onRetry={() => directory.refetch()} />
          : !d ? <CardSkeletons n={3} height={72} />
            : d.accounts.length === 0 ? <Empty title={search || role !== 'all' ? 'No accounts match' : 'No accounts yet'} body="Try another name, college or role." />
              : <View style={{ opacity: directory.isFetching ? 0.6 : 1 }}>
                <ListPanel footer={pages > 1 ? <Pager page={d.page} pages={pages} onPage={setPage} busy={directory.isFetching} /> : undefined}>
                  {d.accounts.map((acc) => (
                    <ListRow
                      key={acc.id}
                      onPress={() => setOpen(acc)}
                      label={`${acc.name}, ${roleLabel(acc.role)}. Open account`}
                      leading={<Avatar name={acc.name} size={40} />}
                      title={`${acc.name}${acc.id === user?.id ? ' (you)' : ''}`}
                      meta={`${acc.email}\n${acc.college || 'No college on file'} · ${plural(acc.enrollmentCount, 'enrolment')}`}
                      trailing={<Badge text={savingId === acc.id ? 'Saving…' : roleLabel(acc.role)} tone={ROLE_TONE[acc.role] ?? 'neutral'} />}
                    />
                  ))}
                </ListPanel>
              </View>}
      </Section>

      <Sheet open={!!open} onClose={() => setOpen(null)}>
        {open ? (
          <>
            <View style={s.sheetHead}>
              <Avatar name={open.name} size={56} />
              <View style={s.flex}>
                <T variant="h3">{open.name}{self ? ' (you)' : ''}</T>
                <T variant="small" numberOfLines={1}>{open.email}</T>
                <Badge text={roleLabel(open.role)} tone={ROLE_TONE[open.role] ?? 'neutral'} />
              </View>
            </View>
            <View style={s.facts}>
              <Fact label="College" value={open.college || 'Not on file'} />
              <Fact label="Discipline" value={open.discipline || 'Not on file'} />
              <Fact label="Enrolments" value={String(open.enrollmentCount)} />
              <Fact label="Joined" value={shortDate(open.createdAt)} />
            </View>
            {self ? <T variant="small">You cannot change your own role.</T>
              : open.role === 'guide' ? <T variant="small">Guide roles are managed from Guide overview.</T>
                : <Button icon={ShieldCheck} disabled={savingId === open.id} onPress={() => { setPicking(open); setOpen(null); }}>Change role</Button>}
            {open.role === 'guide' ? (
              <Button variant="outline" icon={KeyRound} loading={resettingId === open.id} disabled={!!resettingId} onPress={() => { const acc = open; setOpen(null); issuePassword(acc); }}>Issue a new password</Button>
            ) : null}
            <Button variant="ghost" onPress={() => setOpen(null)}>Close</Button>
          </>
        ) : null}
      </Sheet>

      <OptionSheet<EditableRole>
        open={!!picking}
        title={picking ? `Role for ${picking.name}` : 'Role'}
        options={ROLE_OPTIONS}
        current={picking?.role as EditableRole | undefined}
        onPick={(next) => picking && changeRole(picking, next)}
        onClose={() => setPicking(null)}
      />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.fact}>
      <T style={s.factLabel}>{label.toUpperCase()}</T>
      <T style={s.factValue} numberOfLines={2}>{value}</T>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 4 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fdf0ec', borderWidth: 1, borderColor: 'rgba(229,83,46,0.35)', borderRadius: radius.card, padding: space.lg },
  alertTitle: { fontFamily: fonts.black, fontSize: 15, lineHeight: 20, color: colors.foreground },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.secondary, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  factLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: colors.mutedForeground },
  factValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.foreground },
});
