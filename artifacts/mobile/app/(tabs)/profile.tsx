import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import {
  ArrowRight, BookOpen, BookOpenCheck, Building2, CalendarDays, Check, CheckCircle2, ClipboardCheck, Clock3, Compass, FileText, GraduationCap,
  KeyRound, Layers, LogOut, Mail, ShieldCheck, Sparkles, UserRound, type LucideIcon,
} from 'lucide-react-native';
import {
  getGetAssessmentQueryKey, getGetDashboardQueryKey, getGetGoogleAccountQueryKey, getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey,
  useDisconnectGoogleAccount, useGetAssessment, useGetDashboard, useGetGoogleAccount, useGetLearningProfile, useGetLearningProfileReport,
  type Enrollment, type User,
} from '@workspace/api-client-react';
import { Screen } from '../../src/ui/Screen';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';
import { CardSkeletons, ErrorPanel, Skeleton } from '../../src/ui/bits';
import { useAuth, useSignOut } from '../../src/lib/auth';
import { coreProfilePercent, errMsg, lifeStageLabel, pacingLabel, profileNextStep, progressOf, statusLabel } from '../../src/shared';
import { colors, fonts, radius, space } from '../../src/theme';

// Port of pages/profile.tsx.
// shortcut: no CourseMatches for students without an internship (the empty state links to Explore instead); port it with /learning-profile.

/* Brand tones from design.md. Turmeric is only a fill: its text partner is navy for contrast. */
type Tone = 'primary' | 'ledger' | 'turmeric' | 'accent';
const TONE: Record<Tone, { bg: string; fg: string; bar: string }> = {
  primary: { bg: '#202b6f1a', fg: colors.primary, bar: colors.primary },
  ledger: { bg: colors.ledgerSoft, fg: colors.ledger, bar: colors.ledger },
  turmeric: { bg: '#f0a91940', fg: colors.primary, bar: colors.turmeric },
  accent: { bg: '#e5532e1f', fg: colors.accent, bar: colors.accent },
};
const COURSE_TONES: Tone[] = ['ledger', 'accent', 'primary', 'turmeric'];

// Same rules as pages/profile.tsx.
const initials = (name: string) =>
  name.trim().split(/\s+/).filter((part) => part && !/^(dr|prof|mr|mrs|ms|smt|shri)\.?$/i.test(part)).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || '?';
const roleOf = (user: User) =>
  user.isSuperadmin ? 'Superadmin' : user.isAdmin ? 'Administrator' : user.isGuide ? 'Internship guide' : 'Student intern';
const fmtDate = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const fmtHours = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));

export default function Profile() {
  const { user, isLoading } = useAuth();
  const { signOut, isPending } = useSignOut();
  const out = async () => {
    try { await signOut(); } catch (e) { Alert.alert('Could not sign out', errMsg(e)); }
  };
  if (isLoading || !user) return <Screen><CardSkeletons n={2} height={220} /></Screen>;
  const isStudent = !user.isGuide && !user.isAdmin && !user.isSuperadmin;
  return (
    <Screen>
      <IdentityCard user={user} signOut={out} signingOut={isPending} />
      {isStudent ? <StudentProfile /> : <StaffProfile user={user} />}
      <SignInMethods user={user} />
    </Screen>
  );
}

/* ---------- Identity ---------- */

function IdentityCard({ user, signOut, signingOut }: { user: User; signOut: () => void; signingOut: boolean }) {
  const details: { key: string; label: string; value: string; Icon: LucideIcon }[] = [
    { key: 'email', label: 'Email', value: user.email, Icon: Mail },
    ...(user.lifeStage ? [{ key: 'life-stage', label: 'Current status', value: lifeStageLabel(user.lifeStage), Icon: Compass }] : []),
    { key: 'college', label: 'College', value: user.college, Icon: Building2 },
    { key: 'discipline', label: 'Discipline', value: user.discipline, Icon: GraduationCap },
  ];
  const staff = user.isGuide || user.isAdmin || user.isSuperadmin;
  return (
    <Card style={s.identity}>
      {/* Navy band with the alpona dot texture and a three-colour brand ribbon. */}
      <View style={s.band} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
              <Circle cx="9" cy="9" r="1.2" fill={colors.turmeric} fillOpacity={0.3} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#dots)" />
        </Svg>
        <View style={s.ribbon}>
          <View style={{ flex: 3, backgroundColor: colors.accent }} /><View style={{ flex: 2, backgroundColor: colors.turmeric }} /><View style={{ flex: 2, backgroundColor: colors.ledger }} />
        </View>
      </View>
      <View style={s.identityBody}>
        <View style={s.avatar} importantForAccessibility="no"><T style={s.avatarText}>{initials(user.name)}</T></View>
        <T variant="kicker">Profile</T>
        <T accessibilityRole="header" style={s.name}>{user.name}</T>
        <View style={s.role}>
          {staff ? <ShieldCheck size={16} color={colors.accent} /> : <UserRound size={16} color={colors.accent} />}
          <T style={s.roleText}>{roleOf(user)}</T>
        </View>
        <View style={s.details}>
          {details.map(({ key, label, value, Icon }) => (
            <View key={key} style={s.detail}>
              <View style={s.detailIcon}><Icon size={16} color={colors.primary} /></View>
              <View style={s.flex}>
                <T variant="small" style={s.detailLabel}>{label}</T>
                <T style={s.detailValue}>{value || 'Not added'}</T>
              </View>
            </View>
          ))}
        </View>
        <Button variant="outline" icon={LogOut} onPress={signOut} loading={signingOut} style={s.signOut}>Sign out</Button>
      </View>
    </Card>
  );
}

/* ---------- Student ---------- */

function SectionTitle({ Icon, tone, title, sub }: { Icon: LucideIcon; tone: Tone; title: string; sub: string }) {
  return (
    <View style={s.sectionTitle}>
      <View style={[s.chipIcon, { backgroundColor: TONE[tone].bg }]}><Icon size={20} color={TONE[tone].fg} /></View>
      <View style={s.flex}>
        <T variant="h2" accessibilityRole="header">{title}</T>
        <T variant="small">{sub}</T>
      </View>
    </View>
  );
}

function StudentProfile() {
  const dash = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey() } });
  const stats = dash.data?.stats;
  const tiles: { label: string; value: string; tone: Tone; Icon: LucideIcon }[] = stats ? [
    { label: 'Active internships', value: String(stats.activeInternships), tone: 'primary', Icon: Layers },
    { label: 'Hours logged', value: fmtHours(stats.learningHours), tone: 'ledger', Icon: Clock3 },
    { label: 'Modules completed', value: String(stats.completedModules), tone: 'turmeric', Icon: BookOpenCheck },
    { label: 'Projects submitted', value: String(stats.submittedProjects), tone: 'accent', Icon: ClipboardCheck },
  ] : [];
  return (
    <>
      {dash.isLoading ? (
        <View style={s.tiles}>{[0, 1, 2, 3].map((i) => <View key={i} style={s.tileSlot}><Skeleton height={112} /></View>)}</View>
      ) : dash.error ? <ErrorPanel error={dash.error} onRetry={() => dash.refetch()} /> : (
        <View style={s.tiles} accessibilityLabel="Your internship record">
          {tiles.map(({ label, value, tone, Icon }) => (
            <Card key={label} style={[s.tileSlot, s.tile]}>
              <View style={[s.tileBar, { backgroundColor: TONE[tone].bar }]} />
              <View style={[s.chipIcon, { backgroundColor: TONE[tone].bg }]}><Icon size={20} color={TONE[tone].fg} /></View>
              <T style={s.tileValue}>{value}</T>
              <T variant="small">{label}</T>
            </Card>
          ))}
        </View>
      )}
      <InternshipsCard enrollments={dash.data?.enrollments} loading={dash.isLoading} />
      <LearningProfileCard />
    </>
  );
}

function InternshipsCard({ enrollments, loading }: { enrollments?: Enrollment[]; loading: boolean }) {
  return (
    <Card style={s.section}>
      <SectionTitle Icon={BookOpen} tone="ledger" title="Your internships" sub="Progress on each pathway you joined." />
      {loading ? <CardSkeletons n={2} height={96} /> : !enrollments?.length ? (
        <View style={s.emptyBox}>
          <T style={[s.bold, s.center]}>You have not joined an internship yet.</T>
          <T variant="small" style={s.center}>Browse the internships and pick one to start.</T>
          <Button icon={ArrowRight} onPress={() => router.push('/explore')}>Explore internships</Button>
        </View>
      ) : enrollments.map((e, i) => {
        const tone = COURSE_TONES[i % COURSE_TONES.length]!;
        const p = progressOf(e);
        const pct = Math.max(0, Math.min(100, p.modulePct));
        return (
          <View key={e.id} style={[s.enrolment, { borderLeftColor: TONE[tone].bar }]}>
            <View style={s.enrolHead}>
              <Pressable onPress={() => router.push(`/courses/${e.course.id}`)} accessibilityRole="link" style={s.flex}>
                <T style={s.bold}>{e.course.title}</T>
              </Pressable>
              <T variant="small" style={s.statusText}>{statusLabel(e.status)}</T>
            </View>
            <T variant="small">{e.hours}-hour pathway{e.assignedGuide ? <> · Guide: <T variant="small" style={{ color: colors.foreground }}>{e.assignedGuide.name}</T></> : null}</T>
            <View style={s.progressRow}>
              <View style={s.track} accessibilityRole="progressbar" accessibilityLabel={`${Math.round(p.modulePct)}% of modules complete`}>
                <View style={[s.fill, { width: `${pct}%`, backgroundColor: TONE[tone].bar }]} />
              </View>
              <T style={s.pct}>{Math.round(p.modulePct)}%</T>
            </View>
            <View style={s.facts}>
              <T variant="small" style={s.fact}>{p.done} of {p.mods.length} modules</T>
              <T variant="small" style={s.fact}>{fmtHours(e.loggedHours)} of {e.hours} hours logged</T>
              <T variant="small" style={[s.fact, s.factStrong]}>{pacingLabel(e.pacing.status, e.pacing.deltaDays)}</T>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function LearningProfileCard() {
  const state = useGetLearningProfile({ query: { queryKey: getGetLearningProfileQueryKey() } });
  const hasCore = !!state.data?.coreCompletedAt;
  const profile = useGetLearningProfileReport({ query: { queryKey: getGetLearningProfileReportQueryKey(), enabled: hasCore } });
  // Reports from the earlier assessment stay readable.
  const assessment = useGetAssessment({ query: { queryKey: getGetAssessmentQueryKey() } });
  const reports = assessment.data?.reports ?? [];
  const next = profileNextStep(state.data);
  const r = profile.data;
  const pct = state.data ? coreProfilePercent(state.data) : 0;
  const c = 2 * Math.PI * 21;
  return (
    <Card style={s.lpCard}>
      <View style={s.lpBody}>
        <SectionTitle Icon={Sparkles} tone="accent" title="Learning profile" sub="How you work and learn right now. It is a snapshot, not a grade." />
        {state.isLoading || (hasCore && profile.isLoading) ? <Skeleton height={160} /> : state.error ? (
          <ErrorPanel error={state.error} onRetry={() => state.refetch()} />
        ) : !hasCore || !r ? (
          <View style={s.incomplete}>
            <View style={s.lpRing} importantForAccessibility="no-hide-descendants">
              <Svg width={112} height={112} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
                <Circle cx="24" cy="24" r="21" fill="none" strokeWidth="3" stroke="#ffffff26" />
                {pct > 0 ? <Circle cx="24" cy="24" r="21" fill="none" strokeWidth="3" strokeLinecap="round" stroke={colors.turmeric}
                  strokeDasharray={`${(pct / 100) * c} ${c}`} rotation={-90} origin="24, 24" /> : null}
              </Svg>
              <T style={s.lpPct}>{pct}%</T>
            </View>
            <T style={s.lpTitle}>Complete your profile</T>
            <T variant="small" style={s.lpSub}>Help Adhya understand how you learn. It takes about {state.data?.sittings[0]?.minutes ?? 8} minutes.</T>
            <View style={s.lpBar} accessibilityRole="progressbar" accessibilityLabel="Learning profile completed" accessibilityValue={{ min: 0, max: 100, now: pct }}>
              <View style={[s.lpBarFill, { width: `${pct}%` }]} />
            </View>
          </View>
        ) : (
          <View style={s.gapLg}>
            {r.adapt.length > 0 ? (
              <View style={s.gapSm}>
                <T style={s.subhead}>How Adhyayaan adapts to you</T>
                {r.adapt.slice(0, 3).map((a) => (
                  <View key={a.key} style={s.adapt}>
                    <View style={s.tick}><Check size={12} color={colors.primaryForeground} strokeWidth={3} /></View>
                    <T style={s.adaptText}>{a.text}</T>
                  </View>
                ))}
              </View>
            ) : null}
            {r.interests?.differentiated ? (
              <View style={s.gapSm}>
                <View style={s.rowCenter}><Compass size={16} color={colors.accent} /><T style={s.subhead}>Work you enjoy</T></View>
                <View style={s.wrap}>
                  {r.interests.types.slice(0, 3).map((t, i) => {
                    const tone = TONE[COURSE_TONES[i % COURSE_TONES.length]!];
                    return <View key={t.type} style={[s.interest, { backgroundColor: tone.bg }]}><T style={[s.interestText, { color: tone.fg }]}>{t.title}</T></View>;
                  })}
                </View>
              </View>
            ) : null}
          </View>
        )}
        {!state.isLoading && !state.error ? (
          <View style={s.wrap}>
            {hasCore ? <Button icon={ArrowRight} onPress={() => router.push('/learning-profile' as Href)}>Open learning profile</Button> : null}
            {next ? (next.kind === 'core' && !r
              ? <Button onPress={() => router.push(next.href as Href)} style={s.turmericBtn}><T style={s.turmericText}>{next.inProgress ? 'Continue part 1' : 'Start part 1'}</T></Button>
              : <Button variant={hasCore ? 'outline' : 'default'} onPress={() => router.push(next.href as Href)}>
                  {next.kind === 'core' ? (next.inProgress ? 'Continue part 1' : 'Start part 1') : next.inProgress ? 'Continue part 2' : 'Start part 2'}
                </Button>) : null}
          </View>
        ) : null}
      </View>
      {reports.length > 0 ? (
        <View style={s.reports}>
          <T style={s.reportsHead}>EARLIER ASSESSMENT REPORTS</T>
          {reports.map((rep) => (
            <Pressable key={rep.id} onPress={() => router.push(`/profile/reports/${rep.id}` as Href)} accessibilityRole="link" style={s.reportRow}>
              <FileText size={16} color={colors.accent} />
              <T style={s.reportText}>Assessment report · {fmtDate(rep.completedAt)}</T>
              <ArrowRight size={16} color={colors.primary} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function StaffProfile({ user }: { user: User }) {
  return (
    <Card style={[s.section, s.staff]}>
      <SectionTitle Icon={ShieldCheck} tone="ledger"
        title={user.isSuperadmin ? 'Superadmin account' : user.isGuide ? 'Internship Guide account' : 'Administrator account'}
        sub={user.isSuperadmin
          ? 'Your platform operator access includes account-role controls and platform-wide internship visibility.'
          : user.isGuide
            ? 'Your guide access is separate from student learning records. Open your dashboard to support learners assigned to you.'
            : 'Your admin workspace is separate from student learning records.'} />
      <View style={s.wrap}>
        {user.isGuide ? <Button icon={ArrowRight} onPress={() => router.push('/guide' as Href)}>Open guide dashboard</Button> : null}
        {user.isSuperadmin ? <Button icon={ArrowRight} onPress={() => router.push('/superadmin' as Href)}>Open superadmin workspace</Button> : null}
        {user.isAdmin || user.isSuperadmin ? <Button variant={user.isSuperadmin ? 'outline' : 'default'} onPress={() => router.push('/admin' as Href)}>Open admin workspace</Button> : null}
      </View>
    </Card>
  );
}

/* ---------- Sign-in methods ---------- */

function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

function StatusChip({ on, children }: { on: boolean; children: string }) {
  return (
    <View style={[s.status, { backgroundColor: on ? colors.ledgerSoft : colors.secondary }]}>
      {on ? <CheckCircle2 size={14} color={colors.ledger} /> : null}
      <T style={[s.statusChipText, { color: on ? colors.ledger : colors.mutedForeground }]}>{children}</T>
    </View>
  );
}

function MethodRow({ icon, title, chip, detail, action }: { icon: ReactNode; title: string; chip: ReactNode; detail: ReactNode; action?: ReactNode }) {
  return (
    <View style={s.method}>
      <View style={s.methodTop}>
        <View style={s.methodIcon}>{icon}</View>
        <View style={s.flex}>
          <View style={s.wrap}><T style={s.bold}>{title}</T>{chip}</View>
          <T variant="small">{detail}</T>
        </View>
      </View>
      {action ? <View style={[s.wrap, s.methodAction]}>{action}</View> : null}
    </View>
  );
}

function SignInMethods({ user }: { user: User }) {
  const qc = useQueryClient();
  const key = getGetGoogleAccountQueryKey();
  const google = useGetGoogleAccount({ query: { queryKey: key } });
  const disconnect = useDisconnectGoogleAccount();
  const [confirming, setConfirming] = useState(false);
  const g = google.data;
  // Nothing to show or do when the server has no Google client and nothing is linked.
  if (google.isError || (g && !g.available && !g.linked)) return null;

  async function unlink() {
    try {
      const result = await disconnect.mutateAsync();
      qc.setQueryData(key, result);
      setConfirming(false);
      Alert.alert('Google account disconnected', 'Sign in with your email and password from now on.');
    } catch (e) {
      Alert.alert('Could not disconnect Google', errMsg(e));
    }
  }

  // shortcut: connecting Google or Calendar happens on the website; the app has no native Google sign-in yet. Add it with Google sign-in on /login.
  const onWebsite = <T variant="small" style={s.onWeb}>Connect it on the website.</T>;
  return (
    <Card style={s.section}>
      <SectionTitle Icon={KeyRound} tone="primary" title="Sign-in methods" sub="The ways you can get into your Adhyayaan account." />
      {!g ? <Skeleton height={128} /> : (
        <View>
          <MethodRow icon={<Mail size={20} color={colors.primary} />} title="Email and password"
            chip={<StatusChip on={g.hasPassword}>{g.hasPassword ? 'On' : 'Not set'}</StatusChip>}
            detail={g.hasPassword ? <>Sign in with <T variant="small" style={{ color: colors.foreground }}>{user.email}</T>.</> : 'You created this account with Google, so there is no password.'} />
          <MethodRow icon={<GoogleMark />} title="Google"
            chip={<StatusChip on={g.linked}>{g.linked ? 'Connected' : 'Not connected'}</StatusChip>}
            detail={g.linked
              ? <>Signed in as <T variant="small" style={{ color: colors.foreground }}>{g.email}</T>.{!g.hasPassword && ' This is your only way to sign in, so it cannot be disconnected.'}</>
              : 'Sign in with one click, without typing a password.'}
            action={g.linked
              ? g.hasPassword ? (confirming
                ? <>
                    <Button variant="destructive" onPress={() => void unlink()} loading={disconnect.isPending}>Disconnect</Button>
                    <Button variant="outline" onPress={() => setConfirming(false)} disabled={disconnect.isPending}>Keep</Button>
                  </>
                : <Button variant="outline" onPress={() => setConfirming(true)}>Disconnect</Button>) : null
              : g.available ? onWebsite : null} />
          {user.isGuide && g.available ? (
            <MethodRow icon={<CalendarDays size={20} color={colors.ledger} />} title="Google Calendar"
              chip={<StatusChip on={g.calendarConnected}>{g.calendarConnected ? 'Connected' : 'Not connected'}</StatusChip>}
              detail={g.calendarConnected
                ? 'Mentorship sessions you schedule get a Meet link and an email invite for the learner.'
                : 'Connect it to create Google Meet sessions and invites from Mentorship.'}
              action={!g.calendarConnected ? onWebsite : null} />
          ) : null}
        </View>
      )}
      {confirming ? <View style={s.confirm} accessibilityLiveRegion="polite"><T variant="small" style={{ color: colors.foreground }}>Disconnecting removes Adhyayaan’s access to your Google account{user.isGuide ? ', including your calendar,' : ''} and you will sign in with your email and password.</T></View> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: fonts.bold, color: colors.primary },
  center: { textAlign: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  gapSm: { gap: space.sm },
  gapLg: { gap: space.lg },
  identity: { padding: 0, overflow: 'hidden' },
  band: { height: 112, backgroundColor: colors.primary },
  ribbon: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, flexDirection: 'row' },
  identityBody: { paddingHorizontal: space.xl - 4, paddingBottom: space.xl, gap: 4 },
  avatar: {
    width: 96, height: 96, borderRadius: 48, marginTop: -48, marginBottom: space.md, borderWidth: 4, borderColor: colors.card,
    backgroundColor: colors.turmeric, alignItems: 'center', justifyContent: 'center', elevation: 4,
  },
  avatarText: { fontFamily: fonts.black, fontSize: 30, lineHeight: 36, color: colors.primary },
  name: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, color: colors.primary },
  role: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 4, borderRadius: radius.full, backgroundColor: '#202b6f12', paddingHorizontal: space.md, paddingVertical: 4 },
  roleText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  details: { gap: space.md, marginTop: space.xl, paddingTop: space.lg + 4, borderTopWidth: 1, borderTopColor: colors.border },
  detail: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  detailIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  detailLabel: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
  detailValue: { fontFamily: fonts.bold },
  signOut: { alignSelf: 'flex-start', marginTop: space.lg },
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  chipIcon: { width: 40, height: 40, borderRadius: radius.md + 2, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tileSlot: { flexBasis: '47%', flexGrow: 1 },
  tile: { overflow: 'hidden', gap: 4 },
  tileBar: { position: 'absolute', left: 0, right: 0, top: 0, height: 4 },
  tileValue: { fontFamily: fonts.black, fontSize: 30, lineHeight: 34, color: colors.primary, marginTop: space.sm },
  section: { gap: space.lg },
  emptyBox: { alignItems: 'center', gap: space.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: '#f8f4ed99', borderRadius: radius.lg, padding: space.lg },
  enrolment: { borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderRadius: radius.lg, backgroundColor: '#f8f4ed99', padding: space.lg, gap: 2 },
  enrolHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  statusText: { fontFamily: fonts.bold, fontSize: 12 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  track: { flex: 1, height: 8, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
  pct: { width: 44, textAlign: 'right', fontFamily: fonts.black, fontSize: 14, color: colors.primary },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, marginTop: space.sm },
  fact: { fontSize: 12, lineHeight: 18 },
  factStrong: { fontFamily: fonts.bold, color: colors.foreground },
  lpCard: { padding: 0, overflow: 'hidden' },
  lpBody: { padding: space.lg + 4, gap: space.lg },
  incomplete: { alignItems: 'center', borderRadius: radius.lg, backgroundColor: colors.primary, paddingHorizontal: space.xl, paddingVertical: 28, gap: 4 },
  lpRing: { width: 112, height: 112, alignItems: 'center', justifyContent: 'center' },
  lpPct: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.primaryForeground },
  lpTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.primaryForeground, marginTop: space.md },
  lpSub: { color: '#fcf9f3bf', textAlign: 'center' },
  lpBar: { alignSelf: 'stretch', height: 6, marginTop: space.md, marginHorizontal: space.xl, borderRadius: radius.full, backgroundColor: '#ffffff26', overflow: 'hidden' },
  lpBarFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.turmeric },
  subhead: { fontFamily: fonts.black, fontSize: 14, color: colors.primary },
  adapt: { flexDirection: 'row', gap: 10 },
  tick: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  adaptText: { flex: 1, fontSize: 14, lineHeight: 21 },
  interest: { borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: 6 },
  interestText: { fontFamily: fonts.bold, fontSize: 14 },
  turmericBtn: { backgroundColor: colors.turmeric, borderColor: colors.turmeric },
  turmericText: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  reports: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#f8f4ed80', paddingHorizontal: space.lg + 4, paddingVertical: space.lg },
  reportsHead: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 0.6, color: colors.mutedForeground },
  reportRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  reportText: { flex: 1, fontSize: 14, color: colors.primary },
  staff: { borderLeftWidth: 6, borderLeftColor: colors.ledger },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 2 },
  statusChipText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 17 },
  method: { gap: space.md, paddingVertical: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  methodTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  methodIcon: { width: 40, height: 40, borderRadius: radius.md + 2, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  methodAction: { paddingLeft: 52 },
  onWeb: { fontStyle: 'italic' },
  confirm: { borderRadius: radius.lg, backgroundColor: colors.secondary, padding: space.md },
});
