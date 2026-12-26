import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import {
  ArrowRight, BookOpen, BookOpenCheck, Building2, CalendarDays, Check, CheckCircle2, ClipboardCheck, Clock3, Compass, FileText, GraduationCap,
  KeyRound, Layers, Loader2, LogOut, Mail, ShieldCheck, Sparkles, UserRound,
} from 'lucide-react';
import type { Enrollment, User } from '@workspace/api-client-react';
import {
  getGetAssessmentQueryKey, getGetDashboardQueryKey, getGetGoogleAccountQueryKey,
  useDisconnectGoogleAccount, useGetAssessment, useGetLearningProfile, useGetLearningProfileReport, getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, useGetDashboard, useGetGoogleAccount,
} from '@workspace/api-client-react';
import { profileNextStep } from '@/lib/learning-profile-progress';
import { coreProfilePercent } from '@/lib/learning-profile-progress';
import { CourseMatches } from '@/components/learning-profile/course-matches';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel, Ring, SignInWall } from '@/components/app/bits';
import { GoogleMark } from '@/components/app/google-mark';
import { lifeStageLabel } from '@/lib/life-stage';
import { errMsg, pacingLabel, progressOf, statusLabel, useAuth, useSignOut, useTitle } from '@/lib/app';

/* Brand tones from design.md. Turmeric is only a fill: its text partner is navy for contrast. */
type Tone = 'primary' | 'ledger' | 'turmeric' | 'accent';
const TONE: Record<Tone, { chip: string; bar: string; edge: string }> = {
  primary: { chip: 'bg-primary/10 text-primary', bar: 'bg-primary', edge: 'border-l-primary' },
  ledger: { chip: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', bar: 'bg-[hsl(var(--ledger))]', edge: 'border-l-[hsl(var(--ledger))]' },
  turmeric: { chip: 'bg-[hsl(var(--turmeric)/.25)] text-primary', bar: 'bg-[hsl(var(--turmeric))]', edge: 'border-l-[hsl(var(--turmeric))]' },
  accent: { chip: 'bg-accent/12 text-accent', bar: 'bg-accent', edge: 'border-l-accent' },
};
const COURSE_TONES: Tone[] = ['ledger', 'accent', 'primary', 'turmeric'];

const initials = (name: string) =>
  name.trim().split(/\s+/).filter((part) => part && !/^(dr|prof|mr|mrs|ms|smt|shri)\.?$/i.test(part)).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || '?';
const roleOf = (user: User) =>
  user.isSuperadmin ? 'Superadmin' : user.isAdmin ? 'Administrator' : user.isGuide ? 'Internship guide' : 'Student intern';
const fmtDate = (iso: string, withTime = false) =>
  new Date(iso).toLocaleString('en-IN', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' });
const fmtHours = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));

export default function Profile() {
  useTitle('Profile');
  const { user, isLoading } = useAuth();
  const { signOut, isPending: signingOut } = useSignOut();
  const { toast } = useToast();
  const out = async () => {
    try { await signOut(); }
    catch (e) { toast({ title: 'Could not sign out', description: errMsg(e), variant: 'destructive' }); }
  };
  if (isLoading) return <div className="space-y-6"><Skeleton className="h-64 rounded-3xl bg-secondary" /><Skeleton className="h-28 rounded-2xl bg-secondary" /></div>;
  if (!user) return <SignInWall what="see your profile" />;
  const isStudent = !user.isGuide && !user.isAdmin && !user.isSuperadmin;
  return (
    <div className="space-y-6">
      <IdentityCard user={user} signOut={out} signingOut={signingOut} />
      {isStudent ? <StudentProfile /> : <StaffProfile user={user} />}
      <SignInMethods user={user} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Identity                                                            */
/* ------------------------------------------------------------------ */

function IdentityCard({ user, signOut, signingOut }: { user: User; signOut: () => void; signingOut: boolean }) {
  const details: { key: string; label: string; value: string; icon: ReactNode }[] = [
    { key: 'email', label: 'Email', value: user.email, icon: <Mail className="h-4 w-4" /> },
    ...(user.lifeStage ? [{ key: 'life-stage', label: 'Current status', value: lifeStageLabel(user.lifeStage), icon: <Compass className="h-4 w-4" /> }] : []),
    { key: 'college', label: 'College', value: user.college, icon: <Building2 className="h-4 w-4" /> },
    { key: 'discipline', label: 'Discipline', value: user.discipline, icon: <GraduationCap className="h-4 w-4" /> },
  ];
  return (
    <header className="ink-card rise overflow-hidden" aria-labelledby="profile-name">
      {/* Navy band with the alpona dot texture and a three-colour brand ribbon. */}
      <div className="relative h-28 bg-primary sm:h-36" aria-hidden>
        <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(hsl(var(--turmeric)/.55)_1.2px,transparent_1.3px)] [background-size:18px_18px]" />
        <div className="absolute -right-8 -top-10 hidden opacity-90 sm:block [&_svg]:text-[hsl(var(--turmeric))]"><Ring size={190} /></div>
        <div className="absolute inset-x-0 bottom-0 flex h-1.5">
          <span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" />
        </div>
      </div>
      <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
        <div className="sm:pr-36">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
            <div
              className="-mt-12 flex h-24 w-24 shrink-0 items-center justify-center rounded-full border-4 border-card bg-[hsl(var(--turmeric))] font-display text-3xl font-black text-primary shadow-[0_10px_24px_-12px_hsl(var(--primary)/.6)] sm:-mt-14 sm:h-28 sm:w-28 sm:text-4xl"
              aria-hidden
            >
              {initials(user.name)}
            </div>
            <div className="min-w-0 pb-1 sm:pt-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Profile</p>
              <h1 id="profile-name" className="mt-1 break-words font-display text-[clamp(1.75rem,7vw,2.5rem)] font-semibold leading-tight text-primary">{user.name}</h1>
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/[.07] px-3 py-1 text-sm font-semibold text-primary" data-testid="text-role">
                {user.isGuide || user.isAdmin || user.isSuperadmin ? <ShieldCheck className="h-4 w-4 text-accent" aria-hidden /> : <UserRound className="h-4 w-4 text-accent" aria-hidden />}
                {roleOf(user)}
              </p>
            </div>
          </div>
        </div>
        <dl className="mt-6 grid gap-3 border-t border-border pt-5 sm:grid-cols-2 lg:grid-cols-3">
          {details.map((d) => (
            <div key={d.key} className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary" aria-hidden>{d.icon}</span>
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-muted-foreground">{d.label}</dt>
                <dd className="break-words font-semibold text-foreground" data-testid={`text-${d.key}`}>{d.value || 'Not added'}</dd>
              </div>
            </div>
          ))}
        </dl>
        {/* Below the details on phones; top right of the card from the sm breakpoint. */}
        {/* The wrapper is positioned: Button's hover-elevate style fixes the button itself to position: relative. */}
        <div className="mt-5 sm:absolute sm:right-8 sm:top-6 sm:mt-0">
          <Button variant="outline" onClick={signOut} disabled={signingOut} className="min-h-11" data-testid="button-logout">
            {signingOut ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Student                                                             */
/* ------------------------------------------------------------------ */

function StudentProfile() {
  const dash = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey() } });
  const stats = dash.data?.stats;
  const tiles: { label: string; value: string; tone: Tone; icon: ReactNode; testid: string }[] = stats ? [
    { label: 'Active internships', value: String(stats.activeInternships), tone: 'primary', icon: <Layers className="h-5 w-5" />, testid: 'stat-internships' },
    { label: 'Hours logged', value: fmtHours(stats.learningHours), tone: 'ledger', icon: <Clock3 className="h-5 w-5" />, testid: 'stat-hours' },
    { label: 'Modules completed', value: String(stats.completedModules), tone: 'turmeric', icon: <BookOpenCheck className="h-5 w-5" />, testid: 'stat-modules' },
    { label: 'Projects submitted', value: String(stats.submittedProjects), tone: 'accent', icon: <ClipboardCheck className="h-5 w-5" />, testid: 'stat-projects' },
  ] : [];
  return (
    <>
      {/* Before a student joins anything, the best next step is choosing an internship, so suggestions come first. */}
      {dash.data && !dash.data.enrollments.length && <CourseMatches />}
      <section aria-labelledby="profile-record" className="rise [animation-delay:60ms]">
        <h2 id="profile-record" className="sr-only">Your internship record</h2>
        {dash.isLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl bg-secondary" />)}</div>
        ) : dash.error ? <ErrorPanel error={dash.error} onRetry={() => dash.refetch()} /> : (
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((t) => (
              <li key={t.label} className="ink-card relative min-w-0 overflow-hidden p-4 sm:p-5" data-testid={t.testid}>
                <span className={`absolute inset-x-0 top-0 h-1 ${TONE[t.tone].bar}`} aria-hidden />
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${TONE[t.tone].chip}`} aria-hidden>{t.icon}</span>
                <p className="mt-3 font-display text-3xl font-black leading-none text-primary">{t.value}</p>
                <p className="mt-1.5 text-sm text-muted-foreground">{t.label}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <InternshipsCard enrollments={dash.data?.enrollments} loading={dash.isLoading} />
        <LearningProfileCard />
      </div>
    </>
  );
}

function SectionTitle({ id, icon, tone, title, sub }: { id: string; icon: ReactNode; tone: Tone; title: string; sub: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE[tone].chip}`} aria-hidden>{icon}</span>
      <div className="min-w-0">
        <h2 id={id} className="font-display text-xl font-semibold text-primary sm:text-2xl">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>
      </div>
    </div>
  );
}

function InternshipsCard({ enrollments, loading }: { enrollments?: Enrollment[]; loading: boolean }) {
  return (
    <section aria-labelledby="profile-internships" className="ink-card rise min-w-0 p-5 [animation-delay:120ms] sm:p-7">
      <SectionTitle id="profile-internships" icon={<BookOpen className="h-5 w-5" />} tone="ledger" title="Your internships" sub="Progress on each pathway you joined." />
      {loading ? <div className="mt-5 space-y-3"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-24 rounded-xl" /></div>
        : !enrollments?.length ? (
          <div className="mt-5 rounded-xl border border-dashed border-border bg-background/60 p-5 text-center">
            <p className="font-semibold text-primary">You have not joined an internship yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">Start with one of the internships suggested above, or browse them all.</p>
            <Button asChild className="mt-4"><Link href="/explore">Explore internships <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {enrollments.map((e, i) => {
              const tone = COURSE_TONES[i % COURSE_TONES.length]!;
              const p = progressOf(e);
              return (
                <li key={e.id} className={`rounded-xl border border-border border-l-4 ${TONE[tone].edge} bg-background/60 p-4`} data-testid={`card-profile-enrollment-${e.id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <Link href={`/courses/${e.course.id}`} className="min-w-0 font-semibold text-primary underline-offset-2 hover:underline">{e.course.title}</Link>
                    <span className="text-xs font-semibold text-muted-foreground">{statusLabel(e.status)}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {e.hours}-hour pathway{e.assignedGuide ? <> · Guide: <span className="text-foreground">{e.assignedGuide.name}</span></> : null}
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${p.modulePct}% of modules complete`}>
                      <div className={`h-full origin-left rounded-full ${TONE[tone].bar} motion-safe:transition-transform motion-safe:duration-700`} style={{ transform: `scaleX(${Math.max(0, Math.min(100, p.modulePct)) / 100})` }} />
                    </div>
                    <span className="w-11 text-right text-sm font-bold text-primary">{Math.round(p.modulePct)}%</span>
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>{p.done} of {p.mods.length} modules</span>
                    <span>{fmtHours(e.loggedHours)} of {e.hours} hours logged</span>
                    <span className="font-semibold text-foreground">{pacingLabel(e.pacing.status, e.pacing.deltaDays)}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
    </section>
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
  return (
    <section id="learning-reports" aria-labelledby="profile-learning-reports" className="ink-card rise min-w-0 scroll-mt-20 overflow-hidden [animation-delay:180ms]">
      <div className="p-5 sm:p-7">
        <SectionTitle id="profile-learning-reports" icon={<Sparkles className="h-5 w-5" />} tone="accent" title="Learning profile" sub="How you work and learn right now. It is a snapshot, not a grade." />
        {state.isLoading || (hasCore && profile.isLoading) ? <Skeleton className="mt-5 h-40 rounded-xl" /> : state.error ? (
          <div className="mt-5"><ErrorPanel error={state.error} onRetry={() => state.refetch()} /></div>
        ) : !hasCore || !r ? (
          <div className="mt-5 rounded-xl bg-primary px-5 py-7 text-center text-primary-foreground" data-testid="profile-learning-incomplete">
            <span aria-hidden className="relative mx-auto grid h-28 w-28 place-items-center">
              <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
                <circle cx="24" cy="24" r="21" fill="none" strokeWidth="3" className="stroke-white/15" />
                <circle cx="24" cy="24" r="21" fill="none" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray="100" className="pn-ring stroke-[hsl(var(--turmeric))]" style={{ strokeDashoffset: 100 - pct }} />
              </svg>
              <span className="text-2xl font-semibold tabular-nums">{pct}%</span>
            </span>
            <p className="mt-4 text-lg font-semibold">Complete your profile</p>
            <p className="mt-1 text-sm text-primary-foreground/75">Help Adhya understand how you learn. It takes about {state.data?.sittings[0]?.minutes ?? 8} minutes.</p>
            <div role="progressbar" aria-label="Learning profile completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mx-auto mt-4 h-1.5 max-w-xs overflow-hidden rounded-full bg-white/15">
              <div className="pn-bar h-full origin-left rounded-full bg-[hsl(var(--turmeric))]" style={{ transform: `scaleX(${pct / 100})` }} />
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {r.adapt.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-primary">How Adhyayaan adapts to you</h3>
                <ul className="mt-2 space-y-2">
                  {r.adapt.slice(0, 3).map((a) => (
                    <li key={a.key} className="flex gap-2.5 text-sm">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--ledger))] text-primary-foreground" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span>
                      <span>{a.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {r.interests?.differentiated && (
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-primary"><Compass className="h-4 w-4 text-accent" aria-hidden />Work you enjoy</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {r.interests.types.slice(0, 3).map((t, i) => (
                    <li key={t.type} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${TONE[COURSE_TONES[i % COURSE_TONES.length]!].chip}`}>{t.title}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {!state.isLoading && !state.error && (
          <div className="mt-6 flex flex-wrap gap-2">
            {hasCore && <Button asChild className="min-h-11"><Link href="/learning-profile" data-testid="link-profile-learning-profile">Open learning profile <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
            {next && (next.kind === 'core' && !r
              ? <Button asChild className="pn-cta min-h-11 bg-[hsl(var(--turmeric))] font-semibold text-primary hover:bg-[hsl(var(--turmeric))]"><Link href={next.href} data-testid="link-profile-assessment">{next.inProgress ? 'Continue part 1' : 'Start part 1'}<ArrowRight aria-hidden className="pn-arrow ml-2 h-4 w-4" /></Link></Button>
              : <Button asChild variant={hasCore ? 'outline' : 'default'} className="min-h-11"><Link href={next.href} data-testid="link-profile-assessment">{next.kind === 'core' ? (next.inProgress ? 'Continue part 1' : 'Start part 1') : next.inProgress ? 'Continue part 2' : 'Start part 2'}</Link></Button>)}
          </div>
        )}
      </div>
      {reports.length > 0 && (
        <div className="border-t border-border bg-background/50 px-5 py-4 sm:px-7">
          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Earlier assessment reports</h3>
          <ul className="mt-1 divide-y divide-border">
            {reports.map((rep) => (
              <li key={rep.id}>
                <Link href={`/profile/reports/${rep.id}`} className="flex min-h-11 items-center gap-3 py-2 text-sm text-primary hover:underline">
                  <FileText aria-hidden className="h-4 w-4 shrink-0 text-accent" />
                  <span className="grow">Assessment report · {fmtDate(rep.completedAt, true)}</span>
                  <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function StaffProfile({ user }: { user: User }) {
  return (
    <section className="ink-card rise relative overflow-hidden p-5 [animation-delay:60ms] sm:p-8" aria-labelledby="profile-workspace">
      <span className="absolute inset-y-0 left-0 w-1.5 bg-[hsl(var(--ledger))]" aria-hidden />
      <SectionTitle
        id="profile-workspace"
        icon={<ShieldCheck className="h-5 w-5" />}
        tone="ledger"
        title={user.isSuperadmin ? 'Superadmin account' : user.isGuide ? 'Internship Guide account' : 'Administrator account'}
        sub={user.isSuperadmin
          ? 'Your platform operator access includes account-role controls and platform-wide internship visibility.'
          : user.isGuide
            ? 'Your guide access is separate from student learning records. Open your dashboard to support learners assigned to you.'
            : 'Your admin workspace is separate from student learning records.'}
      />
      {user.isGuide && <Button asChild className="mt-5 min-h-11"><Link href="/guide">Open guide dashboard <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
      {user.isSuperadmin && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild className="min-h-11"><Link href="/superadmin" data-testid="link-profile-superadmin">Open superadmin workspace <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
          <Button asChild variant="outline" className="min-h-11"><Link href="/admin" data-testid="link-profile-admin">Open admin workspace</Link></Button>
        </div>
      )}
      {user.isAdmin && !user.isSuperadmin && <Button asChild className="mt-5 min-h-11"><Link href="/admin">Open admin workspace <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Sign-in methods                                                     */
/* ------------------------------------------------------------------ */

/** Full-page link: the API sends the user to Google and back to this page with the outcome. */
const googleHref = (intent: 'link' | 'calendar') =>
  `${import.meta.env.BASE_URL}api/auth/google/start?${new URLSearchParams({ intent, next: window.location.pathname }).toString()}`;

function StatusChip({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${on ? 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' : 'bg-secondary text-muted-foreground'}`}>
      {on && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}{children}
    </span>
  );
}

function MethodRow({ icon, title, chip, detail, action, testid }: { icon: ReactNode; title: string; chip: ReactNode; detail: ReactNode; action?: ReactNode; testid: string }) {
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center" data-testid={testid}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card shadow-sm" aria-hidden>{icon}</span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">{title}{chip}</p>
          <div className="mt-0.5 break-words text-sm text-muted-foreground">{detail}</div>
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2 pl-[3.25rem] sm:pl-0">{action}</div>}
    </li>
  );
}

function SignInMethods({ user }: { user: User }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = getGetGoogleAccountQueryKey();
  const google = useGetGoogleAccount({ query: { queryKey: key } });
  const disconnect = useDisconnectGoogleAccount();
  const [confirming, setConfirming] = useState(false);
  const g = google.data;
  // Nothing to show or do when the server has no Google client and nothing is linked.
  if (google.isError || (g && !g.available && !g.linked)) return null;
  const linkClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-primary shadow-sm hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  async function unlink() {
    try {
      const result = await disconnect.mutateAsync();
      qc.setQueryData(key, result);
      setConfirming(false);
      toast({ title: 'Google account disconnected', description: 'Sign in with your email and password from now on.' });
    } catch (e) {
      toast({ title: 'Could not disconnect Google', description: errMsg(e), variant: 'destructive' });
    }
  }

  return (
    <section className="ink-card rise p-5 [animation-delay:240ms] sm:p-7" aria-labelledby="profile-signin">
      <SectionTitle id="profile-signin" icon={<KeyRound className="h-5 w-5" />} tone="primary" title="Sign-in methods" sub="The ways you can get into your Adhyayaan account." />
      {!g ? <Skeleton className="mt-5 h-32 rounded-2xl bg-secondary" /> : (
        <ul className="mt-5 divide-y divide-border">
          <MethodRow
            testid="method-password"
            icon={<Mail className="h-5 w-5 text-primary" />}
            title="Email and password"
            chip={<StatusChip on={g.hasPassword}>{g.hasPassword ? 'On' : 'Not set'}</StatusChip>}
            detail={g.hasPassword ? <>Sign in with <span className="font-medium text-foreground">{user.email}</span>.</> : 'You created this account with Google, so there is no password.'}
          />
          <MethodRow
            testid="method-google"
            icon={<GoogleMark />}
            title="Google"
            chip={<StatusChip on={g.linked}>{g.linked ? 'Connected' : 'Not connected'}</StatusChip>}
            detail={g.linked
              ? <>Signed in as <span className="font-medium text-foreground" data-testid="text-google-email">{g.email}</span>.{!g.hasPassword && ' This is your only way to sign in, so it cannot be disconnected.'}</>
              : 'Sign in with one click, without typing a password.'}
            action={g.linked
              ? g.hasPassword && (confirming
                ? <>
                    <Button variant="destructive" onClick={() => void unlink()} disabled={disconnect.isPending} className="min-h-11 rounded-full" data-testid="button-confirm-disconnect-google">
                      {disconnect.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Disconnect
                    </Button>
                    <Button variant="outline" onClick={() => setConfirming(false)} disabled={disconnect.isPending} className="min-h-11 rounded-full">Keep</Button>
                  </>
                : <Button variant="outline" onClick={() => setConfirming(true)} className="min-h-11 rounded-full" data-testid="button-disconnect-google">Disconnect</Button>)
              : g.available && <a href={googleHref('link')} className={linkClass} data-testid="link-connect-google"><GoogleMark />Connect Google</a>}
          />
          {user.isGuide && g.available && (
            <MethodRow
              testid="method-calendar"
              icon={<CalendarDays className="h-5 w-5 text-[hsl(var(--ledger))]" />}
              title="Google Calendar"
              chip={<StatusChip on={g.calendarConnected}>{g.calendarConnected ? 'Connected' : 'Not connected'}</StatusChip>}
              detail={g.calendarConnected
                ? 'Mentorship sessions you schedule get a Meet link and an email invite for the learner.'
                : 'Connect it to create Google Meet sessions and invites from Mentorship.'}
              action={!g.calendarConnected && <a href={googleHref('calendar')} className={linkClass} data-testid="link-connect-calendar"><CalendarDays className="h-4 w-4 text-[hsl(var(--ledger))]" />Connect Calendar</a>}
            />
          )}
        </ul>
      )}
      {confirming && <p className="mt-3 rounded-xl bg-secondary p-3 text-sm text-foreground" role="status">Disconnecting removes Adhyayaan’s access to your Google account{user.isGuide ? ', including your calendar,' : ''} and you will sign in with your email and password.</p>}
    </section>
  );
}
