import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { ArrowLeft, ArrowRight, Award, BookOpen, ChartColumnBig, ChartNoAxesColumnIncreasing, CheckCircle2, Eye, EyeOff, GraduationCap, Layers, Loader2, LockKeyhole, Mail, MailCheck, ShieldCheck, Target, UserRound, UsersRound, type LucideIcon } from 'lucide-react';
import { getGetAuthProvidersQueryKey, useCheckPasswordResetToken, useCompleteProfile, useGetAuthProviders, useLogin, useRegister, useRequestPasswordReset, useRequestRegistrationCode, useResetPassword } from '@workspace/api-client-react';
import { AboutYou } from '@/components/auth/about-you';
import { LearningIllustration } from '@/components/auth/learning-illustration';
import { stageProblem, type StageForm } from '@/lib/life-stage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { assessmentHref, authHref, errMsg, safeNext, useAuth, useResetForSession, useTitle } from '@/lib/app';
import { GoogleMark } from '@/components/app/google-mark';

function useNext() {
  const search = useSearch();
  return safeNext(new URLSearchParams(search).get('next'), '');
}

const JOURNEY: { k: string; t: string; icon: LucideIcon }[] = [
  { k: 'Understand', t: 'Read the lesson. Ask Adhya when you need an example.', icon: BookOpen },
  { k: 'Apply', t: 'Use the lesson in your project. Record what you did and learnt.', icon: Target },
  { k: 'Analyse', t: 'Answer practice questions. Your answers help set your next level.', icon: ChartNoAxesColumnIncreasing },
];

const FEATURES: { t: string; icon: LucideIcon }[] = [
  { t: 'Personalised learning paths', icon: GraduationCap },
  { t: 'Data-driven progress insights', icon: ChartColumnBig },
  { t: 'Real projects and internships', icon: Layers },
];

/** Plain facts about the programme; no ratings, counts or endorsements. */
const PROMISES: { t: string; b: string; icon: LucideIcon }[] = [
  { t: 'Made for final-year students', b: 'completing internships', icon: ShieldCheck },
  { t: 'Practice · Project · Internship', b: 'in one learning space', icon: Award },
  { t: 'Built for real-world', b: 'teaching and learning', icon: UsersRound },
];

export function AuthSplash() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background" data-testid="status-session-loading" aria-busy="true">
      <div className="flex flex-col items-center gap-4">
        <img src={`${import.meta.env.BASE_URL}adhyayaan-logo.png`} alt="Adhyayaan" className="h-12 w-auto object-contain" />
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground">Opening your workspace</span>
      </div>
    </div>
  );
}

/** The original logo. There is no light-on-dark version yet, so it sits on a slim ivory chip trimmed to the artwork. */
function Brand() {
  return (
    <div className="auth-brand">
      <Link href="/" className="auth-logo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBF40] focus-visible:ring-offset-2 focus-visible:ring-offset-[#191F4D]" data-testid="link-home-mobile">
        <img src={`${import.meta.env.BASE_URL}adhyayaan-logo.png`} alt="Adhyayaan home" width={2172} height={724} />
      </Link>
      <p className="auth-tagline">Cognitive · Adaptive · Learning</p>
    </div>
  );
}

function Headline({ className = '' }: { className?: string }) {
  return (
    <p className={`auth-headline ${className}`}>
      Learn, practise and<span>build your project.</span>
    </p>
  );
}

/** The three learning principles: Understand, Apply, Analyse. */
function Principles({ tone, className = '' }: { tone: 'dark' | 'light'; className?: string }) {
  return (
    <ol className={`auth-principles auth-principles-${tone} ${className}`} aria-label="How you learn on Adhyayaan">
      {JOURNEY.map(({ k, t, icon: Icon }) => (
        <li key={k}>
          <span aria-hidden className="auth-principle-icon"><Icon strokeWidth={k === 'Analyse' ? 3 : 2.1} /></span>
          <div className="min-w-0">
            <p className="auth-principle-title">{k}</p>
            <p className="auth-principle-text">{t}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The navy field: one shape with a curved right edge that runs past the 60% column, plus its glow, grid and gold lines. The footer band is drawn separately and pinned to the bottom, so the artwork always stands on it. */
function StoryBackground() {
  const shape = 'M0 0H1010C958 170 926 330 946 520C958 690 976 850 998 992H0Z';
  return (<>
    <svg aria-hidden focusable="false" viewBox="0 0 1050 992" preserveAspectRatio="none" className="auth-story-bg">
      <defs>
        <linearGradient id="auth-navy" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#1D2462" /><stop offset="0.55" stopColor="#181E52" /><stop offset="1" stopColor="#12173F" /></linearGradient>
        <radialGradient id="auth-glow" cx="0.72" cy="0.58" r="0.42"><stop stopColor="#33408A" stopOpacity="0.85" /><stop offset="1" stopColor="#33408A" stopOpacity="0" /></radialGradient>
        <pattern id="auth-grid" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M44 0H0V44" fill="none" stroke="#FAF6EE" strokeOpacity="0.025" /></pattern>
      </defs>
      <path d={shape} fill="url(#auth-navy)" />
      <path d={shape} fill="url(#auth-glow)" />
      <path d={shape} fill="url(#auth-grid)" />
      <path d="M1010 0C958 170 926 330 946 520C958 690 976 850 998 992" fill="none" stroke="#FFBF40" strokeOpacity="0.35" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
    <svg aria-hidden focusable="false" viewBox="0 760 1050 232" preserveAspectRatio="none" className="auth-story-foot">
      <path d="M0 885C260 850 620 845 975 880L998 992H0Z" fill="#11163D" fillOpacity="0.75" />
      <path d="M-10 905C90 870 200 800 300 770" fill="none" stroke="#FFBF40" strokeOpacity="0.55" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    </svg>
  </>);
}

function Frame({ mode, children }: { mode: 'login' | 'register' | 'profile' | 'recover'; children: ReactNode }) {
  const browse = (
    <p className="auth-browse">Just looking?
      <Link href="/explore" className="auth-link inline-flex min-h-11 items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-browse">
        Browse internships <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </p>
  );
  return (
    <div className="auth-frame relative min-h-[100dvh] lg:grid lg:grid-cols-[3fr_2fr]">
      {/* Story side (60%): laid out on the reference's 1586 x 992 grid, scaled to the screen */}
      <aside className="auth-story-desk relative hidden lg:block" aria-label="About Adhyayaan">
        <div className="auth-stage">
          <StoryBackground />
          <div className="auth-canvas">
            <Brand />
            <Headline />
            <p className="auth-lede">A learning analytics platform that helps you build real skills, track progress and grow consistently.</p>
            <Principles tone="dark" className="auth-canvas-principles" />
            <LearningIllustration />
            <ul className="auth-promises" aria-label="About the programme">
              {PROMISES.map(({ t, b, icon: Icon }) => <li key={t}><Icon aria-hidden strokeWidth={1.6} /><span>{t}<br />{b}</span></li>)}
            </ul>
          </div>
        </div>
      </aside>

      {/* Small screens: a short navy band with the logo and headline */}
      <header className="auth-story relative overflow-hidden px-5 pb-14 pt-6 sm:px-8 lg:hidden">
        <div aria-hidden className="auth-grid absolute inset-0" />
        <div className="relative z-10 mx-auto max-w-[460px]">
          <Brand />
          <Headline className="mt-6" />
        </div>
        <svg aria-hidden focusable="false" viewBox="0 0 1000 60" preserveAspectRatio="none" className="auth-curve absolute inset-x-0 bottom-0 h-10 w-full">
          <path className="auth-curve-fill" d="M0 60V44C220 4 520 0 1000 38V60Z" />
        </svg>
      </header>

      {/* Form side (40%) */}
      <main className="auth-form-side relative z-10 flex flex-col items-center px-5 pb-10 pt-1 sm:px-8 lg:min-h-[100dvh] lg:justify-center lg:px-0 lg:py-3">
        <div className="auth-content relative w-full">
          <section className="auth-panel">
            {mode === 'login' && <svg aria-hidden focusable="false" viewBox="0 0 52 40" className="auth-spark-mark" fill="none"><path d="M6 24 2 14M18 18l8-16M30 30l16-8" stroke="#FFBF40" strokeWidth="3" strokeLinecap="round" /></svg>}
            {children}
          </section>

          <ul className="auth-features" aria-label="What Adhyayaan offers">
            {FEATURES.map(({ t, icon: Icon }) => (
              <li key={t}><Icon aria-hidden strokeWidth={1.5} />{t}</li>
            ))}
          </ul>
          {(mode === 'login' || mode === 'register') && browse}
        </div>
        <div className="mt-8 w-full max-w-[460px] lg:hidden"><Principles tone="light" /></div>
      </main>
    </div>
  );
}

function Field({ id, label, hint, icon: Icon, ...p }: { id: string; label: string; hint?: string; icon?: LucideIcon } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="auth-label">{label}</Label>
      <div className="relative">
        {Icon && <Icon aria-hidden className="auth-input-icon" strokeWidth={1.6} />}
        <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={`auth-input ${Icon ? 'auth-input-iconed' : ''}`} data-testid={`input-${id}`} {...p} />
      </div>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function PasswordField({ id, label, hint, ...p }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="auth-label">{label}</Label>
      <div className="relative">
        <LockKeyhole aria-hidden className="auth-input-icon" strokeWidth={1.6} />
        <Input id={id} type={show ? 'text' : 'password'} aria-describedby={hint ? `${id}-hint` : undefined} className="auth-input auth-input-iconed pr-12" data-testid={`input-${id}`} {...p} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} aria-controls={id} data-testid={`button-toggle-${id}`}
          className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled. You can try again, or use your email and password.',
  expired: 'The Google sign-in took too long. Please try again.',
  failed: 'We could not sign you in with Google. Please try again, or use your email and password.',
  unverified: 'Your Google account email is not verified. Verify it with Google, or use your email and password.',
  unavailable: 'Google sign-in is not available right now. Please use your email and password.',
  signin_required: 'Please sign in first.',
};

/** The error from a failed Google sign-in, passed back by the API as ?google=… */
function useGoogleError() {
  const search = useSearch();
  const code = new URLSearchParams(search).get('google');
  return code ? GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.failed! : null;
}

/** "Continue with Google". It is a full-page link: the API redirects to Google and back. Hidden when the server has no Google client. */
function GoogleSignIn({ next, label }: { next: string; label: string }) {
  const providers = useGetAuthProviders({ query: { queryKey: getGetAuthProvidersQueryKey(), staleTime: 5 * 60_000 } });
  const [leaving, setLeaving] = useState(false);
  if (!providers.data?.google) return null;
  const href = `${import.meta.env.BASE_URL}api/auth/google/start?${new URLSearchParams({ next: next || '/' }).toString()}`;
  return (
    <div className="auth-google">
      <div className="auth-divider" aria-hidden><span />or continue with<span /></div>
      <a href={href} onClick={() => setLeaving(true)} aria-busy={leaving} data-testid="button-google-signin"
        className="auth-google-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {leaving ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />}{label}
      </a>
    </div>
  );
}

function ErrorNote({ err }: { err: string | null }) {
  if (!err) return null;
  return <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive" data-testid="text-auth-error">{err}</p>;
}

function useSignedInRedirect(fallback: string) {
  const { user, isLoading } = useAuth();
  const next = useNext();
  const [, nav] = useLocation();
  useEffect(() => {
    if (!isLoading && user) {
      const destination = user.mustChangePassword ? '/change-password' : next || (user.isSuperadmin ? '/superadmin' : user.isAdmin ? '/admin' : fallback);
      nav(user.assessmentRequired && !user.assessmentCompletedAt && !user.isAdmin && !user.isSuperadmin ? assessmentHref(destination) : destination, { replace: true });
    }
  }, [isLoading, user, next, fallback, nav]);
  return { blocked: isLoading || !!user, next };
}

export function Login() {
  useTitle('Sign in');
  const login = useLogin();
  const reset = useResetForSession();
  const [, nav] = useLocation();
  const { blocked, next } = useSignedInRedirect('/');
  const [f, setF] = useState({ email: '', password: '' });
  const googleError = useGoogleError();
  const [err, setErr] = useState<string | null>(googleError);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      const s = await login.mutateAsync({ data: { email: f.email.trim(), password: f.password } });
      reset(s);
      const destination = s.user?.mustChangePassword ? '/change-password' : next || (s.user?.isSuperadmin ? '/superadmin' : s.user?.isAdmin ? '/admin' : '/');
      nav(s.user?.assessmentRequired && !s.user.assessmentCompletedAt && !s.user.isAdmin && !s.user.isSuperadmin ? assessmentHref(destination) : destination, { replace: true });
    }
    catch (x) { setErr(errMsg(x)); }
  };
  if (blocked && !login.isPending && !login.isSuccess) return <AuthSplash />;
  return (
    <Frame mode="login">
      <h1 className="auth-title">Welcome back.</h1>
      <p className="auth-sub">{next ? 'Sign in and we will take you right back to where you were.' : 'Pick up your pathway exactly where you left it.'}</p>
      <form onSubmit={submit} className="auth-form" noValidate={false}>
        <Field id="email" icon={Mail} label="Email" type="email" autoComplete="email" inputMode="email" maxLength={254} required autoFocus={!googleError} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@college.ac.in" />
        <div>
          <PasswordField id="password" label="Password" autoComplete="current-password" minLength={10} maxLength={128} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <p className="auth-forgot"><Link href={`/forgot-password${f.email.trim() ? `?email=${encodeURIComponent(f.email.trim())}` : ''}`} className="auth-strong-link" data-testid="link-forgot-password">Forgot password?</Link></p>
        </div>
        <ErrorNote err={err} />
        <Button type="submit" disabled={login.isPending} className="auth-btn w-full" data-testid="button-login">
          {login.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Signing in</> : <>Sign in <ArrowRight className="ml-2 h-4 w-4" /></>}
        </Button>
      </form>
      <GoogleSignIn next={next} label="Continue with Google" />
      <p className="auth-switch">New to Adhyayaan? <Link href={authHref('register', next)} className="auth-strong-link inline-flex items-center gap-1.5" data-testid="link-register">Create a free account <ArrowRight className="h-[1.05em] w-[1.05em]" aria-hidden /></Link></p>
    </Frame>
  );
}

const SIGNUP_STEPS = ['Your account', 'About you', 'Confirm email'] as const;

function StepProgress({ step }: { step: number }) {
  return (
    <div className="mb-6" data-testid="signup-progress">
      <p className="text-[13px] font-medium text-muted-foreground">Step {step + 1} of {SIGNUP_STEPS.length} · <span className="text-primary">{SIGNUP_STEPS[step]}</span></p>
      <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden>
        {SIGNUP_STEPS.map((label, i) => <span key={label} className={`h-1.5 rounded-full transition-colors ${i <= step ? 'bg-[#FFBF40]' : 'bg-[#EDE5D5]'}`} />)}
      </div>
    </div>
  );
}

export function Register() {
  useTitle('Create account');
  const reg = useRegister();
  const requestCode = useRequestRegistrationCode();
  const reset = useResetForSession();
  const [, nav] = useLocation();
  const { blocked, next } = useSignedInRedirect('/');
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [stage, setStage] = useState<StageForm>({ lifeStage: '', college: '', discipline: '' });
  const [code, setCode] = useState('');
  // The address the latest code went to; going back and keeping the same email does not send another.
  const [sent, setSent] = useState<{ email: string; message: string; resendAt: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const email = f.email.trim().toLowerCase();
  useEffect(() => {
    if (!sent || sent.resendAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sent]);
  const go = (to: number) => { setErr(null); setStep(to); };
  const sendCode = async () => {
    setErr(null);
    try {
      const r = await requestCode.mutateAsync({ data: { email } });
      setSent({ email, message: r.message, resendAt: Date.now() + r.resendAfterSeconds * 1000 }); setNow(Date.now()); setCode('');
      return true;
    } catch (x) { setErr(errMsg(x)); return false; }
  };
  const submitAccount = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    if (f.name.trim().length < 2) return setErr('Please enter your full name.');
    if (f.password.length < 10) return setErr('Password needs at least 10 characters.');
    // The code goes out now, so it is waiting in the inbox by the last step.
    if (sent?.email === email || await sendCode()) go(1);
  };
  const submitAbout = (e: FormEvent) => {
    e.preventDefault();
    const problem = stageProblem(stage);
    if (problem) return setErr(problem);
    go(2);
  };
  const submitCode = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    if (!/^\d{6}$/.test(code)) return setErr('Enter the 6-digit code from the email.');
    if (!stage.lifeStage) return go(1);
    try {
      const s = await reg.mutateAsync({ data: { name: f.name.trim(), email, password: f.password, lifeStage: stage.lifeStage, college: stage.college.trim(), discipline: stage.discipline.trim(), code } });
      reset(s); nav(assessmentHref(next), { replace: true });
    } catch (x) { setErr(errMsg(x)); }
  };
  if (blocked && !reg.isPending && !reg.isSuccess) return <AuthSplash />;
  const pwLen = f.password.length;
  const waitSeconds = sent ? Math.max(0, Math.ceil((sent.resendAt - now) / 1000)) : 0;
  const back = (to: number, label: string) => (
    <button type="button" onClick={() => go(to)} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline" data-testid={`button-back-${to}`}>
      <ArrowLeft className="h-4 w-4" aria-hidden /> {label}
    </button>
  );
  const primary = 'auth-btn w-full';

  return (
    <Frame mode="register">
      <StepProgress step={step} />
      {step === 0 && <>
        <h1 className="auth-title">Create your account</h1>
        <p className="auth-sub">It’s free to join. It takes about a minute.</p>
        <form onSubmit={submitAccount} className="auth-form">
          <Field id="name" icon={UserRound} label="Full name" minLength={2} maxLength={100} required autoFocus value={f.name} onChange={set('name')} autoComplete="name" />
          <Field id="email" icon={Mail} label="Email" type="email" inputMode="email" maxLength={254} required value={f.email} onChange={set('email')} autoComplete="email" placeholder="you@gmail.com" hint="We will send a code to this email to confirm it." />
          <div>
            <PasswordField id="password" label="Password" minLength={10} maxLength={128} required value={f.password} onChange={set('password')} autoComplete="new-password" hint={pwLen >= 10 ? 'Length looks good.' : `At least 10 characters (${pwLen}/10).`} />
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#EDE5D5]" aria-hidden>
              <div className={`h-full origin-left rounded-full transition-transform duration-300 ${pwLen >= 10 ? 'bg-[hsl(168_40%_36%)]' : 'bg-[#FFBF40]'}`} style={{ transform: `scaleX(${Math.min(1, pwLen / 10)})` }} />
            </div>
          </div>
          <ErrorNote err={err} />
          <Button type="submit" disabled={requestCode.isPending} className={primary} data-testid="button-next-about">
            {requestCode.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending code</> : <>Next: about you <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </form>
        <GoogleSignIn next={next} label="Sign up with Google" />
        <p className="auth-switch">Already registered? <Link href={authHref('login', next)} className="auth-strong-link inline-flex items-center gap-1.5" data-testid="link-login">Sign in <ArrowRight className="h-[1.05em] w-[1.05em]" aria-hidden /></Link></p>
      </>}

      {step === 1 && <>
        <h1 className="auth-title">Tell us about you</h1>
        <p className="auth-sub">This helps us suggest the right internships. We have sent your code to <strong className="font-semibold text-foreground">{sent?.email}</strong>.</p>
        <form onSubmit={submitAbout} className="mt-6 space-y-6">
          <AboutYou f={stage} onChange={(value) => { setErr(null); setStage(value); }} />
          <ErrorNote err={err} />
          <Button type="submit" className={primary} data-testid="button-next-code">Next: confirm email <ArrowRight className="ml-2 h-4 w-4" /></Button>
        </form>
        <div className="mt-4">{back(0, 'Back')}</div>
      </>}

      {step === 2 && <>
        <span aria-hidden className="grid h-12 w-12 place-items-center rounded-2xl bg-[#FFBF40]/20 text-primary"><MailCheck className="h-6 w-6" /></span>
        <h1 className="mt-4 auth-title">Check your email</h1>
        <p className="auth-sub" role="status" data-testid="text-code-sent">{sent?.message}</p>
        <form onSubmit={submitCode} className="auth-form" data-testid="form-signup-code">
          <Field id="signup-code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="auth-input h-14 px-4 text-center font-mono text-2xl tracking-[0.5em]" />
          <ErrorNote err={err} />
          <Button type="submit" disabled={reg.isPending} className={primary} data-testid="button-register">
            {reg.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating account</> : <>Create my account <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </form>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {back(1, 'Back')}
          <span className="flex flex-wrap items-center gap-4 text-sm">
            <button type="button" onClick={() => go(0)} className="min-h-11 font-medium text-primary underline-offset-4 hover:underline" data-testid="button-change-email">Change email</button>
            <button type="button" onClick={sendCode} disabled={waitSeconds > 0 || requestCode.isPending} className="auth-link min-h-11 disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline" data-testid="button-resend-code">
              {waitSeconds > 0 ? `Send a new code in ${waitSeconds}s` : requestCode.isPending ? 'Sending…' : 'Send a new code'}
            </button>
          </span>
        </div>
      </>}
    </Frame>
  );
}

/** Accounts created with Google have no status, college or discipline yet; students add them here before continuing. */
export function CompleteProfile() {
  useTitle('Complete your profile');
  const { user, isLoading } = useAuth();
  const save = useCompleteProfile();
  const reset = useResetForSession();
  const [, nav] = useLocation();
  const next = useNext();
  const [f, setF] = useState<StageForm>({ lifeStage: '', college: '', discipline: '' });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (user) setF((current) => ({ lifeStage: current.lifeStage || user.lifeStage, college: current.college || user.college, discipline: current.discipline || user.discipline })); }, [user]);
  useEffect(() => { if (!isLoading && !user) nav(authHref('login', next || '/'), { replace: true }); }, [isLoading, user, nav, next]);
  if (isLoading || !user) return <AuthSplash />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    const problem = stageProblem(f);
    if (problem || !f.lifeStage) return setErr(problem);
    try {
      const s = await save.mutateAsync({ data: { lifeStage: f.lifeStage, college: f.college.trim(), discipline: f.discipline.trim() } });
      reset(s);
      const destination = next || '/';
      nav(s.user?.assessmentRequired && !s.user.assessmentCompletedAt ? assessmentHref(destination) : destination, { replace: true });
    } catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Frame mode="profile">
      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8A5A00]">One more step</p>
      <h1 className="mt-2 auth-title">Welcome, {user.name.split(/\s+/)[0]}.</h1>
      <p className="auth-sub">You signed in with Google as <strong className="font-semibold text-foreground">{user.email}</strong>. Tell us a little about yourself, so we can suggest the right internships.</p>
      <form onSubmit={submit} className="auth-form" data-testid="form-complete-profile">
        <AboutYou f={f} onChange={(value) => { setErr(null); setF(value); }} />
        <ErrorNote err={err} />
        <Button type="submit" disabled={save.isPending} className="auth-btn w-full" data-testid="button-complete-profile">
          {save.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving</> : <>Continue <ArrowRight className="ml-2 h-4 w-4" /></>}
        </Button>
      </form>
    </Frame>
  );
}

/* ------------------------------------------------------------------ */
/* Forgotten password                                                  */
/* ------------------------------------------------------------------ */

export function ForgotPassword() {
  useTitle('Reset your password');
  const search = useSearch();
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState(() => new URLSearchParams(search).get('email') ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try { const result = await request.mutateAsync({ data: { email: email.trim() } }); setSent(result.message); }
    catch (x) { setErr(errMsg(x)); }
  };
  return (
    <Frame mode="recover">
      <Link href="/login" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-primary" data-testid="link-back-login"><ArrowLeft className="h-4 w-4" />Back to sign in</Link>
      {sent ? <div data-testid="status-reset-requested">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[hsl(168_40%_36%/.12)] text-[hsl(168_40%_30%)]"><MailCheck className="h-6 w-6" /></span>
        <h1 className="mt-4 auth-title">Check your email</h1>
        <p className="mt-3 text-muted-foreground">{sent}</p>
        <p className="mt-3 text-sm text-muted-foreground">Signed up with Google? You can still use this to set a password for your account.</p>
        <Button type="button" variant="outline" onClick={() => setSent(null)} className="mt-6 h-11 rounded-xl" data-testid="button-reset-send-again">Use a different email</Button>
      </div> : <>
        <h1 className="auth-title">Forgot your password?</h1>
        <p className="auth-sub">Enter the email you use for Adhyayaan. We will send you a link to choose a new password.</p>
        <form onSubmit={submit} className="auth-form">
          <Field id="reset-email" icon={Mail} label="Email" type="email" autoComplete="email" inputMode="email" maxLength={254} required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.ac.in" />
          <ErrorNote err={err} />
          <Button type="submit" disabled={request.isPending} className="auth-btn w-full" data-testid="button-request-reset">
            {request.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending</> : <>Send reset link <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </form>
      </>}
    </Frame>
  );
}

/** Reads the token from the link's #fragment once, then removes it from the address bar and history. */
function useResetToken() {
  const [token] = useState(() => {
    const value = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') ?? '';
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
    return value;
  });
  return token;
}

export function ResetPassword() {
  useTitle('Choose a new password');
  const token = useResetToken();
  const check = useCheckPasswordResetToken();
  const resetPassword = useResetPassword();
  const resetSession = useResetForSession();
  const [, nav] = useLocation();
  const [f, setF] = useState({ password: '', confirm: '' });
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<{ valid: boolean; email: string | null } | null>(null);
  const checkToken = check.mutateAsync;
  useEffect(() => {
    if (!token) { setStatus({ valid: false, email: null }); return; }
    checkToken({ data: { token } }).then(setStatus, () => setStatus({ valid: false, email: null }));
  }, [token, checkToken]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    if (f.password.length < 10) return setErr('Password needs at least 10 characters.');
    if (f.password !== f.confirm) return setErr('The two passwords do not match.');
    try {
      const s = await resetPassword.mutateAsync({ data: { token, newPassword: f.password } });
      resetSession(s);
      const destination = s.user?.isSuperadmin ? '/superadmin' : s.user?.isAdmin ? '/admin' : s.user?.isGuide ? '/guide' : '/';
      nav(s.user?.assessmentRequired && !s.user.assessmentCompletedAt && !s.user.isAdmin && !s.user.isSuperadmin && !s.user.isGuide ? assessmentHref(destination) : destination, { replace: true });
    } catch (x) { setErr(errMsg(x)); }
  };
  if (!status) return <AuthSplash />;
  const pwLen = f.password.length;
  return (
    <Frame mode="recover">
      {!status.valid ? <div data-testid="status-reset-invalid">
        <h1 className="auth-title">This link has expired</h1>
        <p className="mt-3 text-muted-foreground">Reset links work once, for 30 minutes. Ask for a new one and use the latest email we send.</p>
        <Button asChild className="auth-btn mt-6 px-6"><Link href="/forgot-password" data-testid="link-request-new-reset">Send a new link <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
      </div> : <>
        <h1 className="auth-title">Choose a new password</h1>
        <p className="auth-sub">For <strong className="font-semibold text-foreground">{status.email}</strong>. Every other device will be signed out.</p>
        <form onSubmit={submit} className="auth-form">
          <div>
            <PasswordField id="new-password" label="New password" autoComplete="new-password" minLength={10} maxLength={128} required autoFocus value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} hint={pwLen >= 10 ? 'Length looks good.' : `At least 10 characters (${pwLen}/10).`} />
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#EDE5D5]" aria-hidden>
              <div className={`h-full origin-left rounded-full transition-transform duration-300 ${pwLen >= 10 ? 'bg-[hsl(168_40%_36%)]' : 'bg-[#FFBF40]'}`} style={{ transform: `scaleX(${Math.min(1, pwLen / 10)})` }} />
            </div>
          </div>
          <PasswordField id="confirm-password" label="Enter it again" autoComplete="new-password" minLength={10} maxLength={128} required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          <ErrorNote err={err} />
          <Button type="submit" disabled={resetPassword.isPending} className="auth-btn w-full" data-testid="button-reset-password">
            {resetPassword.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving</> : <><CheckCircle2 className="mr-2 h-4 w-4" />Save new password</>}
          </Button>
        </form>
        <p className="mt-6 text-xs text-muted-foreground">Resetting your password does not change your chat keys or your optional chat PIN.</p>
      </>}
    </Frame>
  );
}

/** Shown at "/" for signed-out visitors. */
export function Welcome() {
  return <Login />;
}
