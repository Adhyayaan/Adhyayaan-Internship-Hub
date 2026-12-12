import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Clock, Eye, Loader2, LogOut, RotateCcw, ShieldCheck, Sparkles, Target, Timer } from 'lucide-react';
import {
  getGetLearningProfileQueryKey, getGetLearningProfileReportQueryKey, getGetSessionQueryKey, getGetDashboardQueryKey,
  saveLearningProfileConsent, saveLearningProfileContext, skipLearningProfile, startLearningProfileSitting, useGetLearningProfile, useGetLearningProfileReport,
  type LearningProfileAttempt, type LearningProfileContext, type LearningProfileReport, type LearningProfileState,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { errMsg, safeNext, useAuth, useSignOut, useTitle } from '@/lib/app';
import { CONTEXT_ORDER, LANG_NAMES, contextQuestions, fmtDate, tr, type ContextKey, type Lang, type UiKey } from '@/lib/learning-profile-i18n';
import { FocusShell, LanguagePicker, MobileStep, type StepId } from '@/components/learning-profile/shell';
import { ProfileRunner } from '@/components/learning-profile/runner';
import { AdaptList, FitQuestion } from '@/components/learning-profile/report';

const profileKey = getGetLearningProfileQueryKey();
const reportKey = getGetLearningProfileReportQueryKey();

function useNext() {
  return safeNext(new URLSearchParams(useSearch()).get('next'), '/');
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex grow flex-col items-center justify-center gap-3 py-16 text-center">{children}</div>;
}

function LoadError({ lang, error, onRetry }: { lang: Lang; error: unknown; onRetry: () => void }) {
  return (
    <Centered>
      <p className="font-semibold text-primary">{tr(lang, 'loadError')}</p>
      <p className="text-sm text-muted-foreground">{errMsg(error)}</p>
      <Button onClick={onRetry} variant="outline"><RotateCcw aria-hidden className="mr-2 h-4 w-4" />{tr(lang, 'retry')}</Button>
    </Centered>
  );
}

/** /onboarding: welcome and consent, about you, part 1, then a first look at the profile. */
export default function Onboarding() {
  useTitle('Your learning profile');
  const { user } = useAuth();
  const next = useNext();
  const [, nav] = useLocation();
  const qc = useQueryClient();
  const q = useGetLearningProfile({ query: { queryKey: profileKey, enabled: !!user } });
  const state = q.data;
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => { if (state?.consentedAt) setLang(state.language); }, [state?.consentedAt, state?.language]);
  const [firstLook, setFirstLook] = useState<LearningProfileReport | null>(null);
  const [retaking, setRetaking] = useState(false);
  const pendingRef = useRef(false);
  const required = !!user && user.assessmentRequired && !user.assessmentCompletedAt;
  const { signOut, isPending: signingOut } = useSignOut();

  const sitting1 = state?.sittings.find((s) => s.sitting === 1);
  const step: StepId = firstLook && !retaking ? 'firstLook'
    : !state || !state.consentedAt ? 'welcome'
    : !state.context ? 'about'
    : retaking || sitting1?.status !== 'done' ? 'part1'
    : 'firstLook';

  const leave = (to: string) => { if (!pendingRef.current || window.confirm(tr(lang, 'leaveWarning'))) nav(to); };
  const changeLang = async (l: Lang) => {
    if (pendingRef.current && !window.confirm(tr(lang, 'leaveWarning'))) return;
    if (state?.consentedAt) {
      // Save first so the test reloads in the new language.
      const s = await saveLearningProfileConsent({ language: l, consentVersion: state.consentVersion });
      qc.setQueryData(profileKey, s);
      void qc.invalidateQueries({ queryKey: reportKey });
    }
    setLang(l);
  };

  // Postpone the assessment for this sign-in only; the next sign-in brings the student back here.
  const skip = async () => {
    if (pendingRef.current && !window.confirm(tr(lang, 'leaveWarning'))) return;
    if (required) qc.setQueryData(getGetSessionQueryKey(), await skipLearningProfile());
    nav(next);
  };

  const right = (
    <>
      <LanguagePicker lang={lang} onChange={(l) => void changeLang(l)} />
      {required && step !== 'welcome' && step !== 'firstLook' && (
        <Button variant="ghost" size="sm" className="h-9" onClick={() => void skip().catch(() => undefined)} data-testid="button-profile-skip-header">{tr(lang, 'later')}</Button>
      )}
      {required ? (
        <Button variant="outline" size="sm" onClick={() => void signOut()} disabled={signingOut} className="h-9" data-testid="button-signout">
          {signingOut ? <Loader2 className="h-4 w-4 animate-spin sm:mr-1.5" /> : <LogOut className="h-4 w-4 sm:mr-1.5" />}<span className="hidden sm:inline">{tr(lang, 'signOut')}</span>
        </Button>
      ) : (
        <Button variant="ghost" size="sm" className="h-9" onClick={() => leave(next)} data-testid="button-profile-exit">{tr(lang, 'saveExit')}</Button>
      )}
    </>
  );

  const finishedPartOne = useCallback((report: LearningProfileReport) => {
    setFirstLook(report);
    setRetaking(false);
    qc.setQueryData(reportKey, report);
    void qc.invalidateQueries({ queryKey: profileKey });
    void qc.invalidateQueries({ queryKey: getGetSessionQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    window.scrollTo({ top: 0 });
  }, [qc]);

  let body;
  if (q.isLoading || !user) body = <Centered><Loader2 aria-hidden className="h-7 w-7 animate-spin text-accent" /></Centered>;
  else if (!state) body = <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  else if (step === 'welcome') body = <Welcome lang={lang} setLang={setLang} state={state} onDone={(s) => qc.setQueryData(profileKey, s)} onSkip={skip} />;
  else if (step === 'about') body = <AboutYou lang={lang} state={state} onDone={(s) => qc.setQueryData(profileKey, s)} />;
  else if (step === 'part1') body = <Sitting lang={lang} sitting={1} pendingRef={pendingRef} onSubmitted={finishedPartOne} />;
  else body = <FirstLook lang={lang} state={state} initial={firstLook} next={next} onRetake={() => setRetaking(true)} />;

  return (
    <FocusShell lang={lang} step={step} right={right} wide={step === 'welcome' || step === 'firstLook'}>
      <MobileStep lang={lang} step={step} />
      {body}
    </FocusShell>
  );
}

/** Starts (or resumes) a sitting and runs it. Used by part 1 here and part 2 on its own page. */
export function Sitting({ lang, sitting, pendingRef, onSubmitted }: {
  lang: Lang; sitting: 1 | 2; pendingRef: React.MutableRefObject<boolean>; onSubmitted: (r: LearningProfileReport) => void;
}) {
  const [attempt, setAttempt] = useState<LearningProfileAttempt | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    startLearningProfileSitting(sitting).then((a) => { if (live) setAttempt(a); }, (e) => { if (live) setError(e); });
    return () => { live = false; };
  }, [sitting, lang, tries]);
  if (error) return <LoadError lang={lang} error={error} onRetry={() => setTries((n) => n + 1)} />;
  if (!attempt || attempt.language !== lang) return <Centered><Loader2 aria-hidden className="h-7 w-7 animate-spin text-accent" /></Centered>;
  return <ProfileRunner key={`${attempt.id}-${attempt.language}`} attempt={attempt} lang={lang} pendingRef={pendingRef} onSubmitted={onSubmitted} />;
}

/* ------------------------------------------------------------------ */
/* Welcome and consent                                                 */
/* ------------------------------------------------------------------ */

const PART_LABELS: Record<string, UiKey> = { work: 'howYouWork', learn: 'howYouLearn', think: 'howYouThink', enjoy: 'whatYouEnjoy', scenarios: 'workScenarios' };

function Welcome({ lang, setLang, state, onDone, onSkip }: {
  lang: Lang; setLang: (l: Lang) => void; state: LearningProfileState; onDone: (s: LearningProfileState) => void; onSkip: () => Promise<void>;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<'begin' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstName = state.prefill.name.trim().split(/\s+/)[0];
  const draft = !state.reviewedLanguages.includes(lang);
  const aboutCount = CONTEXT_ORDER.length;
  const totalQuestions = aboutCount + state.sittings.reduce((n, s) => n + s.total, 0);
  const totalMinutes = 2 + state.sittings.reduce((n, s) => n + s.minutes, 0);

  const run = async (kind: 'begin' | 'skip', action: () => Promise<void>) => {
    setBusy(kind); setError(null);
    try { await action(); } catch (e) { setError(errMsg(e)); setBusy(null); }
  };
  const begin = () => run('begin', async () => onDone(await saveLearningProfileConsent({ language: lang, consentVersion: state.consentVersion })));

  const steps = [
    { key: 'about', label: tr(lang, 'stepAbout'), when: tr(lang, 'now'), meta: [tr(lang, 'questionsN', { n: aboutCount }), tr(lang, 'aboutMin', { n: 2 })], sub: tr(lang, 'aboutYouSub', { n: aboutCount }), parts: [] as LearningProfileState['sittings'][number]['parts'] },
    ...state.sittings.map((s) => ({
      key: `part${s.sitting}`, label: tr(lang, s.sitting === 1 ? 'stepPartOne' : 'stepPartTwo'),
      when: s.sitting === 1 ? tr(lang, 'now') : tr(lang, 'withinDays', { n: 7 }),
      meta: [tr(lang, 'questionsN', { n: s.total }), tr(lang, 'aboutMin', { n: s.minutes })], sub: '', parts: s.parts,
    })),
  ];
  const facts = [
    { icon: <Target className="h-4 w-4" />, title: tr(lang, 'noRightAnswers'), sub: tr(lang, 'noRightAnswersSub') },
    { icon: <ShieldCheck className="h-4 w-4" />, title: tr(lang, 'saved'), sub: tr(lang, 'savedSub') },
  ];
  const sees = [tr(lang, 'whoSeesYou'), tr(lang, 'whoSeesGuide'), tr(lang, 'whoSeesAi'), tr(lang, 'whoSeesAdmin')];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6">
      <section className="relative overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8" aria-labelledby="profile-welcome-title">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/25 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-[hsl(var(--turmeric)/0.18)] blur-2xl" />
        <p className="relative text-xs font-bold uppercase tracking-wide text-[hsl(var(--turmeric))]">{tr(lang, 'welcomeKicker')}{firstName ? ` · ${firstName}` : ''}</p>
        <h1 id="profile-welcome-title" className="font-display relative mt-2 text-[1.7rem] font-bold leading-tight sm:text-4xl">{tr(lang, 'welcomeTitle')}</h1>
        <p className="relative mt-3 max-w-xl text-[15px] leading-relaxed text-primary-foreground/85">{tr(lang, 'welcomeLead')}</p>

        <div className="relative mt-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-sm font-bold">{tr(lang, 'inside')}</h2>
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[hsl(var(--turmeric))]" data-testid="text-profile-totals"><Clock aria-hidden className="h-3.5 w-3.5" />{tr(lang, 'totals', { q: totalQuestions, m: totalMinutes })}</p>
        </div>
        <ol className="relative mt-3 space-y-2.5">
          {steps.map((st, i) => (
            <li key={st.key} className="rounded-xl bg-white/10 p-3.5 backdrop-blur-sm" data-testid={`profile-plan-${st.key}`}>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">{i + 1}</span>
                <span className="text-sm font-bold">{st.label}</span>
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide">{st.when}</span>
                <span className="ml-auto text-[13px] text-primary-foreground/80">{st.meta.join(' · ')}</span>
              </div>
              {st.sub && <p className="mt-1.5 pl-[2.125rem] text-[13px] leading-snug text-primary-foreground/75">{st.sub}</p>}
              {st.parts.length > 0 && (
                <ul className="mt-1.5 space-y-1 pl-[2.125rem]">
                  {st.parts.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-2 text-[13px] leading-snug text-primary-foreground/80">
                      <span className="font-medium text-primary-foreground">{PART_LABELS[p.id] ? tr(lang, PART_LABELS[p.id]!) : p.title}</span>
                      <span>· {tr(lang, 'questionsN', { n: p.itemCount })}</span>
                      {p.timeLimitSec ? <span className="inline-flex items-center gap-1 rounded-full bg-[hsl(var(--turmeric)/0.22)] px-2 py-0.5 text-[11px] font-semibold text-[hsl(var(--turmeric))]"><Timer aria-hidden className="h-3 w-3" />{tr(lang, 'timer', { n: Math.round(p.timeLimitSec / 60) })}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
        <ul className="relative mt-4 grid gap-2.5 sm:grid-cols-2">
          {facts.map((f) => (
            <li key={f.title} className="flex gap-2.5 rounded-xl bg-white/10 p-3 backdrop-blur-sm">
              <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-white">{f.icon}</span>
              <span><span className="block text-sm font-bold">{f.title}</span><span className="block text-[13px] leading-snug text-primary-foreground/75">{f.sub}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-white p-5 sm:p-6" aria-labelledby="profile-consent-title">
        <h2 className="text-sm font-bold text-primary">{tr(lang, 'chooseLanguage')}</h2>
        <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr(lang, 'chooseLanguage')}>
          {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
              className={`min-h-11 rounded-lg border text-sm font-semibold transition ${lang === l ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-primary hover:border-primary/40'}`}
              data-testid={`button-lang-${l}`}>{LANG_NAMES[l]}</button>
          ))}
        </div>
        {draft && <p className="mt-2 rounded-md bg-[hsl(var(--turmeric)/0.12)] px-3 py-2 text-xs text-foreground/80">{tr(lang, 'draftLanguage')}</p>}

        <h2 id="profile-consent-title" className="mt-5 flex items-center gap-1.5 text-sm font-bold text-primary"><Eye aria-hidden className="h-4 w-4 text-accent" />{tr(lang, 'whoSees')}</h2>
        <ul className="mt-2 space-y-2">
          {sees.map((s) => (
            <li key={s} className="flex gap-2 text-[13px] leading-snug text-foreground/85">
              <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--ledger))]" strokeWidth={3} />{s}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{tr(lang, 'notExam')}</p>

        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-background p-3">
          <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" data-testid="checkbox-profile-consent" />
          <span className="text-[13px] font-medium leading-snug text-primary">{tr(lang, 'consentLabel')}</span>
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        <Button onClick={() => void begin()} disabled={!agreed || busy !== null} className="mt-4 min-h-11 w-full" data-testid="button-profile-consent">
          {busy === 'begin' ? <Loader2 aria-hidden className="mr-2 h-4 w-4 animate-spin" /> : null}{tr(lang, 'begin')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" />
        </Button>

        <div className="mt-4 border-t border-border pt-4">
          <Button variant="outline" onClick={() => void run('skip', onSkip)} disabled={busy !== null} className="min-h-11 w-full" data-testid="button-profile-skip">
            {busy === 'skip' ? <Loader2 aria-hidden className="mr-2 h-4 w-4 animate-spin" /> : null}{tr(lang, 'skipNow')}
          </Button>
          <p className="mt-2 text-xs leading-snug text-muted-foreground">{tr(lang, 'skipNote')}</p>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* About you                                                           */
/* ------------------------------------------------------------------ */

type Draft = Partial<Record<ContextKey, string | string[]>>;

function AboutYou({ lang, state, onDone }: { lang: Lang; state: LearningProfileState; onDone: (s: LearningProfileState) => void }) {
  const [draft, setDraft] = useState<Draft>(() => ({ ...(state.context ?? {}), ...(state.context ? {} : { learningLanguage: state.language }) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const complete = CONTEXT_ORDER.every((k) => { const v = draft[k]; return Array.isArray(v) ? v.length > 0 : !!v; });

  const toggle = (key: ContextKey, value: string) => setDraft((d) => {
    if (!contextQuestions[key].multi) return { ...d, [key]: value };
    const cur = (d[key] as string[] | undefined) ?? [];
    // "None yet" and "Not sure yet" cannot be combined with other choices.
    const exclusive = value === 'none' || value === 'unsure';
    const nextVals = cur.includes(value) ? cur.filter((v) => v !== value) : exclusive ? [value] : [...cur.filter((v) => v !== 'none' && v !== 'unsure'), value];
    return { ...d, [key]: nextVals };
  });

  const save = async () => {
    if (!complete) { setError(tr(lang, 'answerAll')); return; }
    setBusy(true); setError(null);
    try { onDone(await saveLearningProfileContext(draft as unknown as LearningProfileContext)); window.scrollTo({ top: 0 }); }
    catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <section aria-labelledby="profile-about-title">
      <h1 id="profile-about-title" className="font-display text-2xl font-bold text-primary sm:text-3xl">{tr(lang, 'aboutTitle')}</h1>
      <p className="mt-1.5 text-[15px] text-foreground/80">{tr(lang, 'aboutLead')}</p>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl bg-secondary/70 px-4 py-3 text-sm">
        <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr(lang, 'fromSignup')}</span>
        <span><span className="text-muted-foreground">{tr(lang, 'college')}:</span> <b className="text-primary">{state.prefill.college}</b></span>
        <span><span className="text-muted-foreground">{tr(lang, 'discipline')}:</span> <b className="text-primary">{state.prefill.discipline}</b></span>
        <span className="text-xs text-muted-foreground">{tr(lang, 'editInProfile')}</span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {CONTEXT_ORDER.map((key) => {
          const q = contextQuestions[key];
          const val = draft[key];
          const wideCard = q.options.length > 4;
          return (
            <fieldset key={key} className={`rounded-xl border border-border bg-white p-4 ${wideCard ? 'sm:col-span-2' : ''}`} data-testid={`context-${key}`}>
              <legend className="contents">
                <span className="text-sm font-bold text-primary">{q.label[lang]}</span>
                {q.multi && <span className="ml-1.5 text-xs text-muted-foreground">({tr(lang, 'pickAll')})</span>}
              </legend>
              <div className="mt-2.5 flex flex-wrap gap-1.5" role={q.multi ? 'group' : 'radiogroup'}>
                {q.options.map((opt) => {
                  const on = Array.isArray(val) ? val.includes(opt.value) : val === opt.value;
                  return (
                    <button key={opt.value} type="button" role={q.multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => toggle(key, opt.value)}
                      className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-primary hover:border-primary/40'}`}
                      data-testid={`context-${key}-${opt.value}`}>
                      {on && <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />}{opt.label[lang]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 -mx-4 mt-4 flex justify-end border-t border-border/60 bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
        <Button onClick={() => void save()} disabled={busy} className="min-h-11 px-6" data-testid="button-profile-context">
          {busy && <Loader2 aria-hidden className="mr-2 h-4 w-4 animate-spin" />}{tr(lang, 'continue')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* First look                                                          */
/* ------------------------------------------------------------------ */

function FirstLook({ lang, state, initial, next, onRetake }: { lang: Lang; state: LearningProfileState; initial: LearningProfileReport | null; next: string; onRetake: () => void }) {
  const q = useGetLearningProfileReport({ query: { queryKey: reportKey, enabled: !initial || initial.language !== lang } });
  const [report, setReport] = useState<LearningProfileReport | null>(initial);
  useEffect(() => { if (q.data) setReport(q.data); }, [q.data]);
  const [, nav] = useLocation();
  if (!report || report.language !== lang) {
    return q.error ? <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} /> : <Centered><Loader2 aria-hidden className="h-7 w-7 animate-spin text-accent" /></Centered>;
  }
  const look = report.firstLook.map((id) => report.scales.find((s) => s.id === id)!).filter(Boolean);
  const part2 = state.sittings.find((s) => s.sitting === 2);
  const due = report.dueAt ? fmtDate(report.dueAt, lang) : null;
  const retake = report.quality.core === 'retake';

  return (
    <div className="space-y-4">
      <header>
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[hsl(var(--ledger))]"><Check aria-hidden className="h-4 w-4" strokeWidth={3} />{tr(lang, 'firstLookKicker')}</p>
        <h1 className="font-display mt-1 text-2xl font-bold text-primary sm:text-3xl">{tr(lang, 'firstLookTitle')}</h1>
        <p className="mt-1 text-[15px] text-foreground/80">{tr(lang, 'firstLookLead')}</p>
      </header>
      {retake && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-[hsl(var(--turmeric)/0.5)] bg-[hsl(var(--turmeric)/0.1)] p-4 text-sm">
          <p className="min-w-0 grow basis-64">{tr(lang, 'qualityRetake')}</p>
          <Button size="sm" variant="outline" className="bg-white" onClick={onRetake} data-testid="button-profile-retake">{tr(lang, 'retakePart')}</Button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
          {look.map((s) => <FitQuestion key={s.id} lang={lang} scale={s} options={report.fitOptions} />)}
        </ul>
        <div className="space-y-4">
          <AdaptList lang={lang} adapt={report.adapt} />
          {part2 && part2.status !== 'done' && (
            <section className="rounded-xl bg-primary p-5 text-primary-foreground" aria-labelledby="profile-part2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[hsl(var(--turmeric))]"><Sparkles aria-hidden className="h-4 w-4" />{tr(lang, 'stepPartTwo')}</p>
              <h2 id="profile-part2" className="mt-1 text-lg font-bold">{tr(lang, 'partTwoNext')}</h2>
              <p className="mt-1 text-sm text-primary-foreground/80">{tr(lang, 'partTwoNextSub', { n: part2.minutes, date: due ?? '' })}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button className="min-h-11 bg-accent hover:bg-accent/90" onClick={() => nav('/learning-profile/test/2')} data-testid="button-profile-start-part2">{tr(lang, 'startPartTwo')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Button>
                <Button asChild variant="ghost" className="min-h-11 text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"><Link href={next} data-testid="link-profile-later">{tr(lang, 'later')}</Link></Button>
              </div>
            </section>
          )}
          {part2?.status === 'done' && (
            <Button asChild className="min-h-11 w-full"><Link href="/learning-profile">{tr(lang, 'reportTitle')}<ArrowRight aria-hidden className="ml-2 h-4 w-4" /></Link></Button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Part 2 (and retakes) on their own page                              */
/* ------------------------------------------------------------------ */

export function ProfileTestPage({ sitting }: { sitting: 1 | 2 }) {
  useTitle('Your learning profile');
  const [, nav] = useLocation();
  const qc = useQueryClient();
  const q = useGetLearningProfile({ query: { queryKey: profileKey } });
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => { if (q.data) setLang(q.data.language); }, [q.data]);
  const pendingRef = useRef(false);
  const leave = (to: string) => { if (!pendingRef.current || window.confirm(tr(lang, 'leaveWarning'))) nav(to); };
  const changeLang = async (l: Lang) => {
    if (!q.data || (pendingRef.current && !window.confirm(tr(lang, 'leaveWarning')))) return;
    qc.setQueryData(profileKey, await saveLearningProfileConsent({ language: l, consentVersion: q.data.consentVersion }));
    setLang(l);
  };
  const done = (report: LearningProfileReport) => {
    qc.setQueryData(reportKey, report);
    void qc.invalidateQueries({ queryKey: profileKey });
    nav('/learning-profile?done=1');
  };
  let body;
  if (q.isLoading) body = <Centered><Loader2 aria-hidden className="h-7 w-7 animate-spin text-accent" /></Centered>;
  else if (!q.data) body = <LoadError lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  else if (!q.data.consentedAt || !q.data.context || (sitting === 2 && !q.data.coreCompletedAt)) {
    body = <Centered><Button asChild><Link href="/onboarding">{tr(lang, 'continue')}</Link></Button></Centered>;
  } else body = <Sitting lang={lang} sitting={sitting} pendingRef={pendingRef} onSubmitted={done} />;
  return (
    <FocusShell lang={lang} step={sitting === 2 ? 'part2' : 'part1'} right={(
      <>
        <LanguagePicker lang={lang} onChange={(l) => void changeLang(l)} />
        <Button variant="ghost" size="sm" className="h-9" onClick={() => leave('/learning-profile')} data-testid="button-profile-exit">{tr(lang, 'saveExit')}</Button>
      </>
    )}>
      <MobileStep lang={lang} step={sitting === 2 ? 'part2' : 'part1'} />
      {body}
    </FocusShell>
  );
}
