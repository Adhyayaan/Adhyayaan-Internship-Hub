import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, View } from 'react-native';
import { ArrowDown, ArrowRight, ArrowUp, Ear, Grid3x3, Pause, Play, Settings2, Square, Volume2, VolumeX } from 'lucide-react-native';
import { DIFFICULTIES, nback as N, results } from '../../src/components/games/engines';
import { CoachTip, GameScreen, GameTutorial, LearnBar, Segmented, Sheet, type TutorialStep } from '../../src/components/games/Kit';
import { gameStore, useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { prepareVoice, releaseVoice, sayLetter, stopVoice } from '../../src/components/games/voice';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { T } from '../../src/ui/Text';

type Phase = 'idle' | 'ready' | 'running' | 'paused';
type ButtonState = 'idle' | 'pressed' | 'hit' | 'falseAlarm' | 'miss';
type Channel = N.Channel;
const READY_MS = 1500;
const MISS_FLASH_MS = 450;
const IDLE: Record<Channel, ButtonState> = { position: 'idle', audio: 'idle' };
const NOTE: Record<ButtonState, string> = { idle: '', pressed: 'Answer locked in', hit: 'Correct', falseAlarm: 'Not a match', miss: 'Missed match' };
const LOOK: Record<ButtonState, { border: string; bg: string; fg: string }> = {
  idle: { border: colors.border, bg: colors.card, fg: colors.primary },
  pressed: { border: colors.primary, bg: colors.primary + '14', fg: colors.primary },
  hit: { border: '#2a8a4d', bg: '#2e9e5724', fg: '#1b6b3a' },
  falseAlarm: { border: colors.destructive, bg: colors.destructive + '1a', fg: colors.destructive },
  miss: { border: colors.turmeric, bg: colors.turmeric + '38', fg: '#8a5410' },
};
const VOLUMES = [0.3, 0.6, 0.9, 1];
const B = ({ children }: { children: string }) => <T style={{ fontFamily: fonts.bold }}>{children}</T>;
const STEPS: TutorialStep[] = [
  { title: 'Remember where the square lit up', body: <T>At <B>1-back</B>, compare the current square with the one immediately before it. If the top-left square lights up twice in a row, press <B>Position match</B> on the second flash. If it changes, wait.</T> },
  { title: 'Listen for matching letters', body: <T>Letters work the same way. If you hear <B>K, K</B> at 1-back, press <B>Audio match</B> on the second K. In Dual mode, position and audio are independent. Press both if both match.</T> },
  { title: 'Work up to 2-back', body: <T>At 2-back, compare with two trials earlier. In <B>K, L, K</B>, the third letter matches the first. Start with the guided settings for slow, position-only 1-back, then try Audio or Dual when you’re ready.</T> },
];

export default function NBackScreen() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('nback');
  const [prefs, setPrefs] = useState<N.Prefs>(() => N.loadPrefs(gameStore));
  useEffect(() => { N.savePrefs(prefs, gameStore); }, [prefs]);
  useEffect(() => { prepareVoice(); return releaseVoice; }, []);
  const mode = prefs.mode;
  const channels = N.channelsOf(mode);

  const [phase, setPhase] = useState<Phase>('idle');
  const [index, setIndex] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [buttons, setButtons] = useState(IDLE);
  const [result, setResult] = useState<{ report: N.SessionReport; position: N.ChannelScore | null; audio: N.ChannelScore | null; verdict: N.Verdict } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);

  const session = useRef<{ seq: N.Sequence; responses: N.Response[]; intervalMs: number; activeMs: number; resumedAt: number | null } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  useEffect(() => () => { clearTimers(); stopVoice(); }, []);

  /* The trial loop */
  const finish = useCallback(() => {
    const s = session.current;
    if (!s) return;
    clearTimers(); stopVoice();
    setPhase('idle'); setLit(null); setButtons(IDLE);
    const p = prefsRef.current;
    const r = N.sessionReport(s.seq, s.responses, p.mode, s.activeMs + (s.resumedAt === null ? 0 : Date.now() - s.resumedAt));
    const accs = [r.position?.accuracy, r.audio?.accuracy].filter((a): a is number => a !== undefined);
    const verdict = N.adapt(s.seq.n, accs);
    if (p.adaptive) setPrefs((old) => ({ ...old, n: verdict.next }));
    setResult({ ...r, verdict });
    setReportOpen(true);
    session.current = null;
    saveResult(results.nbackResult(r.report, p.mode));
  }, [saveResult]);

  const runTrial = useCallback((i: number) => {
    const s = session.current;
    if (!s) return;
    if (i >= s.seq.positions.length) { finish(); return; }
    const p = prefsRef.current;
    s.responses[i] = { position: false, audio: false };
    setIndex(i);
    setButtons(IDLE);
    if (p.mode !== 'audio') setLit(s.seq.positions[i]!);
    if (p.mode !== 'position' && !p.muted) sayLetter(s.seq.letters[i]!, p.volume);
    later(() => setLit(null), N.STIMULUS_MS);
    later(() => {
      const r = s.responses[i]!;
      const missed = N.channelsOf(p.mode).filter((c) => i >= s.seq.n && N.outcome(c === 'position' ? s.seq.positionMatch[i]! : s.seq.audioMatch[i]!, r[c]) === 'miss');
      runTrial(i + 1);
      if (p.feedback === 'training' && missed.length && session.current) {
        setButtons((b) => { const n = { ...b }; for (const c of missed) n[c] = 'miss'; return n; });
        later(() => setButtons((b) => { const n = { ...b }; for (const c of missed) if (n[c] === 'miss') n[c] = 'idle'; return n; }), MISS_FLASH_MS);
      }
    }, s.intervalMs);
  }, [finish]);

  const begin = (fromIndex: number) => {
    setPhase('ready'); setLit(null); setButtons(IDLE);
    later(() => {
      if (session.current) session.current.resumedAt = Date.now();
      setPhase('running');
      runTrial(fromIndex);
    }, READY_MS);
  };
  const start = () => {
    if (tutorial.open) return;
    clearTimers(); stopVoice();
    setReportOpen(false);
    const seq = N.generateSequence(prefs.n);
    const intervalMs = N.SPEEDS.find((x) => x.id === prefs.speed)!.ms;
    session.current = { seq, responses: [], intervalMs, activeMs: 0, resumedAt: null };
    setIndex(0);
    begin(0);
  };
  const pause = useCallback(() => {
    const s = session.current;
    if (!s) return;
    clearTimers(); stopVoice();
    if (s.resumedAt !== null) s.activeMs += Date.now() - s.resumedAt;
    s.resumedAt = null;
    setLit(null); setButtons(IDLE); setPhase('paused');
  }, []);
  const resume = () => { if (session.current && !tutorial.open) begin(index); };
  const stop = () => { clearTimers(); stopVoice(); session.current = null; setPhase('idle'); setLit(null); setButtons(IDLE); setIndex(0); };

  // Leaving the app pauses, so the timing stays fair.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active' && session.current) pause(); });
    return () => sub.remove();
  }, [pause]);

  const press = (c: Channel) => {
    const s = session.current;
    if (phase !== 'running' || !s || index < s.seq.n || !channels.includes(c)) return;
    const r = s.responses[index];
    if (!r || r[c]) return; // one answer per channel per trial
    r[c] = true;
    const match = c === 'position' ? s.seq.positionMatch[index]! : s.seq.audioMatch[index]!;
    setButtons((b) => ({ ...b, [c]: prefs.feedback === 'exam' ? 'pressed' : match ? 'hit' : 'falseAlarm' }));
  };

  const s = session.current;
  const total = s?.seq.positions.length ?? 20 + prefs.n;
  const n = s?.seq.n ?? prefs.n;
  const active = phase === 'running' || phase === 'ready' || phase === 'paused';
  const warmup = phase === 'running' && index < n;
  const steps = `${n} step${n === 1 ? '' : 's'} back`;
  const status = phase === 'ready' ? 'Get ready…'
    : phase === 'paused' ? 'Paused'
      : warmup ? `Remember these. Matches start at trial ${n + 1}.`
        : phase === 'running' ? (tutorial.bar.tips && channels.length > 1 ? `Compare the square and letter separately, ${steps}.` : `Same as ${steps}? Press before the next one.`)
          : `${mode === 'dual' ? 'Watch the square and listen to the letter.' : mode === 'position' ? 'Watch the square.' : 'Listen to the letter.'} Press when it matches the one ${steps}.`;
  const levels = Array.from({ length: N.MAX_MANUAL_N }, (_, i) => ({ id: i + 1, label: String(i + 1) }));
  const progress = active ? (Math.min(index + (phase === 'running' ? 1 : 0), total) / total) * 100 : 0;
  const Arrow = result?.verdict.change === 'up' ? ArrowUp : result?.verdict.change === 'down' ? ArrowDown : ArrowRight;

  return (
    <GameScreen title="Dual N-Back">
      <LearnBar {...tutorial.bar} onLearn={() => { if (phase === 'running' || phase === 'ready') pause(); tutorial.bar.onLearn(); }} />
      <GameTutorial title="Learn Dual N-Back" steps={STEPS} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <T style={styles.n}>N = {n}{prefs.adaptive && !active ? ' · adaptive' : ''}</T>
          <T variant="small">{active ? `Trial ${Math.min(index + 1, total)} / ${total}` : `${total} trials · ${N.SPEEDS.find((x) => x.id === prefs.speed)!.ms / 1000}s each`}</T>
        </View>
        {!active && <Button variant="outline" size="icon" icon={Settings2} label="Session settings" onPress={() => setSettingsOpen(true)} style={styles.round} />}
        {mode !== 'position' && <Button variant="outline" size="icon" icon={prefs.muted ? VolumeX : Volume2} label={prefs.muted ? 'Sound off: open sound settings' : 'Sound settings'} onPress={() => setSoundOpen(true)} style={styles.round} />}
      </View>
      <View style={styles.progress}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
      <T style={styles.status} accessibilityLiveRegion="polite">{status}</T>
      {tutorial.bar.tips && !active && <CoachTip>Start with one channel and a slow pace. Press a match button only when you spot a repeat at the right distance.</CoachTip>}

      <View>
        <View style={[styles.grid, (!active || phase === 'paused') && { opacity: 0.55 }]} accessibilityRole="image" accessibilityLabel={phase === 'running' ? `Trial ${index + 1} of ${total}` : 'Three by three grid'}>
          {[0, 1, 2].map((r) => (
            <View key={r} style={styles.gridRow}>
              {[0, 1, 2].map((c) => {
                const i = r * 3 + c;
                return <View key={i} style={[styles.tile, i === 4 && styles.centre, lit === i && styles.lit]} />;
              })}
            </View>
          ))}
        </View>
        {phase === 'paused' ? <View style={styles.cover}><Button icon={Play} onPress={resume} style={{ borderRadius: radius.full }}>Resume</Button></View> : null}
      </View>

      {active ? (
        <>
          <View style={styles.controls}>
            {([['position', 'Position', Grid3x3], ['audio', 'Audio', Ear]] as const).filter(([c]) => channels.includes(c)).map(([c, label, Icon]) => {
              const st = buttons[c];
              const look = LOOK[st];
              const enabled = phase === 'running' && !warmup;
              return (
                <Pressable key={c} disabled={!enabled} onPress={() => press(c)} accessibilityRole="button" accessibilityState={{ disabled: !enabled }}
                  accessibilityLabel={`${label} match${st !== 'idle' ? `. ${NOTE[st]}` : ''}`}
                  style={[styles.match, { borderColor: look.border, backgroundColor: look.bg }, !enabled && { opacity: 0.5 }]}>
                  <Icon size={26} color={look.fg} />
                  <T variant="label" style={{ color: look.fg }}>{label} match</T>
                  <T variant="small" style={{ color: look.fg, minHeight: 19 }}>{NOTE[st]}</T>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.actions}>
            {phase !== 'paused' && <Button variant="ghost" icon={Pause} onPress={pause}>Pause</Button>}
            <Button variant="ghost" icon={Square} onPress={stop}>End session</Button>
          </View>
        </>
      ) : (
        <>
        <Segmented label="Difficulty" value={N.difficultyOf(prefs.n)} options={DIFFICULTIES} onChange={(d) => setPrefs((p) => ({ ...p, ...N.LEVELS[d], adaptive: false }))} />
        <View style={styles.actions}>
          {tutorial.bar.tips && <Button variant="outline" onPress={() => setPrefs((p) => ({ ...p, n: 1, speed: 'slow', mode: 'position', adaptive: false, feedback: 'training' }))}>Guided 1-back</Button>}
          <Button icon={Play} onPress={start}>{`Start ${n}-back`}</Button>
        </View>
        </>
      )}

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <T variant="h2">Session settings</T>
        <T variant="small">Set the difficulty, channels, pace, and feedback.</T>
        <Segmented label="Channels" value={prefs.mode} onChange={(m) => setPrefs((p) => ({ ...p, mode: m }))}
          options={[{ id: 'dual', label: 'Dual' }, { id: 'position', label: 'Position only' }, { id: 'audio', label: 'Audio only' }]} />
        <Segmented label={prefs.adaptive ? 'Starting N (adaptive)' : 'N level'} value={prefs.n} onChange={(v) => setPrefs((p) => ({ ...p, n: v }))}
          options={prefs.n > N.MAX_MANUAL_N ? [...levels, { id: prefs.n, label: String(prefs.n) }] : levels} />
        <Segmented label="Level" value={prefs.adaptive ? 'adaptive' : 'fixed'} onChange={(v) => setPrefs((p) => ({ ...p, adaptive: v === 'adaptive' }))}
          options={[{ id: 'adaptive', label: 'Adaptive' }, { id: 'fixed', label: 'Fixed' }]} />
        <Segmented label="Speed" value={prefs.speed} onChange={(v) => setPrefs((p) => ({ ...p, speed: v }))}
          options={N.SPEEDS.map((x) => ({ id: x.id, label: `${x.label} ${x.ms / 1000}s` }))} />
        <Segmented label="Feedback" value={prefs.feedback} onChange={(v) => setPrefs((p) => ({ ...p, feedback: v }))}
          options={[{ id: 'training', label: 'Training' }, { id: 'exam', label: 'Exam' }]} />
        <Button onPress={() => setSettingsOpen(false)}>Done</Button>
      </Sheet>

      {/* shortcut: four volume steps instead of the web's slider, add a slider package if people ask for finer control */}
      <Sheet open={soundOpen} onClose={() => setSoundOpen(false)}>
        <T variant="h2">Sound</T>
        <View style={styles.between}>
          <T variant="label">Sound</T>
          <Switch value={!prefs.muted} onValueChange={(on) => { if (!on) stopVoice(); setPrefs((p) => ({ ...p, muted: !on })); }}
            accessibilityLabel="Sound" trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white} />
        </View>
        <Segmented label={`Volume ${Math.round(prefs.volume * 100)}%`} value={prefs.volume} onChange={(v) => setPrefs((p) => ({ ...p, volume: v }))}
          options={VOLUMES.map((v) => ({ id: v, label: `${Math.round(v * 100)}%` }))} />
        <Button variant="outline" icon={Volume2} disabled={active || prefs.muted || prefs.volume === 0} onPress={() => sayLetter('K', prefs.volume)}>Test sound</Button>
        <Button onPress={() => setSoundOpen(false)}>Done</Button>
      </Sheet>

      <Sheet open={reportOpen && !!result} onClose={() => setReportOpen(false)}>
        {result ? <>
          <T variant="kicker" style={{ textAlign: 'center' }}>{result.report.nLevel}-back · {Math.floor(result.report.duration / 60)}:{String(result.report.duration % 60).padStart(2, '0')}</T>
          <T variant="title" style={{ textAlign: 'center', fontSize: 28 }}>Score {result.report.overallScore}%</T>
          <T variant="small" style={{ textAlign: 'center' }}>Accuracy is hits divided by hits, misses and false alarms, so guessing does not help.</T>
          {([['Visual working memory', Grid3x3, result.position], ['Auditory working memory', Ear, result.audio]] as const).map(([title, Icon, sc]) => sc ? (
            <View key={title} style={styles.channel}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon size={14} color={colors.mutedForeground} /><T variant="small" style={{ fontSize: 12 }}>{title}</T></View>
              <T style={styles.acc}>{sc.accuracy}%</T>
              <View style={{ flexDirection: 'row' }}>
                {[['Hits', `${sc.hits}/${sc.matches}`], ['False alarm', String(sc.falseAlarms)], ['Missed', String(sc.misses)]].map(([k, v]) => (
                  <View key={k} style={{ flex: 1, alignItems: 'center' }}><T variant="small" style={{ fontSize: 12 }}>{k}</T><T variant="label">{v}</T></View>
                ))}
              </View>
            </View>
          ) : null)}
          <View style={[styles.verdict, result.verdict.change === 'up' ? { backgroundColor: colors.ledger + '1a' } : result.verdict.change === 'down' ? { backgroundColor: colors.accent + '1a' } : { backgroundColor: colors.secondary }]}>
            <Arrow size={16} color={result.verdict.change === 'up' ? colors.ledger : result.verdict.change === 'down' ? colors.accent : colors.foreground} style={{ marginTop: 3 }} />
            <T variant="small" style={{ flex: 1, color: result.verdict.change === 'up' ? colors.ledger : result.verdict.change === 'down' ? colors.accent : colors.foreground }}>
              {result.verdict.message}{!prefs.adaptive && result.verdict.change !== 'stay' ? ' Adaptive mode is off, so change N yourself if you agree.' : ''}
            </T>
          </View>
          <Button icon={Play} onPress={start}>{`Next session at ${prefs.adaptive ? result.verdict.next : result.report.nLevel}-back`}</Button>
          <Button variant="ghost" onPress={() => setReportOpen(false)}>Close</Button>
        </> : null}
      </Sheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  n: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, color: colors.primary },
  round: { borderRadius: radius.full },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.secondary, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.ledger },
  status: { textAlign: 'center', color: colors.foreground, minHeight: 48 },
  grid: { width: '86%', alignSelf: 'center', aspectRatio: 1, gap: 8 },
  gridRow: { flex: 1, flexDirection: 'row', gap: 8 },
  tile: { flex: 1, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  centre: { borderStyle: 'dashed' },
  lit: { backgroundColor: colors.ledger, borderColor: colors.ledger + '40', borderWidth: 3 },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', gap: space.sm },
  match: { flex: 1, minHeight: 112, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 2, borderRadius: radius.card, padding: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  channel: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md, gap: 4 },
  acc: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, color: colors.primary },
  verdict: { flexDirection: 'row', gap: 8, borderRadius: radius.lg, padding: space.md },
});
