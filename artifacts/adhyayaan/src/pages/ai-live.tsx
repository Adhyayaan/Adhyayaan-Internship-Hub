import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Link, useSearch } from 'wouter';
import { ArrowLeft, Briefcase, Captions, CaptionsOff, Hand, Headphones, Loader2, MessagesSquare, Mic, MicOff, PhoneOff, RotateCcw, Settings2, Volume2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetLiveUsageQueryKey, getListAiMessagesQueryKey, reportLiveSession, startLiveSession, useGetLiveUsage,
  type LiveReport, type LiveSessionInput, type LiveTurn,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, SignInWall } from '@/components/app/bits';
import { ReadAloudButton } from '@/components/app/read-aloud';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { AI_LANGS, type AiLang } from '@/lib/ai-languages';
import { LiveCall, liveSupported, openMic, unlockAudio, type EndReason, type LiveStatus } from '@/lib/live-call';

type Mode = 'interview' | 'english';
type Setup = {
  mode: Mode; language: AiLang; minutes: 5 | 10 | 15;
  role: string; kind: 'hr' | 'technical' | 'mixed';
  level: 'beginner' | 'intermediate' | 'advanced'; topic: string; corrections: 'live' | 'end';
  /** With earphones the learner can talk over Adhya; on a speaker the mic waits while she talks. */
  earphones: boolean;
};
type Phase =
  | { kind: 'setup' }
  | { kind: 'live' }
  | { kind: 'reporting' }
  | { kind: 'report'; report: LiveReport; transcript: LiveTurn[] }
  | { kind: 'short'; transcript: LiveTurn[] }
  | { kind: 'reportFailed'; message: string; id: string; seconds: number; transcript: LiveTurn[] };

const STORE = 'adhyayaan.live.setup';
const DEFAULTS: Setup = { mode: 'interview', language: 'en', minutes: 10, role: '', kind: 'mixed', level: 'intermediate', topic: 'Introducing yourself', corrections: 'end', earphones: false };
const ROLES = ['Software developer intern', 'Data analyst', 'Marketing executive', 'Customer support associate', 'Lab assistant', 'Teaching assistant'];
const TOPICS = ['Introducing yourself', 'My college and course', 'Hobbies and free time', 'Talking about a project', 'A phone call at work', 'Group discussion'];
const AVATAR = `${import.meta.env.BASE_URL}api/study-media/mentor-avatar.png`;
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function loadSetup(mode: string | null): Setup {
  let saved: Partial<Setup> = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Setup>; } catch { /* ignore */ }
  const s = { ...DEFAULTS, ...saved };
  if (mode === 'interview' || mode === 'english') s.mode = mode;
  return s;
}

const words = (t: LiveTurn[]) => t.filter((x) => x.role === 'user').reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export default function LivePractice() {
  useTitle('Live speaking practice');
  const { user, isLoading } = useAuth();
  const search = useSearch();
  const qc = useQueryClient();
  const usage = useGetLiveUsage({ query: { enabled: !!user, queryKey: getGetLiveUsageQueryKey() } });
  const [setup, setSetupState] = useState(() => loadSetup(new URLSearchParams(search).get('mode')));
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' });
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const call = useRef<LiveCall | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  /** Set synchronously on the first tap, so a double tap cannot open two sessions. */
  const startingRef = useRef(false);

  const setSetup = (patch: Partial<Setup>) => setSetupState((s) => {
    const next = { ...s, ...patch };
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  // Leaving the page ends the call; the report is still prepared and saved to the studio history.
  useEffect(() => () => call.current?.end('user'), []);
  useEffect(() => {
    if (phase.kind !== 'live') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase.kind]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: getGetLiveUsageQueryKey() });
    void qc.invalidateQueries({ queryKey: getListAiMessagesQueryKey() });
  };

  const requestReport = async (id: string, seconds: number, transcript: LiveTurn[]) => {
    setPhase({ kind: 'reporting' });
    try {
      const report = await reportLiveSession(id, { durationSeconds: Math.min(3600, seconds), transcript: transcript.slice(-300) });
      setPhase({ kind: 'report', report, transcript });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 422) setPhase({ kind: 'short', transcript });
      else setPhase({ kind: 'reportFailed', message: errMsg(e), id, seconds, transcript });
    } finally { refresh(); }
  };

  const finished = (c: LiveCall, id: string, reason: EndReason, message?: string) => {
    if (call.current === c) call.current = null;
    const transcript = c.transcript();
    const seconds = c.elapsed();
    if ((reason === 'error' || reason === 'lost') && words(transcript) < 8) {
      // Nothing to review: give the unused minutes back and explain.
      void reportLiveSession(id, { durationSeconds: seconds, transcript }).catch(() => {}).finally(refresh);
      setError(reason === 'lost' ? 'The connection dropped. Check your internet connection and start again.' : message ?? 'The live session stopped. Please start again.');
      setPhase({ kind: 'setup' });
      return;
    }
    void requestReport(id, seconds, transcript);
  };

  const start = async () => {
    if (startingRef.current || call.current) return;
    startingRef.current = true;
    // Inside the tap: phones only allow sound that starts from a tap.
    const audioContext = unlockAudio();
    const stopStarting = () => { startingRef.current = false; setStarting(false); };
    setError('');
    setStarting(true);
    let mic: MediaStream;
    try { mic = await openMic(); } catch (e) { void audioContext?.close().catch(() => {}); setError(errMsg(e)); stopStarting(); return; }
    const body: LiveSessionInput = {
      mode: setup.mode, language: setup.language, minutes: setup.minutes as LiveSessionInput['minutes'],
      ...(setup.mode === 'interview' ? { interview: { role: setup.role.trim(), kind: setup.kind } } : { english: { level: setup.level, topic: setup.topic.trim(), corrections: setup.corrections } }),
    };
    let session;
    try { session = await startLiveSession(body); } catch (e) {
      mic.getTracks().forEach((t) => t.stop());
      void audioContext?.close().catch(() => {});
      setError(errMsg(e));
      stopStarting();
      refresh();
      return;
    }
    const c: LiveCall = new LiveCall(mic, audio.current!, session, {
      onChange: rerender,
      onEnd: (reason, message) => finished(c, session.id, reason, message),
    }, { earphones: setup.earphones, language: setup.mode === 'english' ? 'en' : setup.language, audioContext });
    call.current = c;
    setPhase({ kind: 'live' });
    stopStarting();
    try { await c.connect(); } catch (e) { c.end('error', errMsg(e)); }
  };

  const title = setup.mode === 'interview' ? <>Practise your <em className="text-accent">interview</em> out loud</> : <>Speak <em className="text-accent">English</em> with confidence</>;
  return (
    <div>
      <audio ref={audio} autoPlay playsInline className="hidden" />
      <Link href="/ai" className="mb-4 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-back-studio">
        <ArrowLeft className="h-4 w-4" />AI studio
      </Link>
      <PageHeader kicker="Live speaking practice" title={title}
        sub="Talk with Adhya in real time, like a phone call. At the end you get a written feedback report. It is practice only and does not count towards your grade." />
      {isLoading ? <Skeleton className="h-96 rounded-3xl bg-secondary" />
        : !user ? <SignInWall what="practise speaking with Adhya" />
          : !liveSupported ? <Notice>This browser cannot make live voice calls. Open Adhyayaan in a recent version of Chrome, Edge, Safari or Firefox.</Notice>
            : phase.kind === 'setup' ? (
              <SetupView setup={setup} onChange={setSetup} usage={usage.data} usageLoading={usage.isLoading} error={error} starting={starting} onStart={start} />
            ) : phase.kind === 'live' ? (
              <LiveView call={call.current} setup={setup} />
            ) : phase.kind === 'reporting' ? (
              <div className="ink-card flex flex-col items-center gap-3 p-10 text-center" role="status" data-testid="live-reporting">
                <Loader2 className="h-7 w-7 animate-spin text-accent" />
                <p className="font-display text-xl font-semibold text-primary">Preparing your feedback report</p>
                <p className="max-w-sm text-sm text-muted-foreground">Adhya is reading back through what you said. This takes about 10 to 20 seconds.</p>
              </div>
            ) : phase.kind === 'report' ? (
              <ReportView report={phase.report} transcript={phase.transcript} setup={setup} onAgain={() => { setPhase({ kind: 'setup' }); void start(); }} onSetup={() => setPhase({ kind: 'setup' })} />
            ) : phase.kind === 'short' ? (
              <Notice>
                <p className="font-semibold text-foreground">There was not enough of your speech to review.</p>
                <p className="mt-1">Answer out loud in full sentences and stay a little longer next time. Check that your microphone is not muted.</p>
                <div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => setPhase({ kind: 'setup' })} data-testid="button-live-back-setup">Try again</Button></div>
              </Notice>
            ) : (
              <Notice>
                <p className="font-semibold text-foreground">{phase.message}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button onClick={() => void requestReport(phase.id, phase.seconds, phase.transcript)} data-testid="button-live-retry-report"><RotateCcw className="mr-1.5 h-4 w-4" />Try the report again</Button>
                  <Button variant="outline" onClick={() => setPhase({ kind: 'setup' })}>Back to setup</Button>
                </div>
              </Notice>
            )}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="ink-card p-6 text-sm leading-relaxed text-muted-foreground" data-testid="live-notice">{children}</div>;
}

function Segmented<T extends string | number>({ label, value, options, onChange, testid, disabled }: {
  label: string; value: T; options: { id: T; label: string; hint?: string }[]; onChange: (v: T) => void; testid: string; disabled?: (v: T) => boolean;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold text-foreground">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-2xl bg-secondary/60 p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const off = disabled?.(o.id) ?? false;
          return (
            <button key={String(o.id)} type="button" role="radio" aria-checked={value === o.id} disabled={off} onClick={() => onChange(o.id)} title={o.hint}
              className={`min-h-10 flex-1 rounded-xl px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 ${value === o.id ? 'bg-card font-semibold text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              data-testid={`${testid}-${o.id}`}>{o.label}</button>
          );
        })}
      </div>
    </fieldset>
  );
}

function SetupView({ setup, onChange, usage, usageLoading, error, starting, onStart }: {
  setup: Setup; onChange: (p: Partial<Setup>) => void; usage?: { usedSeconds: number; limitSeconds: number; remainingSeconds: number }; usageLoading: boolean;
  error: string; starting: boolean; onStart: () => void;
}) {
  const remaining = usage?.remainingSeconds ?? Infinity;
  const outOfTime = remaining < 60;
  const ready = setup.mode === 'interview' ? setup.role.trim().length >= 2 : setup.topic.trim().length >= 2;
  const field = setup.mode === 'interview' ? 'role' : 'topic';
  const chips = setup.mode === 'interview' ? ROLES : TOPICS;

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <form className="ink-card min-w-0 space-y-6 p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); if (ready && !outOfTime) onStart(); }}>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-foreground">What do you want to practise?</legend>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Practice type">
            {([
              { id: 'interview', icon: Briefcase, title: 'Job interview', text: 'A mock interview for a role you choose: HR, technical or both.' },
              { id: 'english', icon: MessagesSquare, title: 'Spoken English', text: 'A relaxed conversation at your level, with corrections.' },
            ] as const).map((m) => {
              const on = setup.mode === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => onChange({ mode: m.id })}
                  className={`flex min-w-0 items-start gap-3 rounded-2xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary bg-primary/[0.04]' : 'border-border bg-card hover:border-primary/40'}`}
                  data-testid={`button-live-mode-${m.id}`}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${on ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary'}`}><m.icon className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground">{m.title}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{m.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-2">
          <label htmlFor="live-subject" className="block text-sm font-semibold text-foreground">{setup.mode === 'interview' ? 'Role you are interviewing for' : 'Conversation topic'}</label>
          <Input id="live-subject" value={setup[field]} maxLength={80} onChange={(e) => onChange({ [field]: e.target.value })}
            placeholder={setup.mode === 'interview' ? 'For example: Junior web developer' : 'For example: My favourite festival'} className="h-11 bg-card" data-testid="input-live-subject" />
          <div className="flex flex-wrap gap-1.5" aria-label="Suggestions">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => onChange({ [field]: c })}
                className={`rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${setup[field] === c ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'}`}>{c}</button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          {setup.mode === 'interview' ? (
            <>
              <Segmented label="Interview type" value={setup.kind} onChange={(kind) => onChange({ kind })} testid="button-live-kind"
                options={[{ id: 'hr', label: 'HR' }, { id: 'technical', label: 'Technical' }, { id: 'mixed', label: 'Both' }]} />
              <Segmented label="Interview language" value={setup.language} onChange={(language) => onChange({ language })} testid="button-live-lang"
                options={AI_LANGS.map((l) => ({ id: l.id, label: l.label }))} />
            </>
          ) : (
            <>
              <Segmented label="Your level" value={setup.level} onChange={(level) => onChange({ level })} testid="button-live-level"
                options={[{ id: 'beginner', label: 'Beginner' }, { id: 'intermediate', label: 'Intermediate' }, { id: 'advanced', label: 'Advanced' }]} />
              <Segmented label="Mistakes" value={setup.corrections} onChange={(corrections) => onChange({ corrections })} testid="button-live-corrections"
                options={[{ id: 'live', label: 'Correct me as I speak' }, { id: 'end', label: 'Only in the report' }]} />
              <Segmented label="Help when I am stuck" value={setup.language} onChange={(language) => onChange({ language })} testid="button-live-lang"
                options={[{ id: 'en', label: 'English only' }, { id: 'bn', label: 'বাংলা' }, { id: 'hi', label: 'हिन्दी' }]} />
            </>
          )}
          <Segmented label="Length" value={setup.minutes} onChange={(minutes) => onChange({ minutes })} testid="button-live-minutes"
            options={[{ id: 5, label: '5 min' }, { id: 10, label: '10 min' }, { id: 15, label: '15 min' }]}
            disabled={(m) => m * 60 > remaining && m !== 5} />
        </div>

        <Segmented label="How will you hear Adhya?" value={setup.earphones ? 'earphones' : 'speaker'} onChange={(v) => onChange({ earphones: v === 'earphones' })} testid="button-live-audio"
          options={[{ id: 'speaker', label: 'Phone or laptop speaker' }, { id: 'earphones', label: 'Earphones' }]} />
        <p className="-mt-4 text-xs leading-relaxed text-muted-foreground" data-testid="text-live-audio-hint">
          {setup.earphones ? 'You can talk over Adhya to interrupt her, as in a real conversation.' : 'Your microphone pauses while Adhya speaks, so she does not hear herself. Tap “Interrupt” to cut in.'}
        </p>

        {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" data-testid="live-error">{error}</p>}

        <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground" data-testid="live-usage">
            {usageLoading ? 'Checking today’s practice time…'
              : usage ? (outOfTime ? 'You have used today’s live practice time. It resets at midnight.' : `${Math.floor(usage.remainingSeconds / 60)} of ${Math.round(usage.limitSeconds / 60)} minutes left today.`)
                : null}
          </p>
          <Button type="submit" size="lg" disabled={!ready || outOfTime || starting} className="min-h-12 rounded-full px-6" data-testid="button-live-start">
            {starting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Connecting…</> : <><Mic className="mr-2 h-4 w-4" />{setup.mode === 'interview' ? 'Start the interview' : 'Start the conversation'}</>}
          </Button>
        </div>
      </form>

      <aside className="ink-card h-fit space-y-4 p-5 text-sm leading-relaxed text-muted-foreground">
        <h2 className="font-display text-lg font-semibold text-primary">How it works</h2>
        <ol className="space-y-3">
          {[
            'Allow the microphone when the browser asks.',
            setup.mode === 'interview' ? 'Adhya greets you and asks the first question. Answer out loud, as in a real interview.' : 'Adhya greets you and starts chatting about your topic. Just talk.',
            setup.earphones ? 'You can interrupt at any time. Adhya stops and listens.' : 'Wait for Adhya to finish, or tap Interrupt. Then answer.',
            'When time is up, or when you end it, you get a feedback report.',
          ].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary font-mono text-xs font-semibold text-primary">{i + 1}</span><span>{t}</span></li>
          ))}
        </ol>
        <p className="flex gap-2 rounded-xl bg-secondary/60 p-3"><Headphones className="mt-0.5 h-4 w-4 shrink-0 text-primary" />Use earphones in a quiet place. Then Adhya does not hear its own voice.</p>
        <p className="text-xs">Your voice goes to our AI voice service only during the call. It is not recorded. A text transcript is used for your report.</p>
      </aside>
    </div>
  );
}

const STATUS: Record<LiveStatus, string> = {
  connecting: 'Connecting…',
  listening: 'Listening',
  you: 'You are speaking',
  thinking: 'Adhya is thinking',
  speaking: 'Adhya is speaking',
  closing: 'Wrapping up',
  ended: 'Session ended',
};

function LiveView({ call, setup }: { call: LiveCall | null; setup: Setup }) {
  const [captions, setCaptions] = useState(true);
  const ring1 = useRef<HTMLSpanElement>(null);
  const ring2 = useRef<HTMLSpanElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const captionBox = useRef<HTMLDivElement>(null);
  const status: LiveStatus = call?.status ?? 'connecting';
  const lines = call?.lines ?? [];
  // A learner turn that turned out to be only noise has no words: leave it out.
  const shown = lines.filter((l) => !l.aside && !(l.role === 'user' && l.final && !l.failed && !l.text.trim()));

  // Voice levels drive the rings and the mic meter without re-rendering React.
  useEffect(() => {
    if (!call) return;
    let raf = 0;
    let ai = 0;
    const frame = () => {
      const lv = call.levels();
      ai = ai * 0.75 + lv.ai * 0.25;
      if (!reduceMotion) {
        ring1.current?.style.setProperty('transform', `scale(${1 + ai * 0.22})`);
        ring2.current?.style.setProperty('transform', `scale(${1 + ai * 0.42})`);
      }
      meter.current?.style.setProperty('--lv', String(lv.you));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [call]);

  useEffect(() => {
    const box = captionBox.current;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [lines.length, lines[lines.length - 1]?.text]);

  const elapsed = call?.elapsed() ?? 0;
  const max = call?.maxSeconds ?? setup.minutes * 60;
  const left = Math.max(0, max - elapsed);
  const what = setup.mode === 'interview' ? `Mock interview · ${setup.role}` : `Spoken English · ${setup.topic}`;
  const aiSide = status === 'speaking' || status === 'thinking' || status === 'closing';

  return (
    <section className="ink-card min-w-0 overflow-hidden" aria-label="Live practice session" data-testid="live-view" data-status={status}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-secondary/40 px-4 py-3 sm:px-6">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{what}</p>
        <p className="font-mono text-sm tabular-nums text-muted-foreground" aria-label={`${Math.ceil(left / 60)} minutes left`} data-testid="live-timer">
          {clock(elapsed)} <span className="opacity-60">/ {clock(max)}</span>
        </p>
      </div>
      <div className="h-1 bg-secondary" aria-hidden><div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, (elapsed / max) * 100)}%` }} /></div>

      <div className="flex flex-col items-center px-4 pb-6 pt-10 sm:pt-12">
        <div className="relative grid h-44 w-44 place-items-center">
          <span ref={ring2} className={`absolute inset-3 rounded-full transition-colors duration-300 ${aiSide ? 'bg-accent/10' : 'bg-primary/5'}`} aria-hidden />
          <span ref={ring1} className={`absolute inset-6 rounded-full border-2 transition-colors duration-300 ${aiSide ? 'border-accent/40' : 'border-primary/15'}`} aria-hidden />
          {status === 'connecting' && <span className="absolute inset-6 animate-spin rounded-full border-2 border-transparent border-t-accent motion-reduce:animate-none" aria-hidden />}
          <img src={AVATAR} alt="Adhya" className="relative h-28 w-28 rounded-full border-4 border-card object-cover shadow-md" />
        </div>
        <p className="mt-4 font-display text-xl font-semibold text-primary" aria-live="polite" data-testid="live-status">{call?.muted && status === 'listening' ? 'You are muted' : status === 'listening' ? 'Your turn. Go ahead' : STATUS[status]}</p>
        {call?.hint && <p className="mt-2 rounded-full bg-[hsl(var(--turmeric))]/15 px-3 py-1 text-sm text-foreground" role="status" data-testid="live-hint">{call.hint}</p>}
        {call?.needsTap && <Button type="button" className="mt-3 min-h-11 rounded-full" onClick={() => call.playVoice()} data-testid="button-live-tap-sound"><Volume2 className="mr-2 h-4 w-4" />Tap to hear Adhya</Button>}
        <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          <span ref={meter} className="flex h-3 items-end gap-0.5" aria-hidden style={{ ['--lv' as string]: 0 }}>
            {[0.08, 0.2, 0.35, 0.5, 0.7].map((t, i) => (
              <span key={i} className="w-1 rounded-full bg-current transition-opacity" style={{ height: `${40 + i * 15}%`, opacity: `calc(0.2 + 0.8 * clamp(0, (var(--lv) - ${t}) * 20, 1))` }} />
            ))}
          </span>
          {call?.muted ? 'Microphone muted' : call && !call.earphones && (status === 'speaking' || status === 'thinking') ? 'Microphone waits while Adhya talks' : 'Your microphone'}
        </p>
        {status === 'connecting' && <p className="mt-3 max-w-xs text-center text-sm text-muted-foreground">Allow the microphone if the browser asks. Adhya will start speaking in a moment.</p>}
      </div>

      {captions && (
        <div ref={captionBox} className="mx-4 mb-4 max-h-56 min-h-24 space-y-2 overflow-y-auto rounded-2xl bg-secondary/40 p-4 sm:mx-6" aria-label="Live captions" data-testid="live-captions">
          {shown.length === 0 ? <p className="text-sm text-muted-foreground">Captions appear here as you talk.</p> : shown.slice(-30).map((l) => (
            <p key={l.id} className={`text-sm leading-relaxed ${l.role === 'user' ? 'text-foreground' : 'text-primary'}`}>
              <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{l.role === 'user' ? 'You' : 'Adhya'}</span>
              {l.failed ? <em className="text-muted-foreground">(not heard clearly)</em> : l.text || <span className="text-muted-foreground">…</span>}
              {l.cut && <span className="ml-1.5 text-xs text-muted-foreground">(you cut in)</span>}
            </p>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 border-t px-3 py-4 sm:gap-3 sm:px-4">
        <Button type="button" variant="outline" size="lg" className="min-h-12 rounded-full" onClick={() => setCaptions((c) => !c)} aria-pressed={captions} data-testid="button-live-captions">
          {captions ? <CaptionsOff className="h-4 w-4 sm:mr-2" /> : <Captions className="h-4 w-4 sm:mr-2" />}<span className="sr-only sm:not-sr-only">{captions ? 'Hide captions' : 'Show captions'}</span>
        </Button>
        {call && !call.earphones && <Button type="button" variant="outline" size="lg" className="min-h-12 rounded-full" disabled={!call.canInterrupt || status === 'closing'}
          onClick={() => call.interrupt()} data-testid="button-live-interrupt">
          <Hand className="h-4 w-4 sm:mr-2" /><span className="sr-only sm:not-sr-only">Interrupt</span>
        </Button>}
        <Button type="button" variant={call?.muted ? 'default' : 'outline'} size="lg" className="min-h-12 rounded-full" disabled={!call || status === 'closing'}
          onClick={() => call?.setMuted(!call.muted)} aria-pressed={!!call?.muted} data-testid="button-live-mute">
          {call?.muted ? <MicOff className="h-4 w-4 sm:mr-2" /> : <Mic className="h-4 w-4 sm:mr-2" />}<span className="sr-only sm:not-sr-only">{call?.muted ? 'Unmute' : 'Mute'}</span>
        </Button>
        <Button type="button" size="lg" className="min-h-12 rounded-full bg-destructive px-6 text-destructive-foreground hover:bg-destructive/90" disabled={!call}
          onClick={() => call?.end('user')} data-testid="button-live-end">
          <PhoneOff className="mr-2 h-4 w-4" /><span className="sm:hidden">End</span><span className="hidden sm:inline">End and get feedback</span>
        </Button>
      </div>
    </section>
  );
}

function ScoreMeter({ score }: { score: number }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-2 w-5 rounded-full ${i <= score ? 'bg-primary' : 'bg-secondary'}`} />)}
    </span>
  );
}

function ReportView({ report, transcript, setup, onAgain, onSetup }: { report: LiveReport; transcript: LiveTurn[]; setup: Setup; onAgain: () => void; onSetup: () => void }) {
  const list = (title: string, items: string[], testid: string) => items.length > 0 && (
    <div className="min-w-0" data-testid={testid}>
      <h3 className="mb-2 font-semibold text-foreground">{title}</h3>
      <ul className="space-y-2 text-sm leading-relaxed text-muted-foreground">
        {items.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />{x}</li>)}
      </ul>
    </div>
  );
  return (
    <article className="rise space-y-5" data-testid="live-report">
      <div className="ink-card p-5 sm:p-7">
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Feedback report</p>
        <h2 className="font-display text-2xl font-semibold leading-tight text-primary sm:text-3xl">{report.headline}</h2>
        <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">{report.overall}</p>
        <div className="mt-4"><ReadAloudButton text={`${report.headline}\n${report.overall}`} lang={setup.language} testid="button-live-report-listen" /></div>
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <section className="ink-card min-w-0 p-5 sm:p-6" aria-labelledby="live-scores">
          <h3 id="live-scores" className="mb-4 font-semibold text-foreground">Scores <span className="font-normal text-muted-foreground">(out of 5)</span></h3>
          <ul className="space-y-4">
            {report.scores.map((s) => (
              <li key={s.label} className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{s.label}</span>
                  <span className="flex items-center gap-2"><ScoreMeter score={s.score} /><span className="w-8 text-right font-mono text-sm tabular-nums text-foreground">{s.score}/5</span></span>
                </div>
                <p className="mt-1 text-sm leading-snug text-muted-foreground">{s.note}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="ink-card min-w-0 space-y-5 p-5 sm:p-6">
          {list('What went well', report.strengths, 'live-strengths')}
          {list('Work on', report.improvements, 'live-improvements')}
        </section>
      </div>

      {report.rephrasings.length > 0 && (
        <section className="ink-card min-w-0 p-5 sm:p-6" aria-labelledby="live-better">
          <h3 id="live-better" className="mb-3 font-semibold text-foreground">Say it better</h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {report.rephrasings.map((r, i) => (
              <li key={i} className="min-w-0 rounded-2xl border bg-card p-4 text-sm">
                <p className="text-muted-foreground"><span className="mr-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em]">You said</span>“{r.said}”</p>
                <p className="mt-2 font-semibold text-primary"><span className="mr-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-accent">Try</span>“{r.better}”</p>
                <p className="mt-2 text-xs leading-snug text-muted-foreground">{r.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="ink-card min-w-0 space-y-4 p-5 sm:p-6">
        {list('Practise before next time', report.nextSteps, 'live-next')}
        <details className="rounded-xl bg-secondary/40 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-foreground">Read the transcript</summary>
          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
            {transcript.map((t, i) => (
              <p key={i} className={t.role === 'user' ? 'text-foreground' : 'text-primary'}>
                <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t.role === 'user' ? 'You' : 'Adhya'}</span>{t.text}
              </p>
            ))}
          </div>
        </details>
        <p className="text-xs text-muted-foreground">This report is saved in your AI studio history. It is based on a text transcript, so it does not judge your accent or pronunciation.</p>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button onClick={onAgain} className="min-h-11 rounded-full" data-testid="button-live-again"><RotateCcw className="mr-1.5 h-4 w-4" />Practise again</Button>
          <Button variant="outline" onClick={onSetup} className="min-h-11 rounded-full" data-testid="button-live-change"><Settings2 className="mr-1.5 h-4 w-4" />Change settings</Button>
          <Button asChild variant="ghost" className="min-h-11 rounded-full"><Link href="/ai">Back to AI studio</Link></Button>
        </div>
      </section>
    </article>
  );
}
