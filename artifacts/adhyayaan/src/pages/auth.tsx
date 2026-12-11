import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Eye, EyeOff, Loader2, MailCheck } from 'lucide-react';
import { getGetAuthProvidersQueryKey, useCheckPasswordResetToken, useCompleteProfile, useGetAuthProviders, useLogin, useRegister, useRequestPasswordReset, useRequestRegistrationCode, useResetPassword } from '@workspace/api-client-react';
import { AboutYou } from '@/components/auth/about-you';
import { stageProblem, type StageForm } from '@/lib/life-stage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CoachMark } from '@/components/app/coach';
import { assessmentHref, authHref, errMsg, safeNext, useAuth, useResetForSession, useTitle } from '@/lib/app';
import { GoogleMark } from '@/components/app/google-mark';

function useNext() {
  const search = useSearch();
  return safeNext(new URLSearchParams(search).get('next'), '');
}

const JOURNEY = [
  { k: 'Understand', bn: 'বোঝা', t: 'Read the lesson. Ask Adhya when you need an example.' },
  { k: 'Apply', bn: 'প্রয়োগ', t: 'Use the lesson in your project. Record what you did and learnt.' },
  { k: 'Analyse', bn: 'বিশ্লেষণ', t: 'Answer practice questions. Your answers help set your next level.' },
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

function Frame({ mode, children }: { mode: 'login' | 'register' | 'profile' | 'recover'; children: ReactNode }) {
  const next = useNext();
  return (
    <div className="auth-frame relative min-h-[100dvh] overflow-hidden bg-[hsl(232_52%_16%)] lg:grid lg:grid-cols-[1.02fr_1fr]">
      {/* Story side */}
      <div className="relative hidden overflow-hidden lg:block">
        <img src={`${import.meta.env.BASE_URL}hero.png`} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover" />
        <div className="absolute inset-0 bg-gradient-to-br from-[hsl(232_52%_16%/.35)] via-[hsl(232_52%_16%/.55)] to-[hsl(232_52%_12%/.95)]" />
        <div className="alpona-dots absolute inset-0 opacity-25" />
        <div className="relative flex h-full flex-col justify-between p-12 text-[hsl(40_40%_94%)]">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[hsl(40_40%_94%/.72)]">
            <span className="h-px w-8 bg-[hsl(40_88%_62%)]" /> A learning journey rooted in practice
          </p>
          <div className="max-w-lg">
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[hsl(40_88%_62%)]">Final-year internships · West Bengal</p>
            <h2 className="mt-4 font-display text-5xl font-semibold leading-[1.02] xl:text-6xl">
              Learn, practise and <em className="text-[hsl(40_88%_62%)]">build your project</em>.
            </h2>
            <ol className="mt-10 space-y-3">
              {JOURNEY.map((j, i) => (
                <li key={j.k} className="rise flex gap-4 rounded-2xl bg-[hsl(232_52%_12%/.55)] p-4 ring-1 ring-white/10 backdrop-blur-sm" style={{ animationDelay: `${200 + i * 120}ms` }}>
                  <span className="font-mono text-xs text-[hsl(40_88%_62%)]">0{i + 1}</span>
                  <div>
                    <p className="font-display text-lg font-semibold">{j.k} <span className="ml-1 text-sm font-normal opacity-60">{j.bn}</span></p>
                    <p className="text-sm opacity-75">{j.t}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <p className="flex items-center gap-2 text-xs opacity-60"><CoachMark className="h-3.5 w-3.5" /> Get study help in English, Bangla or Hindi. It does not count towards your grade.</p>
        </div>
      </div>

      {/* Form side */}
      <div className="auth-form-side relative flex min-h-[100dvh] items-center justify-center bg-background px-5 py-8 sm:px-8 lg:rounded-l-[2.5rem] lg:py-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border-[18px] border-dashed border-accent/10" />
        <div className="auth-content relative w-full max-w-[440px]">
          <Link href="/" className="mb-6 inline-flex w-fit items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:mb-8" data-testid="link-home-mobile">
            <img src={`${import.meta.env.BASE_URL}adhyayaan-logo.png`} alt="Adhyayaan home" className="h-14 w-auto max-w-[240px] object-contain object-left sm:h-16" />
          </Link>
          <div className="relative mb-8 lg:hidden">
            <img src={`${import.meta.env.BASE_URL}hero.png`} alt="" className="h-36 w-full rounded-2xl object-cover" />
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-t from-primary/70 to-transparent" />
            <p className="absolute bottom-3 left-4 right-4 font-display text-lg leading-tight text-primary-foreground">A coach at every step of your internship.</p>
          </div>

          {(mode === 'login' || mode === 'register') && <div role="tablist" aria-label="Account" className="auth-tabs relative mb-7 grid grid-cols-2 rounded-full bg-secondary p-1">
            <span aria-hidden className={`absolute inset-y-1 w-[calc(50%-4px)] rounded-full bg-card shadow-sm ring-1 ring-border transition-transform duration-300 ${mode === 'login' ? 'translate-x-1' : 'translate-x-[calc(100%+4px)]'}`} />
            <Link href={authHref('login', next)} role="tab" aria-selected={mode === 'login'} data-testid="tab-login"
              className={`relative z-10 rounded-full py-2 text-center text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === 'login' ? 'text-primary' : 'text-muted-foreground hover:text-primary'}`}>Sign in</Link>
            <Link href={authHref('register', next)} role="tab" aria-selected={mode === 'register'} data-testid="tab-register"
              className={`relative z-10 rounded-full py-2 text-center text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === 'register' ? 'text-primary' : 'text-muted-foreground hover:text-primary'}`}>Create account</Link>
          </div>}

          <section className="auth-panel">
            {children}
          </section>

          {(mode === 'login' || mode === 'register') && <div className="mt-8 flex items-center gap-3 border-t border-dashed pt-6">
            <Compass className="h-4 w-4 text-accent" />
            <p className="flex-1 text-sm text-muted-foreground">Just looking?</p>
            <Link href="/explore" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" data-testid="link-browse">
              Browse internships <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>}
        </div>
      </div>
    </div>
  );
}

function Field({ id, label, hint, ...p }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium text-primary">{label}</Label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className="h-12 rounded-xl border-input bg-card px-4 text-[15px] transition-shadow focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-accent/15 focus-visible:ring-offset-0" data-testid={`input-${id}`} {...p} />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function PasswordField({ id, label, hint, ...p }: { id: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium text-primary">{label}</Label>
      <div className="relative">
        <Input id={id} type={show ? 'text' : 'password'} aria-describedby={hint ? `${id}-hint` : undefined} className="h-12 rounded-xl border-input bg-card px-4 pr-12 text-[15px] focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-accent/15 focus-visible:ring-offset-0" data-testid={`input-${id}`} {...p} />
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
    <div className="mt-8">
      <a href={href} onClick={() => setLeaving(true)} aria-busy={leaving} data-testid="button-google-signin"
        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-card text-[15px] font-semibold text-foreground shadow-sm transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {leaving ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />}{label}
      </a>
      <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground" aria-hidden><span className="h-px flex-1 bg-border" />or use your email<span className="h-px flex-1 bg-border" /></div>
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
      <h1 className="font-display text-4xl font-semibold leading-tight text-primary">Welcome back.</h1>
      <p className="mt-2 text-muted-foreground">{next ? 'Sign in and we will take you right back to where you were.' : 'Pick up your pathway exactly where you left it.'}</p>
      <GoogleSignIn next={next} label="Continue with Google" />
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate={false}>
        <Field id="email" label="Email" type="email" autoComplete="email" inputMode="email" maxLength={254} required autoFocus={!googleError} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@college.ac.in" />
        <div>
          <PasswordField id="password" label="Password" autoComplete="current-password" minLength={10} maxLength={128} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <p className="mt-2 text-right text-sm"><Link href={`/forgot-password${f.email.trim() ? `?email=${encodeURIComponent(f.email.trim())}` : ''}`} className="font-medium text-accent underline-offset-4 hover:underline" data-testid="link-forgot-password">Forgot password?</Link></p>
        </div>
        <ErrorNote err={err} />
        <Button type="submit" disabled={login.isPending} className="h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-login">
          {login.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Signing in</> : <>Sign in <ArrowRight className="ml-2 h-4 w-4" /></>}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">New to Adhyayaan? <Link href={authHref('register', next)} className="font-medium text-accent underline-offset-4 hover:underline" data-testid="link-register">Create a free account</Link></p>
    </Frame>
  );
}

const SIGNUP_STEPS = ['Your account', 'About you', 'Confirm email'] as const;

function StepProgress({ step }: { step: number }) {
  return (
    <div className="mb-6" data-testid="signup-progress">
      <p className="text-[13px] font-medium text-muted-foreground">Step {step + 1} of {SIGNUP_STEPS.length} · <span className="text-primary">{SIGNUP_STEPS[step]}</span></p>
      <div className="mt-2 grid grid-cols-3 gap-1.5" aria-hidden>
        {SIGNUP_STEPS.map((label, i) => <span key={label} className={`h-1.5 rounded-full transition-colors ${i <= step ? 'bg-accent' : 'bg-secondary'}`} />)}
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
  const primary = 'h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90';

  return (
    <Frame mode="register">
      <StepProgress step={step} />
      {step === 0 && <>
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary">Create your account</h1>
        <p className="mt-2 text-muted-foreground">It’s free to join. It takes about a minute.</p>
        <GoogleSignIn next={next} label="Sign up with Google" />
        <form onSubmit={submitAccount} className="mt-6 space-y-4">
          <Field id="name" label="Full name" minLength={2} maxLength={100} required autoFocus value={f.name} onChange={set('name')} autoComplete="name" />
          <Field id="email" label="Email" type="email" inputMode="email" maxLength={254} required value={f.email} onChange={set('email')} autoComplete="email" placeholder="you@gmail.com" hint="We will send a code to this email to confirm it." />
          <div>
            <PasswordField id="password" label="Password" minLength={10} maxLength={128} required value={f.password} onChange={set('password')} autoComplete="new-password" hint={pwLen >= 10 ? 'Length looks good.' : `At least 10 characters (${pwLen}/10).`} />
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div className={`h-full origin-left rounded-full transition-transform duration-300 ${pwLen >= 10 ? 'bg-[hsl(168_40%_36%)]' : 'bg-accent'}`} style={{ transform: `scaleX(${Math.min(1, pwLen / 10)})` }} />
            </div>
          </div>
          <ErrorNote err={err} />
          <Button type="submit" disabled={requestCode.isPending} className={primary} data-testid="button-next-about">
            {requestCode.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending code</> : <>Next: about you <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </form>
        <p className="mt-6 text-sm text-muted-foreground">Already registered? <Link href={authHref('login', next)} className="font-medium text-accent underline-offset-4 hover:underline" data-testid="link-login">Sign in</Link></p>
      </>}

      {step === 1 && <>
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary">Tell us about you</h1>
        <p className="mt-2 text-muted-foreground">This helps us suggest the right internships. We have sent your code to <strong className="font-semibold text-foreground">{sent?.email}</strong>.</p>
        <form onSubmit={submitAbout} className="mt-6 space-y-6">
          <AboutYou f={stage} onChange={(value) => { setErr(null); setStage(value); }} />
          <ErrorNote err={err} />
          <Button type="submit" className={primary} data-testid="button-next-code">Next: confirm email <ArrowRight className="ml-2 h-4 w-4" /></Button>
        </form>
        <div className="mt-4">{back(0, 'Back')}</div>
      </>}

      {step === 2 && <>
        <MailCheck className="h-10 w-10 text-accent" aria-hidden />
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight text-primary">Check your email</h1>
        <p className="mt-2 text-muted-foreground" role="status" data-testid="text-code-sent">{sent?.message}</p>
        <form onSubmit={submitCode} className="mt-8 space-y-4" data-testid="form-signup-code">
          <Field id="signup-code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="h-14 rounded-xl bg-card px-4 text-center font-mono text-2xl tracking-[0.5em]" />
          <ErrorNote err={err} />
          <Button type="submit" disabled={reg.isPending} className={primary} data-testid="button-register">
            {reg.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating account</> : <>Create my account <ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </form>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {back(1, 'Back')}
          <span className="flex flex-wrap items-center gap-4 text-sm">
            <button type="button" onClick={() => go(0)} className="min-h-11 font-medium text-primary underline-offset-4 hover:underline" data-testid="button-change-email">Change email</button>
            <button type="button" onClick={sendCode} disabled={waitSeconds > 0 || requestCode.isPending} className="min-h-11 font-medium text-accent underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline" data-testid="button-resend-code">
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
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">One more step</p>
      <h1 className="mt-2 font-display text-4xl font-semibold leading-tight text-primary">Welcome, {user.name.split(/\s+/)[0]}.</h1>
      <p className="mt-2 text-muted-foreground">You signed in with Google as <strong className="font-semibold text-foreground">{user.email}</strong>. Tell us a little about yourself, so we can suggest the right internships.</p>
      <form onSubmit={submit} className="mt-8 space-y-4" data-testid="form-complete-profile">
        <AboutYou f={f} onChange={(value) => { setErr(null); setF(value); }} />
        <ErrorNote err={err} />
        <Button type="submit" disabled={save.isPending} className="h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-complete-profile">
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
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight text-primary">Check your email</h1>
        <p className="mt-3 text-muted-foreground">{sent}</p>
        <p className="mt-3 text-sm text-muted-foreground">Signed up with Google? You can still use this to set a password for your account.</p>
        <Button type="button" variant="outline" onClick={() => setSent(null)} className="mt-6 h-11 rounded-xl" data-testid="button-reset-send-again">Use a different email</Button>
      </div> : <>
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary">Forgot your password?</h1>
        <p className="mt-2 text-muted-foreground">Enter the email you use for Adhyayaan. We will send you a link to choose a new password.</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <Field id="reset-email" label="Email" type="email" autoComplete="email" inputMode="email" maxLength={254} required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.ac.in" />
          <ErrorNote err={err} />
          <Button type="submit" disabled={request.isPending} className="h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-request-reset">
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
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary">This link has expired</h1>
        <p className="mt-3 text-muted-foreground">Reset links work once, for 30 minutes. Ask for a new one and use the latest email we send.</p>
        <Button asChild className="mt-6 h-12 rounded-xl bg-accent px-5 text-base hover:bg-accent/90"><Link href="/forgot-password" data-testid="link-request-new-reset">Send a new link <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
      </div> : <>
        <h1 className="font-display text-4xl font-semibold leading-tight text-primary">Choose a new password</h1>
        <p className="mt-2 text-muted-foreground">For <strong className="font-semibold text-foreground">{status.email}</strong>. Every other device will be signed out.</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <div>
            <PasswordField id="new-password" label="New password" autoComplete="new-password" minLength={10} maxLength={128} required autoFocus value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} hint={pwLen >= 10 ? 'Length looks good.' : `At least 10 characters (${pwLen}/10).`} />
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
              <div className={`h-full origin-left rounded-full transition-transform duration-300 ${pwLen >= 10 ? 'bg-[hsl(168_40%_36%)]' : 'bg-accent'}`} style={{ transform: `scaleX(${Math.min(1, pwLen / 10)})` }} />
            </div>
          </div>
          <PasswordField id="confirm-password" label="Enter it again" autoComplete="new-password" minLength={10} maxLength={128} required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          <ErrorNote err={err} />
          <Button type="submit" disabled={resetPassword.isPending} className="h-12 w-full rounded-xl bg-accent text-base hover:bg-accent/90" data-testid="button-reset-password">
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
