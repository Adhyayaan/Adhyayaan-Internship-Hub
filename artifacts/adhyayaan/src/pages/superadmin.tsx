import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ArrowRight, BookOpenCheck, ChartNoAxesCombined, Check, ChevronDown, CircleAlert, Clock3, Copy, FileText, GraduationCap, History, KeyRound, Lock, Search, ShieldAlert, ShieldCheck, Sprout, Users, UserCog, UserRoundCheck, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  getGetSuperadminAnalyticsQueryKey,
  getListSuperadminAccountsQueryKey,
  useGetSuperadminAnalytics,
  useListSuperadminAccounts,
  useResetSuperadminGuidePassword,
  useUpdateSuperadminAccountRole,
  type ListSuperadminAccountsSort as AccountSort,
  type SuperadminAccount,
  type SuperadminAnalytics,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { CHART, ChartTip, Kpi, Panel, fromKey, shortDay } from '@/components/guide/insights';
import { PeopleTable, PersonCell, TwoLine, type SortState } from '@/components/app/people-table';
import { FilterChips, HeroLink, Legend, Meter, OpsHero, SectionHead, SplitBar, SuperadminGate, num, plural, share } from '@/components/superadmin/parts';

type RoleFilter = 'all' | 'student' | 'admin' | 'guide' | 'superadmin';
type EditableRole = 'student' | 'admin' | 'superadmin';
const roles: { value: RoleFilter; label: string }[] = [
  { value: 'all', label: 'All accounts' },
  { value: 'student', label: 'Students' },
  { value: 'admin', label: 'Admins' },
  { value: 'guide', label: 'Guides' },
  { value: 'superadmin', label: 'Superadmins' },
];

const formatCount = num;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function roleLabel(role: string) {
  return role === 'superadmin' ? 'Superadmin' : role.charAt(0).toUpperCase() + role.slice(1);
}

function RoleBadge({ role, testId }: { role: string; testId: string }) {
  const style = role === 'superadmin'
    ? 'bg-primary text-primary-foreground'
    : role === 'admin'
      ? 'bg-accent/10 text-accent'
      : role === 'guide'
        ? 'ledger-chip'
        : 'bg-secondary text-secondary-foreground';
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${style}`} data-testid={testId}>{roleLabel(role)}</span>;
}

const ROLE_TONE: Record<string, string> = {
  superadmin: 'border-primary bg-primary text-primary-foreground',
  admin: 'border-accent/30 bg-accent/10 text-accent',
  guide: 'border-[hsl(var(--ledger)/.3)] bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]',
  student: 'border-border bg-secondary text-secondary-foreground',
};

function YouTag() {
  return <span className="shrink-0 rounded-full bg-[hsl(var(--turmeric)/.25)] px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-primary">You</span>;
}

/** The role shown as a coloured pill that is also the control to change it. */
function RoleSelect({ account, self, saving, onChange, testid }: { account: SuperadminAccount; self: boolean; saving: boolean; onChange: (role: EditableRole) => void; testid: string }) {
  const locked = self || saving;
  return (
    <span className="relative inline-flex" title={self ? 'You cannot change your own role' : undefined}>
      <select aria-label={`Role for ${account.name}`} value={account.role} disabled={locked} onChange={(e) => onChange(e.target.value as EditableRole)}
        className={`h-8 cursor-pointer appearance-none rounded-full border pl-3 pr-7 text-xs font-bold outline-none transition-shadow hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70 ${ROLE_TONE[account.role] ?? ROLE_TONE.student}`} data-testid={testid}>
        {account.role === 'guide' && <option value="guide" disabled>Guide</option>}
        {(['student', 'admin', 'superadmin'] as EditableRole[]).map((r) => <option key={r} value={r} className="bg-card text-foreground">{roleLabel(r)}</option>)}
      </select>
      {saving ? <span className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
        : self ? <Lock className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2" aria-hidden />
          : <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2" aria-hidden />}
      {saving && <span className="sr-only" role="status">Saving role</span>}
    </span>
  );
}

function GuidePasswordButton({ account, busy, issuing, onIssue, testid }: { account: SuperadminAccount; busy: boolean; issuing: boolean; onIssue: () => void; testid: string }) {
  return (
    <button type="button" onClick={onIssue} disabled={busy} aria-label={`Issue a new temporary password for ${account.name}`}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 text-xs font-semibold text-primary transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" data-testid={testid}>
      <KeyRound className="h-3.5 w-3.5" />{issuing ? 'Issuing…' : 'New password'}
    </button>
  );
}

export default function SuperadminPage() {
  useTitle('Superadmin workspace');
  const { user } = useAuth();
  const allowed = !!user?.isSuperadmin;
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<RoleFilter>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortState<AccountSort>>({ key: 'joined', dir: 'desc' });
  const [notice, setNotice] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resettingGuideId, setResettingGuideId] = useState<string | null>(null);
  const [resetCredential, setResetCredential] = useState<{ name: string; email: string; password: string } | null>(null);
  const [resetError, setResetError] = useState('');
  const [resetPasswordCopied, setResetPasswordCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const params = { search: search || undefined, role, sort: sort.key, dir: sort.dir, page };
  const analytics = useGetSuperadminAnalytics({ query: { enabled: allowed, queryKey: getGetSuperadminAnalyticsQueryKey() } });
  const directory = useListSuperadminAccounts(params, { query: { enabled: allowed, queryKey: getListSuperadminAccountsQueryKey(params), placeholderData: (previous) => previous } });
  const updateRole = useUpdateSuperadminAccountRole();
  const resetGuidePassword = useResetSuperadminGuidePassword();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  const clearFilters = () => { setDraft(''); setSearch(''); setRole('all'); setPage(1); };
  const onSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setSearch(value.trim().slice(0, 120)); setPage(1); }, 300);
  };
  const changeRole = async (account: SuperadminAccount, nextRole: EditableRole) => {
    if (account.role === nextRole || account.id === user?.id) return;
    const guideNote = account.role === 'guide'
      ? ' Their active learner assignments will become unassigned so the guide pool can reassign them.'
      : '';
    const message = `Change ${account.name}'s role from ${roleLabel(account.role)} to ${roleLabel(nextRole)}?${guideNote}`;
    if (!window.confirm(message)) return;
    setSavingId(account.id);
    setNotice('');
    try {
      await updateRole.mutateAsync({ id: account.id, data: { role: nextRole } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListSuperadminAccountsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetSuperadminAnalyticsQueryKey() }),
      ]);
      setNotice(`${account.name}'s role is now ${roleLabel(nextRole)}.`);
    } catch (error) {
      setNotice(`Role could not be changed. ${errMsg(error)}`);
    } finally {
      setSavingId(null);
    }
  };
  const issueGuideTemporaryPassword = async (account: SuperadminAccount) => {
    const confirmed = window.confirm(
      `Issue a new temporary password for ${account.name}? Their current password will stop working, all active sessions will be signed out, and they must change the new password at next sign-in.`,
    );
    if (!confirmed) return;

    setResetCredential(null);
    setResetPasswordCopied(false);
    setResetError('');
    setResettingGuideId(account.id);
    try {
      const result = await resetGuidePassword.mutateAsync({ id: account.id });
      setResetCredential({ name: account.name, email: account.email, password: result.temporaryPassword });
    } catch (error) {
      setResetError(`A new temporary password could not be issued. ${errMsg(error)}`);
    } finally {
      setResettingGuideId(null);
    }
  };
  const copyResetPassword = async () => {
    if (!resetCredential) return;
    try {
      await navigator.clipboard.writeText(resetCredential.password);
      setResetPasswordCopied(true);
    } catch {
      setResetPasswordCopied(false);
      setResetError('Copy was not available in this browser. Select the temporary password and copy it manually.');
    }
  };

  const gate = SuperadminGate({ next: '/superadmin' });
  if (gate || !allowed) return gate;
  const a = analytics.data;
  const d = directory.data;
  const roleCounts: Record<RoleFilter, number | undefined> = { all: a?.totalAccounts, student: a?.studentCount, admin: a?.adminCount, guide: a?.guideCount, superadmin: a?.superadminCount };

  return <div className="min-w-0 space-y-5">
    <OpsHero
      kicker="Platform operations" icon={<KeyRound className="h-4 w-4" />} title="Platform overview" testid="text-superadmin-title"
      summary={a ? <>{plural(a.studentCount, 'student')} · {plural(a.activeEnrollmentCount, 'active enrolment')} · {a.unassignedActiveEnrollmentCount ? `${plural(a.unassignedActiveEnrollmentCount, 'enrolment')} waiting for a guide` : 'every active enrolment has a guide'}.</> : 'Internship progress, account access and the people supporting each pathway.'}
      stats={a ? [
        { label: 'Accounts', value: num(a.totalAccounts), testid: 'hero-accounts' },
        { label: 'Learning this week', short: 'Active 7d', value: num(a.activeLearnersLast7Days), testid: 'hero-active' },
        { label: 'Hours logged', short: 'Hours', value: num(a.loggedPracticalHours), testid: 'hero-hours' },
      ] : undefined}
      actions={<>
        <HeroLink href="/superadmin/enrollments" icon={<GraduationCap className="h-4 w-4" />} testid="link-superadmin-enrollments">Student enrolments</HeroLink>
        <HeroLink href="/superadmin/guides" icon={<UserRoundCheck className="h-4 w-4" />} testid="link-superadmin-guides">Guide overview</HeroLink>
        <HeroLink href="/superadmin/courses" icon={<BookOpenCheck className="h-4 w-4" />} testid="link-superadmin-courses">Course library</HeroLink>
      </>}
    />

    {analytics.isLoading ? <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Loading platform overview" aria-busy="true">{[0, 1, 2, 3].map((i) => <SkeletonBlock key={i} className="h-32" />)}</section>
      : analytics.isError || !a ? <ErrorPanel title="Platform overview is unavailable" message={errMsg(analytics.error)} onRetry={() => analytics.refetch()} />
        : <PlatformInsights a={a} />}

    <section aria-labelledby="accounts-heading" className="space-y-3">
      <SectionHead index="03" kicker="Access" title="Account roles" id="accounts-heading"
        aside={<span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5 text-accent" />Every role change is recorded</span>} />
      <p className="-mt-1 text-sm text-muted-foreground">Search the directory and grant or remove admin access with care. Guide accounts are created from Guide overview.</p>
      {notice && <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${notice.startsWith('Role could not') ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`} data-testid="status-role-change">{notice}</p>}
      {resetError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="text-guide-password-reset-error">{resetError}</p>}
      {resetCredential && <section className="ink-card space-y-4 border-accent/30 p-4 sm:p-5" aria-label="New guide temporary password" data-testid="panel-guide-password-reset">
        <div className="flex items-start gap-3 rounded-xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[hsl(var(--ledger))]" />
          <div className="min-w-0"><p className="font-bold text-primary">New temporary password issued for {resetCredential.name}</p><p className="mt-1 break-all text-sm text-muted-foreground">{resetCredential.email}</p></div>
        </div>
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-primary"><ShieldAlert className="h-4 w-4 text-accent" />Temporary password — show once</p>
          <p className="mt-1 text-sm text-muted-foreground">The old password no longer works. The guide must change this password at next sign-in. Share it through a secure channel.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <code className="flex min-h-11 min-w-0 flex-1 select-all items-center break-all rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-primary" data-testid="text-reset-guide-temporary-password">{resetCredential.password}</code>
            <Button type="button" variant="outline" onClick={copyResetPassword} className="min-h-11 shrink-0" data-testid="button-copy-reset-guide-password">{resetPasswordCopied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{resetPasswordCopied ? 'Copied' : 'Copy password'}</Button>
          </div>
        </div>
        <Button type="button" variant="outline" onClick={() => { setResetCredential(null); setResetPasswordCopied(false); }} className="min-h-11" data-testid="button-dismiss-reset-guide-password"><X className="mr-2 h-4 w-4" />Dismiss and clear password</Button>
      </section>}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <label className="relative block lg:w-80"><span className="sr-only">Search accounts</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={draft} onChange={(event) => onSearch(event.target.value)} maxLength={120} placeholder="Name, email or college" className="h-10 rounded-full bg-card pl-9" data-testid="input-account-search" /></label>
        <FilterChips label="Role" value={role} onChange={(value) => { setRole(value); setPage(1); }} options={roles.map((item) => ({ value: item.value, label: item.label, count: roleCounts[item.value] }))} />
      </div>
      {directory.isError && !d ? <ErrorPanel title="Account directory is unavailable" message={errMsg(directory.error)} onRetry={() => directory.refetch()} />
        : <PeopleTable<SuperadminAccount, AccountSort>
          label="Accounts" testid="table-accounts" noun={['account', 'accounts']}
          rows={d?.accounts} rowKey={(acc) => acc.id} loading={directory.isLoading} busy={directory.isFetching}
          sort={sort} onSort={(next) => { setSort(next); setPage(1); }}
          page={d?.page ?? page} pageSize={d?.pageSize ?? 25} total={d?.matchCount ?? 0} onPage={setPage}
          empty={<EmptyPanel title={search || role !== 'all' ? 'No accounts match this search' : 'No accounts yet'} icon={<Users className="h-6 w-6" />}>
            <p>Try another name, college or role. {(search || role !== 'all') && <button type="button" onClick={clearFilters} className="font-semibold text-accent hover:underline" data-testid="button-clear-account-filters">Clear filters</button>}</p>
          </EmptyPanel>}
          columns={[
            { id: 'account', header: 'Account', sort: 'name', className: 'w-[40%] lg:w-[30%]', cell: (acc) => <PersonCell name={acc.name} email={acc.email} testid={`text-account-name-${acc.id}`} tag={acc.id === user?.id ? <YouTag /> : null} /> },
            { id: 'college', header: 'College', sort: 'college', from: 'lg', className: 'w-[24%]', cell: (acc) => <TwoLine top={acc.college} bottom={acc.discipline} /> },
            { id: 'courses', header: 'Enrolments', sort: 'courses', kind: 'number', from: 'xl', className: 'w-28', cell: (acc) => acc.enrollmentCount ? <span className="font-display text-base font-black tabular-nums text-primary">{formatCount(acc.enrollmentCount)}</span> : <span className="text-xs text-muted-foreground">None</span> },
            { id: 'joined', header: 'Joined', sort: 'joined', kind: 'date', from: 'xl', className: 'w-32', cell: (acc) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(acc.createdAt)}</span> },
            { id: 'role', header: 'Role', sort: 'role', kind: 'rank', className: 'w-40', cell: (acc) => <RoleSelect account={acc} self={acc.id === user?.id} saving={savingId === acc.id} onChange={(r) => changeRole(acc, r)} testid={`select-role-${acc.id}`} /> },
            { id: 'actions', header: <span className="sr-only">Actions</span>, className: 'w-44 text-right', cell: (acc) => acc.role === 'guide' ? <GuidePasswordButton account={acc} busy={!!resettingGuideId || savingId === acc.id} issuing={resettingGuideId === acc.id} onIssue={() => issueGuideTemporaryPassword(acc)} testid={`button-reset-guide-password-${acc.id}`} /> : null },
          ]}
          card={(acc) => <article className="space-y-3 p-4" data-testid={`card-account-${acc.id}`}>
            <PersonCell name={acc.name} email={acc.email} tag={acc.id === user?.id ? <YouTag /> : null} />
            <p className="text-xs text-muted-foreground">{[acc.college, acc.discipline].filter(Boolean).join(' · ') || 'No college on file'}<br />{plural(acc.enrollmentCount, 'enrolment')} · joined {formatDate(acc.createdAt)}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <RoleSelect account={acc} self={acc.id === user?.id} saving={savingId === acc.id} onChange={(r) => changeRole(acc, r)} testid={`select-role-mobile-${acc.id}`} />
              {acc.role === 'guide' && <GuidePasswordButton account={acc} busy={!!resettingGuideId || savingId === acc.id} issuing={resettingGuideId === acc.id} onIssue={() => issueGuideTemporaryPassword(acc)} testid={`button-reset-guide-password-mobile-${acc.id}`} />}
            </div>
          </article>}
        />}
    </section>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
      <Panel kicker="Audit" title="Role change record" icon={<History className="h-4 w-4" />} action={<span className="text-xs text-muted-foreground">Most recent first</span>}>
        {!a ? <SkeletonBlock className="h-24" /> : a.recentRoleChanges.length ? <ol className="relative space-y-2 before:absolute before:bottom-2 before:left-[17px] before:top-2 before:w-px before:bg-border" data-testid="list-role-audit">
          {a.recentRoleChanges.map((change) => <li key={change.id} className="relative flex gap-3" data-testid={`row-role-audit-${change.id}`}>
            <span className="relative z-[1] grid h-9 w-9 shrink-0 place-items-center rounded-full border-4 border-card bg-secondary text-primary"><UserCog className="h-3.5 w-3.5" /></span>
            <div className="min-w-0 flex-1 rounded-xl bg-secondary/40 px-3 py-2">
              <p className="text-sm"><span className="font-bold text-primary">{change.actorName || 'Platform operator'}</span><span className="text-muted-foreground"> changed </span><span className="font-semibold text-primary">{change.targetName || 'an account'}</span></p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs"><RoleBadge role={change.previousRole} testId={`audit-from-${change.id}`} /><ArrowRight className="h-3 w-3 text-muted-foreground" /><RoleBadge role={change.newRole} testId={`audit-to-${change.id}`} /></span>
                <time dateTime={change.createdAt} className="text-[11px] text-muted-foreground">{new Date(change.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
              </div>
            </div>
          </li>)}
        </ol> : <p className="rounded-xl bg-secondary/40 p-4 text-sm text-muted-foreground">No role changes yet. Updates made above will be listed here.</p>}
      </Panel>
      <aside className="relative overflow-hidden rounded-2xl border border-[hsl(var(--ledger)/.25)] bg-[hsl(var(--ledger-soft))] p-4 sm:p-5" data-testid="panel-guide-workflow">
        <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-primary"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-card text-[hsl(var(--ledger))]"><UserRoundCheck className="h-4 w-4" /></span>Guide access has its own workflow</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Create guides, set the internships they cover and assign eligible learners from the guide pool.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild className="min-h-10"><Link href="/admin#guide-pool" data-testid="link-open-guide-pool">Open guide pool <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
          <Button asChild variant="outline" className="min-h-10 bg-card"><Link href="/superadmin/guides" data-testid="link-workflow-guides">Guide overview</Link></Button>
        </div>
      </aside>
    </div>
  </div>;
}

const weekLabel = (iso: string) => shortDay(fromKey(iso.slice(0, 10)));

function PlatformInsights({ a }: { a: SuperadminAnalytics }) {
  const weeks = a.weeklyTrend.map((w) => ({ ...w, label: weekLabel(w.weekStart) }));
  const anyGrowth = weeks.some((w) => w.newStudents || w.newEnrollments);
  const anyPractice = weeks.some((w) => w.loggedHours > 0);
  const lastFour = weeks.slice(-4);
  const roleRows = [
    { title: 'Students', count: a.studentCount, icon: GraduationCap },
    { title: 'Guides', count: a.guideCount, icon: UserRoundCheck },
    { title: 'Admins', count: a.adminCount, icon: UserCog },
    { title: 'Superadmins', count: a.superadminCount, icon: ShieldCheck },
  ];
  const maxCourse = Math.max(1, ...a.courseTotals.map((c) => c.enrollmentCount));

  return <>
    {a.unassignedActiveEnrollmentCount > 0 && <Link href="/admin#guide-pool" className="group flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/[.06] px-4 py-3 transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="alert-unassigned">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><CircleAlert className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1"><span className="block font-bold text-primary">{plural(a.unassignedActiveEnrollmentCount, 'active enrolment')} {a.unassignedActiveEnrollmentCount === 1 ? 'has' : 'have'} no guide</span><span className="block text-sm text-muted-foreground">Assign a guide from the guide pool so these learners get feedback.</span></span>
      <ArrowRight className="h-5 w-5 shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />
    </Link>}

    <section aria-labelledby="pulse-heading" className="space-y-3">
      <SectionHead index="01" kicker="Pulse" title="How the platform is doing" id="pulse-heading" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div data-testid="card-accounts-total"><Kpi tone="navy" icon={<Users className="h-4 w-4" />} label="Students" value={<span data-testid="text-accounts-total">{num(a.studentCount)}</span>} detail={`${plural(a.totalAccounts, 'account')} in all`} /></div>
        <div data-testid="card-enrollments-total"><Kpi tone="turmeric" icon={<GraduationCap className="h-4 w-4" />} label="Active enrolments" value={<span data-testid="text-enrollments-total">{num(a.activeEnrollmentCount)}</span>} detail={`of ${num(a.enrollmentCount)} enrolments`} /></div>
        <div data-testid="signal-completion-rate"><Kpi tone="teal" icon={<Sprout className="h-4 w-4" />} label="Completion rate" value={<span data-testid="text-completion-rate">{share(a.completedEnrollmentCount, a.enrollmentCount)}%</span>} detail={`${plural(a.completedEnrollmentCount, 'pathway')} completed`} /></div>
        <div data-testid="card-hours-total"><Kpi tone="coral" icon={<Clock3 className="h-4 w-4" />} label="Practical hours" value={<span data-testid="text-hours-total">{num(a.loggedPracticalHours)}</span>} detail={`${plural(a.activeLearnersLast7Days, 'learner')} logged this week`} /></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel kicker="Last 12 weeks" title="Growth" icon={<ChartNoAxesCombined className="h-4 w-4" />}
          action={<span className="text-right text-xs text-muted-foreground"><strong className="block font-display text-base text-primary">+{num(lastFour.reduce((t, w) => t + w.newEnrollments, 0))}</strong>enrolments in 4 weeks</span>}>
          <Legend items={[{ label: 'New students', className: 'bg-[#3a4aa8]' }, { label: 'New enrolments', className: 'bg-[#009486]' }]} />
          {anyGrowth ? <div className="mt-3 h-44" data-testid="chart-growth">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barGap={2} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'hsl(var(--secondary))' }} content={({ active, payload }) => active && payload?.length ? <ChartTip><p className="font-bold text-primary">Week of {payload[0]!.payload.label}</p><p>{payload[0]!.payload.newStudents} new students</p><p>{payload[0]!.payload.newEnrollments} new enrolments</p></ChartTip> : null} />
                <Bar dataKey="newStudents" name="New students" fill={CHART.navy} radius={[4, 4, 0, 0]} maxBarSize={14} />
                <Bar dataKey="newEnrollments" name="New enrolments" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="mt-3 grid h-44 place-items-center rounded-xl bg-secondary/40 p-4 text-center text-sm text-muted-foreground">No new students or enrolments in the last 12 weeks.</p>}
        </Panel>
        <Panel kicker="Last 12 weeks" title="Practical work" icon={<Clock3 className="h-4 w-4" />}
          action={<span className="text-right text-xs text-muted-foreground"><strong className="block font-display text-base text-primary">{num(lastFour.reduce((t, w) => t + w.loggedHours, 0))} h</strong>logged in 4 weeks</span>}>
          <p className="text-xs text-muted-foreground">Logbook hours per week. Hover a week for the number of learners who logged.</p>
          {anyPractice ? <div className="mt-3 h-44" data-testid="chart-practice">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 4, right: 4, bottom: 0, left: -24 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke={CHART.grid} strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                <YAxis tick={{ fontSize: 10, fill: CHART.ink }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'hsl(var(--secondary))' }} content={({ active, payload }) => active && payload?.length ? <ChartTip><p className="font-bold text-primary">Week of {payload[0]!.payload.label}</p><p>{num(payload[0]!.payload.loggedHours)} hours logged</p><p>{plural(payload[0]!.payload.activeLearners, 'learner')}</p></ChartTip> : null} />
                <Bar dataKey="loggedHours" name="Hours" fill={CHART.teal} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="mt-3 grid h-44 place-items-center rounded-xl bg-secondary/40 p-4 text-center text-sm text-muted-foreground">No logbook hours in the last 12 weeks yet. Weekly practice will chart here as learners log their work.</p>}
        </Panel>
      </div>
    </section>

    <section aria-labelledby="course-overview-heading" className="space-y-3">
      <SectionHead index="02" kicker="Pathways" title="Where learners are" id="course-overview-heading"
        aside={<Legend items={[{ label: 'Active', className: 'bg-primary' }, { label: 'Completed', className: 'bg-[hsl(var(--ledger))]' }]} />} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card" aria-label="Course enrolments">
          {a.courseTotals.length ? <ol className="divide-y divide-border">
            {a.courseTotals.map((course, index) => <li key={course.courseId} className="grid gap-1.5 px-4 py-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-5" data-testid={`row-course-${course.courseId}`}>
              <span className="hidden font-mono text-xs font-bold text-muted-foreground sm:block">{String(index + 1).padStart(2, '0')}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 font-bold text-primary">{course.title}</h3>
                  {course.unassignedActiveCount > 0 && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent">{course.unassignedActiveCount} need a guide</span>}</div>
                <div className="mt-1.5" style={{ width: `${Math.max(18, (course.enrollmentCount / maxCourse) * 100)}%` }}>
                  <SplitBar active={course.activeEnrollmentCount} completed={course.completedEnrollmentCount} label={`${course.activeEnrollmentCount} active and ${course.completedEnrollmentCount} completed of ${course.enrollmentCount}`} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{num(course.activeEnrollmentCount)} active · {num(course.completedEnrollmentCount)} completed · {num(course.loggedHours)} h logged</p>
              </div>
              <p className="text-left sm:text-right"><span className="font-display text-xl font-black tabular-nums text-primary">{num(course.enrollmentCount)}</span><span className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground">enrolled</span></p>
            </li>)}
          </ol> : <p className="p-6 text-sm text-muted-foreground">Course totals will appear when learners enrol in a pathway.</p>}
        </section>
        <div className="grid gap-4">
          <Panel kicker="Access map" title="Accounts by role" icon={<Users className="h-4 w-4" />} action={<span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-primary" data-testid="text-role-count-total">{num(a.totalAccounts)}</span>}>
            <div className="space-y-3">{roleRows.map((row) => <div key={row.title} data-testid={`row-role-total-${row.title.toLowerCase()}`}>
              <Meter label={<span className="inline-flex items-center gap-1.5"><row.icon className="h-3.5 w-3.5" />{row.title}</span>} value={`${num(row.count)} · ${share(row.count, a.totalAccounts)}%`} percent={share(row.count, a.totalAccounts)} />
            </div>)}</div>
          </Panel>
          <Panel kicker="Reports" title="Learning reports" icon={<FileText className="h-4 w-4" />}>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[{ label: 'Saved', value: a.savedReportCount, testid: 'reports-total' }, { label: 'Admin views', value: a.adminReportViews, testid: 'admin-report-views' }, { label: 'Guide views', value: a.guideReportViews, testid: 'guide-report-views' }].map((m) => <div key={m.label} className="rounded-xl bg-secondary/50 px-2 py-2.5">
                <dt className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{m.label}</dt><dd className="mt-1 font-display text-xl font-black tabular-nums text-primary" data-testid={`text-${m.testid}`}>{num(m.value)}</dd>
              </div>)}
            </dl>
          </Panel>
        </div>
      </div>
    </section>
  </>;
}
