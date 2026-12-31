import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Settings2, Square, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  adapt, channelsOf, difficultyOf, generateSequence, LEVELS, loadPrefs, outcome, savePrefs, sessionReport, SPEEDS, STIMULUS_MS,
  type Channel, type ChannelScore, type Prefs, type Response, type Sequence, type SessionReport, type Verdict,
} from '@/lib/nback/engine';
import { prepareVoice, sayLetter, stopVoice, unlockAudio, type VoiceSource } from '@/lib/nback/voice';
import { CoachTip, GameTutorial, LearnBar, type TutorialStep } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import { DIFFICULTIES, type Difficulty } from '@/lib/games/difficulty';
import { nbackResult } from '@/lib/games/results';
import { useSaveResult } from '@/lib/games/use-save-result';
import { MatchControls, type ButtonState } from './MatchControls';
import { PerformanceReportModal } from './PerformanceReportModal';
import { Segmented, SessionSettingsBar } from './SessionSettingsBar';
import { StimulusGrid } from './StimulusGrid';

type Phase = 'idle' | 'ready' | 'running' | 'paused';
const READY_MS = 1500;
const MISS_FLASH_MS = 450;
const IDLE: Record<Channel, ButtonState> = { position: 'idle', audio: 'idle' };
const STEPS: TutorialStep[] = [
  { title: 'Remember where the square lit up', body: <p>At <strong>1-back</strong>, compare the current square with the one immediately before it. If the top-left square lights up twice in a row, press <strong>Position match</strong> on the second flash. If it changes, wait.</p> },
  { title: 'Listen for matching letters', body: <p>Letters work the same way. If you hear <strong>K, K</strong> at 1-back, press <strong>Audio match</strong> on the second K. In Dual mode, position and audio are independent. Press both if both match.</p> },
  { title: 'Work up to 2-back', body: <p>At 2-back, compare with two trials earlier. In <strong>K, L, K</strong>, the third letter matches the first. Start with the guided settings for slow, position-only 1-back, then try Audio or Dual when you’re ready.</p> },
];

export function DualNBackContainer() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('nback');
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  useEffect(() => { savePrefs(prefs); }, [prefs]);
  const [voice, setVoice] = useState<VoiceSource | null>(null);
  useEffect(() => {
    let active = true;
    void prepareVoice().then((source) => { if (active) setVoice(source); }, () => { if (active) setVoice('none'); });
    return () => { active = false; };
  }, []);
  const speechOk = voice === 'natural' || voice === 'device';
  const voiceLoading = voice === null && prefs.mode !== 'position';
  // Without speech, only position-only play is possible.
  const mode = speechOk ? prefs.mode : 'position';
  const channels = channelsOf(mode);

  const [phase, setPhase] = useState<Phase>('idle');
  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [buttons, setButtons] = useState(IDLE);
  const [result, setResult] = useState<{ report: SessionReport; position: ChannelScore | null; audio: ChannelScore | null; verdict: Verdict } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const session = useRef<{ seq: Sequence; responses: Response[]; intervalMs: number; activeMs: number; resumedAt: number | null } | null>(null);
  const timers = useRef<number[]>([]);
  const clearTimers = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  useEffect(() => () => { clearTimers(); stopVoice(); }, []);

  /* ---------------- The trial loop ---------------- */
  const finish = useCallback(() => {
    const s = session.current;
    if (!s) return;
    clearTimers();
    stopVoice();
    setPhase('idle');
    setLit(null);
    setButtons(IDLE);
    const p = prefsRef.current;
    const m = speechOk ? p.mode : 'position';
    const r = sessionReport(s.seq, s.responses, m, s.activeMs + (s.resumedAt === null ? 0 : Date.now() - s.resumedAt));
    const accs = [r.position?.accuracy, r.audio?.accuracy].filter((a): a is number => a !== undefined);
    const verdict = adapt(s.seq.n, accs);
    if (p.adaptive) setPrefs((old) => ({ ...old, n: verdict.next }));
    setResult({ ...r, verdict });
    setReportOpen(true);
    session.current = null;
    saveResult(nbackResult(r.report, m));
  }, [saveResult, speechOk]);

  const runTrial = useCallback((i: number) => {
    const s = session.current;
    if (!s) return;
    if (i >= s.seq.positions.length) { finish(); return; }
    const p = prefsRef.current;
    const m = speechOk ? p.mode : 'position';
    s.responses[i] = { position: false, audio: false };
    setIndex(i);
    setButtons(IDLE);
    if (m !== 'audio') setLit(s.seq.positions[i]!);
    if (m !== 'position' && !p.muted) sayLetter(s.seq.letters[i]!, p.volume);
    later(() => setLit(null), STIMULUS_MS);
    later(() => {
      // End of the trial window: show missed matches in training mode, then move on.
      const r = s.responses[i]!;
      const missed = channelsOf(m).filter((c) => i >= s.seq.n && outcome(c === 'position' ? s.seq.positionMatch[i]! : s.seq.audioMatch[i]!, r[c]) === 'miss');
      runTrial(i + 1); // resets the buttons for the new trial, so the miss flash goes on top
      if (p.feedback === 'training' && missed.length && session.current) {
        setButtons((b) => { const n = { ...b }; for (const c of missed) n[c] = 'miss'; return n; });
        later(() => setButtons((b) => { const n = { ...b }; for (const c of missed) if (n[c] === 'miss') n[c] = 'idle'; return n; }), MISS_FLASH_MS);
      }
    }, s.intervalMs);
  }, [finish, speechOk]);

  const begin = (fromIndex: number) => {
    setPhase('ready');
    setLit(null);
    setButtons(IDLE);
    later(() => {
      if (session.current) session.current.resumedAt = Date.now();
      setPhase('running');
      runTrial(fromIndex);
    }, READY_MS);
  };

  const start = () => {
    if (tutorial.open || voiceLoading) return;
    clearTimers();
    stopVoice();
    if (mode !== 'position') unlockAudio();
    setReportOpen(false);
    const seq = generateSequence(prefs.n);
    const intervalMs = SPEEDS.find((s) => s.id === prefs.speed)!.ms;
    session.current = { seq, responses: [], intervalMs, activeMs: 0, resumedAt: null };
    setIndex(0);
    begin(0);
  };
  const pause = useCallback(() => {
    const s = session.current;
    if (!s) return;
    clearTimers();
    stopVoice();
    if (s.resumedAt !== null) s.activeMs += Date.now() - s.resumedAt;
    s.resumedAt = null;
    setLit(null);
    setButtons(IDLE);
    setPhase('paused');
  }, []);
  const resume = () => {
    if (!session.current || tutorial.open) return;
    if (mode !== 'position') unlockAudio();
    begin(index);
  };
  const stop = () => { clearTimers(); stopVoice(); session.current = null; setPhase('idle'); setLit(null); setButtons(IDLE); setIndex(0); };

  // Leaving the tab pauses, so the timing stays fair.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden' && session.current) pause(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [pause]);

  /* ---------------- Answers ---------------- */
  const press = (c: Channel) => {
    const s = session.current;
    if (phase !== 'running' || !s || index < s.seq.n || !channels.includes(c)) return;
    const r = s.responses[index];
    if (!r || r[c]) return; // one answer per channel per trial
    r[c] = true;
    const match = c === 'position' ? s.seq.positionMatch[index]! : s.seq.audioMatch[index]!;
    setButtons((b) => ({ ...b, [c]: prefs.feedback === 'exam' ? 'pressed' : match ? 'hit' : 'falseAlarm' }));
  };
  const pressRef = useRef(press);
  pressRef.current = press;
  const keyState = useRef({ phase, start, pause, resume, lessonOpen: tutorial.open });
  keyState.current = { phase, start, pause, resume, lessonOpen: tutorial.open };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (keyState.current.lessonOpen || e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [role="dialog"], [role="alertdialog"], [role="slider"]')) return;
      const k = e.key.toLowerCase();
      const { phase: ph } = keyState.current;
      if (k === 'a' || k === 'arrowleft') { e.preventDefault(); pressRef.current('position'); return; }
      if (k === 'l' || k === 'arrowright') { e.preventDefault(); pressRef.current('audio'); return; }
      if (k === 'escape' && (ph === 'running' || ph === 'ready')) { keyState.current.pause(); return; }
      if (k === ' ' && t?.tagName !== 'BUTTON') {
        if (ph === 'idle') { e.preventDefault(); keyState.current.start(); }
        else if (ph === 'paused') { e.preventDefault(); keyState.current.resume(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------------- View ---------------- */
  const s = session.current;
  const total = s?.seq.positions.length ?? 20 + prefs.n;
  const n = s?.seq.n ?? prefs.n;
  const active = phase === 'running' || phase === 'ready' || phase === 'paused';
  const warmup = phase === 'running' && index < n;
  const status = phase === 'ready' ? 'Get ready…'
    : phase === 'paused' ? 'Paused'
    : warmup ? `Remember these. Matches start at trial ${n + 1}.`
    : phase === 'running' ? (tutorial.bar.tips && channels.length > 1
      ? `Compare the square and letter separately, ${n} step${n === 1 ? '' : 's'} back.`
      : `Same as ${n} step${n === 1 ? '' : 's'} back? Press before the next one.`)
    : `${mode === 'dual' ? 'Watch the square and listen to the letter.' : mode === 'position' ? 'Watch the square.' : 'Listen to the letter.'} Press when it matches the one ${n} step${n === 1 ? '' : 's'} back.`;
  const testSound = () => { unlockAudio(); sayLetter('K', prefs.volume); };

  return (
    <>
    <LearnBar {...tutorial.bar} onLearn={() => {
      if (phase === 'running' || phase === 'ready') pause();
      tutorial.bar.onLearn();
    }} />
    <GameTutorial title="Learn Dual N-Back" steps={STEPS} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
    <div className={`nb-arena ${active ? 'nb-active' : 'nb-idle'}`}>
      <header className="nb-head">
        <div className="min-w-0">
          <p className="nb-n" data-testid="nback-n">N = {n}{prefs.adaptive && !active ? ' · adaptive' : ''}</p>
          <p className="text-xs text-muted-foreground" data-testid="nback-progress">{active ? `Trial ${Math.min(index + 1, total)} / ${total}` : `${total} trials · ${SPEEDS.find((x) => x.id === prefs.speed)!.ms / 1000}s each`}</p>
        </div>
        <div className="nb-tools flex gap-2">
        {!active && <Button variant="outline" size="icon" className="h-11 w-11 rounded-full" onClick={() => setSettingsOpen(true)} aria-label="Session settings" aria-haspopup="dialog"><Settings2 /></Button>}
        {speechOk && mode !== 'position' && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" className="h-11 w-11 rounded-full" aria-label={prefs.muted ? 'Sound off: open sound settings' : 'Sound settings'} data-testid="button-nback-sound">
                {prefs.muted ? <VolumeX /> : <Volume2 />}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 space-y-3">
              <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
                Sound<Switch checked={!prefs.muted} onCheckedChange={(on) => { if (!on) stopVoice(); setPrefs((p) => ({ ...p, muted: !on })); }} data-testid="switch-nback-sound" />
              </label>
              <div>
                <p className="mb-2 text-xs text-muted-foreground">Volume {Math.round(prefs.volume * 100)}%</p>
                <Slider value={[Math.round(prefs.volume * 100)]} min={0} max={100} step={5} aria-label="Volume" onValueChange={([v]) => setPrefs((p) => ({ ...p, volume: (v ?? 90) / 100 }))} />
              </div>
              <Button variant="outline" className="min-h-11 w-full" onClick={testSound} disabled={active || prefs.muted || prefs.volume === 0} data-testid="button-nback-test-sound"><Volume2 />Test sound</Button>
            </PopoverContent>
          </Popover>
        )}
        </div>
      </header>
      <div className="nb-progress" aria-hidden="true"><span style={{ width: `${active ? (Math.min(index + (phase === 'running' ? 1 : 0), total) / total) * 100 : 0}%` }} /></div>

      {voiceLoading && <p role="status" className="text-sm text-muted-foreground">Preparing the spoken letters…</p>}
      {voice === 'none' && <p className="rounded-xl bg-secondary p-3 text-sm text-muted-foreground">Audio is unavailable in this browser. Position-only practice is available.</p>}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>Session settings</DialogTitle><DialogDescription>Set the difficulty, channels, pace, and feedback.</DialogDescription></DialogHeader>
          <SessionSettingsBar prefs={{ ...prefs, mode }} speechOk={speechOk} onChange={(patch) => setPrefs((p) => ({ ...p, ...patch }))} />
        </DialogContent>
      </Dialog>

      <p className="nb-status" aria-live="polite" data-testid="nback-status">{status}</p>
      {tutorial.bar.tips && !active && <div className="nb-tip"><CoachTip>Start with one channel and a slow pace. Press a match button only when you spot a repeat at the right distance.</CoachTip></div>}
      <div className="nb-stage">
        <StimulusGrid lit={lit} dimmed={!active || phase === 'paused'} label={phase === 'running' ? `Trial ${index + 1} of ${total}` : 'Three by three grid'} />
        {phase === 'paused' && (
          <div className="nb-cover">
            <Button className="min-h-11 rounded-full px-6" onClick={resume} data-testid="button-nback-resume"><Play />Resume</Button>
          </div>
        )}
      </div>

      {active && (
        <>
          <MatchControls channels={channels} state={buttons} enabled={phase === 'running' && !warmup} onPress={press} />
          <div className="nb-round-actions flex justify-center gap-2">
            {phase !== 'paused' && <Button variant="ghost" className="min-h-11" onClick={pause} data-testid="button-nback-pause"><Pause />Pause</Button>}
            <Button variant="ghost" className="min-h-11 text-muted-foreground" onClick={stop} data-testid="button-nback-stop"><Square />End session</Button>
          </div>
        </>
      )}
      {!active && <Segmented label="Difficulty" name="difficulty" value={difficultyOf(prefs.n)} options={DIFFICULTIES}
        onChange={(d: Difficulty) => setPrefs((p) => ({ ...p, ...LEVELS[d], adaptive: false }))} />}
      {!active && <div className="nb-round-actions flex flex-wrap justify-center gap-2">
        {tutorial.bar.tips && <Button variant="outline" className="min-h-11" onClick={() => setPrefs((p) => ({ ...p, n: 1, speed: 'slow', mode: 'position', adaptive: false, feedback: 'training' }))}>Guided 1-back</Button>}
        <Button className="min-h-11" onClick={start} disabled={voiceLoading} data-testid="button-nback-start"><Play />Start {n}-back</Button>
      </div>}

      <PerformanceReportModal open={reportOpen} onOpenChange={setReportOpen} report={result?.report ?? null} position={result?.position ?? null} audio={result?.audio ?? null}
        verdict={result?.verdict ?? null} adaptive={prefs.adaptive} onAgain={start} />
    </div>
    </>
  );
}
