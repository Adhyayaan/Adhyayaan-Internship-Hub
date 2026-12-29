import '../../src/lib/webrtc';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Image, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Briefcase, Captions, CaptionsOff, Hand, Headphones, MessagesSquare, Mic, MicOff, PhoneOff, RotateCcw, Settings2 } from 'lucide-react-native';
import {
  getGetLiveUsageQueryKey, getListAiMessagesQueryKey, reportLiveSession, startLiveSession, useGetLiveUsage,
  type LiveReport, type LiveSessionInput, type LiveTurn,
} from '@workspace/api-client-react';
import { LiveCall, type EndReason, type LiveStatus } from '../../../adhyayaan/src/lib/live-call';
import { nativeVoice, openPhoneMic } from '../../src/lib/webrtc';
import { Segmented } from '../../src/components/dashboard/parts';
import { gameStore } from '../../src/components/games/store';
import { apiUrl, authHeaders } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { AI_LANGS, errMsg, type AiLang } from '../../src/shared';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { BackLink, PageHeader, Skeleton } from '../../src/ui/bits';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';

// Port of pages/ai-live.tsx. The call itself is the web's LiveCall engine, running on react-native-webrtc.
// shortcut: the screen can dim during a long call (expo-keep-awake is not in the APK yet); add it with the next native rebuild.
// shortcut: the report has no read-aloud button (the app has no read-aloud yet); add it with the coach's voice work.

type Mode = 'interview' | 'english';
type Setup = {
  mode: Mode; language: AiLang; minutes: 5 | 10 | 15; role: string; kind: 'hr' | 'technical' | 'mixed';
  level: 'beginner' | 'intermediate' | 'advanced'; topic: string; corrections: 'live' | 'end'; earphones: boolean;
};
type Phase =
  | { kind: 'setup' } | { kind: 'live' } | { kind: 'reporting' }
  | { kind: 'report'; report: LiveReport; transcript: LiveTurn[] }
  | { kind: 'short'; transcript: LiveTurn[] }
  | { kind: 'reportFailed'; message: string; id: string; seconds: number; transcript: LiveTurn[] };

const STORE = 'adhyayaan.live.setup';
const DEFAULTS: Setup = { mode: 'interview', language: 'en', minutes: 10, role: '', kind: 'mixed', level: 'intermediate', topic: 'Introducing yourself', corrections: 'end', earphones: false };
const ROLES = ['Software developer intern', 'Data analyst', 'Marketing executive', 'Customer support associate', 'Lab assistant', 'Teaching assistant'];
const TOPICS = ['Introducing yourself', 'My college and course', 'Hobbies and free time', 'Talking about a project', 'A phone call at work', 'Group discussion'];
const STATUS: Record<LiveStatus, string> = {
  connecting: 'Connecting…', listening: 'Listening', you: 'You are speaking', thinking: 'Adhya is thinking',
  speaking: 'Adhya is speaking', closing: 'Wrapping up', ended: 'Session ended',
};

function loadSetup(mode: unknown): Setup {
  let saved: Partial<Setup> = {};
  try { saved = JSON.parse(gameStore.getItem(STORE) ?? '{}') as Partial<Setup>; } catch { /* ignore */ }
  const s = { ...DEFAULTS, ...saved };
  if (mode === 'interview' || mode === 'english') s.mode = mode;
  return s;
}
const words = (t: LiveTurn[]) => t.filter((x) => x.role === 'user').reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export default function LivePractice() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { user, isLoading } = useAuth();
  const qc = useQueryClient();
  const usage = useGetLiveUsage({ query: { enabled: !!user, queryKey: getGetLiveUsageQueryKey() } });
  const [setup, setSetupState] = useState(() => loadSetup(mode));
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' });
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const call = useRef<LiveCall | null>(null);
  const startingRef = useRef(false);

  const setSetup = (patch: Partial<Setup>) => setSetupState((s) => {
    const next = { ...s, ...patch };
    try { gameStore.setItem(STORE, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  // Leaving the screen ends the call; the report is still prepared and saved to the studio history.
  useEffect(() => () => call.current?.end('user'), []);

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
      if ((e as { status?: number }).status === 422) setPhase({ kind: 'short', transcript });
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
    const stopStarting = () => { startingRef.current = false; setStarting(false); };
    setError(''); setStarting(true);
    let mic: Awaited<ReturnType<typeof openPhoneMic>>;
    try { mic = await openPhoneMic(); } catch (e) { setError(errMsg(e)); stopStarting(); return; }
    const body: LiveSessionInput = {
      mode: setup.mode, language: setup.language, minutes: setup.minutes as LiveSessionInput['minutes'],
      ...(setup.mode === 'interview' ? { interview: { role: setup.role.trim(), kind: setup.kind } } : { english: { level: setup.level, topic: setup.topic.trim(), corrections: setup.corrections } }),
    };
    let session;
    try { session = await startLiveSession(body); } catch (e) {
      mic.getTracks().forEach((t) => t.stop());
      setError(errMsg(e)); stopStarting(); refresh();
      return;
    }
    const c: LiveCall = new LiveCall(mic as unknown as MediaStream, nativeVoice as unknown as HTMLAudioElement, session, {
      onChange: rerender,
      onEnd: (reason, message) => finished(c, session.id, reason, message),
    }, { earphones: setup.earphones, language: setup.mode === 'english' ? 'en' : setup.language, audioContext: null });
    call.current = c;
    setPhase({ kind: 'live' });
    stopStarting();
    try { await c.connect(); } catch (e) { c.end('error', errMsg(e)); }
  };

  return (
    <Screen>
      <BackLink label="AI studio" fallback={'/ai' as Href} />
      <PageHeader kicker="Live speaking practice" title={setup.mode === 'interview' ? 'Practise your interview out loud' : 'Speak English with confidence'}
        sub="Talk with Adhya in real time, like a phone call. At the end you get a written feedback report. It is practice only and does not count towards your grade." />
      {isLoading ? <Skeleton height={380} />
        : phase.kind === 'setup' ? <SetupView setup={setup} onChange={setSetup} usage={usage.data} usageLoading={usage.isLoading} error={error} starting={starting} onStart={start} />
          : phase.kind === 'live' ? <LiveView call={call.current} setup={setup} />
            : phase.kind === 'reporting' ? (
              <View style={[s.card, s.center]} accessibilityLiveRegion="polite">
                <ActivityIndicator color={colors.accent} />
                <T variant="h3">Preparing your feedback report</T>
                <T variant="muted" style={{ textAlign: 'center' }}>Adhya is reading back through what you said. This takes about 10 to 20 seconds.</T>
              </View>
            ) : phase.kind === 'report' ? <ReportView report={phase.report} transcript={phase.transcript} onAgain={() => { setPhase({ kind: 'setup' }); void start(); }} onSetup={() => setPhase({ kind: 'setup' })} />
              : phase.kind === 'short' ? (
                <Notice>
                  <T variant="label">There was not enough of your speech to review.</T>
                  <T variant="muted">Answer out loud in full sentences and stay a little longer next time. Check that your microphone is not muted.</T>
                  <Button onPress={() => setPhase({ kind: 'setup' })} style={s.start}>Try again</Button>
                </Notice>
              ) : (
                <Notice>
                  <T variant="label">{phase.message}</T>
                  <View style={s.wrapRow}>
                    <Button icon={RotateCcw} onPress={() => void requestReport(phase.id, phase.seconds, phase.transcript)}>Try the report again</Button>
                    <Button variant="outline" onPress={() => setPhase({ kind: 'setup' })}>Back to setup</Button>
                  </View>
                </Notice>
              )}
    </Screen>
  );
}

function Notice({ children }: { children: ReactNode }) { return <View style={[s.card, { gap: space.md }]}>{children}</View>; }

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={{ gap: 6 }}><T style={s.label}>{label}</T>{children}</View>;
}

function SetupView({ setup, onChange, usage, usageLoading, error, starting, onStart }: {
  setup: Setup; onChange: (p: Partial<Setup>) => void; usage?: { usedSeconds: number; limitSeconds: number; remainingSeconds: number }; usageLoading: boolean;
  error: string; starting: boolean; onStart: () => void;
}) {
  const remaining = usage?.remainingSeconds ?? Infinity;
  const outOfTime = remaining < 60;
  const field = setup.mode === 'interview' ? 'role' : 'topic';
  const ready = setup[field].trim().length >= 2;
  const chips = setup.mode === 'interview' ? ROLES : TOPICS;
  const minutes = ([5, 10, 15] as const).filter((m) => m === 5 || m * 60 <= remaining);
  return (
    <View style={{ gap: space.lg }}>
      <View style={[s.card, { gap: space.xl }]}>
        <Field label="What do you want to practise?">
          <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
            {([
              { id: 'interview', icon: Briefcase, title: 'Job interview', text: 'A mock interview for a role you choose: HR, technical or both.' },
              { id: 'english', icon: MessagesSquare, title: 'Spoken English', text: 'A relaxed conversation at your level, with corrections.' },
            ] as const).map((m) => {
              const on = setup.mode === m.id;
              return (
                <Pressable key={m.id} onPress={() => onChange({ mode: m.id })} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.mode, on && s.modeOn]}>
                  <View style={[s.modeIcon, on && { backgroundColor: colors.primary }]}><m.icon size={20} color={on ? colors.primaryForeground : colors.primary} /></View>
                  <View style={s.flex}><T variant="label">{m.title}</T><T variant="small">{m.text}</T></View>
                </Pressable>
              );
            })}
          </View>
        </Field>
        <Field label={setup.mode === 'interview' ? 'Role you are interviewing for' : 'Conversation topic'}>
          <TextInput value={setup[field]} maxLength={80} onChangeText={(v) => onChange({ [field]: v })} style={s.input} placeholderTextColor={colors.mutedForeground}
            placeholder={setup.mode === 'interview' ? 'For example: Junior web developer' : 'For example: My favourite festival'}
            accessibilityLabel={setup.mode === 'interview' ? 'Role you are interviewing for' : 'Conversation topic'} />
          <View style={s.wrapRow} accessibilityLabel="Suggestions">
            {chips.map((c) => (
              <Pressable key={c} onPress={() => onChange({ [field]: c })} accessibilityRole="button" accessibilityState={{ selected: setup[field] === c }} style={[s.chip, setup[field] === c && s.chipOn]}>
                <T style={[s.chipText, setup[field] === c && { color: colors.primaryForeground }]}>{c}</T>
              </Pressable>
            ))}
          </View>
        </Field>
        {setup.mode === 'interview' ? <>
          <Field label="Interview type"><Segmented label="Interview type" value={setup.kind} onChange={(kind) => onChange({ kind })} options={[{ value: 'hr', label: 'HR' }, { value: 'technical', label: 'Technical' }, { value: 'mixed', label: 'Both' }]} /></Field>
          <Field label="Interview language"><Segmented label="Interview language" value={setup.language} onChange={(language) => onChange({ language })} options={AI_LANGS.map((l) => ({ value: l.id, label: l.label }))} /></Field>
        </> : <>
          <Field label="Your level"><Segmented label="Your level" value={setup.level} onChange={(level) => onChange({ level })} options={[{ value: 'beginner', label: 'Beginner' }, { value: 'intermediate', label: 'Intermediate' }, { value: 'advanced', label: 'Advanced' }]} /></Field>
          <Field label="Mistakes"><Segmented label="Mistakes" value={setup.corrections} onChange={(corrections) => onChange({ corrections })} options={[{ value: 'live', label: 'Correct me as I speak' }, { value: 'end', label: 'Only in the report' }]} /></Field>
          <Field label="Help when I am stuck"><Segmented label="Help when I am stuck" value={setup.language} onChange={(language) => onChange({ language })} options={[{ value: 'en', label: 'English only' }, { value: 'bn', label: 'বাংলা' }, { value: 'hi', label: 'हिन्दी' }]} /></Field>
        </>}
        <Field label="Length"><Segmented label="Length" value={String(setup.minutes)} onChange={(m) => onChange({ minutes: Number(m) as Setup['minutes'] })} options={minutes.map((m) => ({ value: String(m), label: `${m} min` }))} /></Field>
        <Field label="How will you hear Adhya?">
          <Segmented label="How will you hear Adhya?" value={setup.earphones ? 'earphones' : 'speaker'} onChange={(v) => onChange({ earphones: v === 'earphones' })} options={[{ value: 'speaker', label: 'Phone speaker' }, { value: 'earphones', label: 'Earphones' }]} />
          <T variant="small">{setup.earphones ? 'You can talk over Adhya to interrupt her, as in a real conversation.' : 'Your microphone pauses while Adhya speaks, so she does not hear herself. Tap “Interrupt” to cut in.'}</T>
        </Field>
        {error ? <T style={s.error} accessibilityLiveRegion="polite">{error}</T> : null}
        <View style={s.rule} />
        <T variant="small">
          {usageLoading ? 'Checking today’s practice time…'
            : usage ? (outOfTime ? 'You have used today’s live practice time. It resets at midnight.' : `${Math.floor(usage.remainingSeconds / 60)} of ${Math.round(usage.limitSeconds / 60)} minutes left today.`) : ''}
        </T>
        <Button size="lg" icon={Mic} loading={starting} disabled={!ready || outOfTime || starting} onPress={onStart}>
          {starting ? 'Connecting…' : setup.mode === 'interview' ? 'Start the interview' : 'Start the conversation'}
        </Button>
      </View>
      <View style={[s.card, { gap: space.md }]}>
        <T variant="h3">How it works</T>
        {[
          'Allow the microphone when the phone asks.',
          setup.mode === 'interview' ? 'Adhya greets you and asks the first question. Answer out loud, as in a real interview.' : 'Adhya greets you and starts chatting about your topic. Just talk.',
          setup.earphones ? 'You can interrupt at any time. Adhya stops and listens.' : 'Wait for Adhya to finish, or tap Interrupt. Then answer.',
          'When time is up, or when you end it, you get a feedback report.',
        ].map((t, i) => (
          <View key={i} style={s.stepRow}><View style={s.stepNum}><T style={s.stepNumText}>{i + 1}</T></View><T variant="small" style={s.flex}>{t}</T></View>
        ))}
        <View style={s.tip}><Headphones size={16} color={colors.primary} /><T variant="small" style={s.flex}>Use earphones in a quiet place. Then Adhya does not hear its own voice.</T></View>
        <T style={s.tiny}>Your voice goes to our AI voice service only during the call. It is not recorded. A text transcript is used for your report.</T>
      </View>
    </View>
  );
}

function LiveView({ call, setup }: { call: LiveCall | null; setup: Setup }) {
  const [captions, setCaptions] = useState(true);
  const ring = useRef(new Animated.Value(0)).current;
  const [mic, setMic] = useState(0);
  const captionsRef = useRef<ScrollViewInstance>(null);
  const status: LiveStatus = call?.status ?? 'connecting';
  const shown = (call?.lines ?? []).filter((l) => !l.aside && !(l.role === 'user' && l.final && !l.failed && !l.text.trim()));

  // Voice levels drive the rings (without re-rendering) and the mic meter (a few times a second).
  useEffect(() => {
    if (!call) return;
    let ai = 0, frames = 0, raf = 0;
    const frame = () => {
      const lv = call.levels();
      ai = ai * 0.75 + lv.ai * 0.25;
      ring.setValue(ai);
      if (++frames % 8 === 0) setMic(lv.you);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [call, ring]);

  const elapsed = call?.elapsed() ?? 0;
  const max = call?.maxSeconds ?? setup.minutes * 60;
  const aiSide = status === 'speaking' || status === 'thinking' || status === 'closing';
  const tone = aiSide ? colors.accent : colors.primary;
  return (
    <View style={[s.card, { padding: 0, overflow: 'hidden' }]}>
      <View style={s.liveBar}>
        <T numberOfLines={1} style={[s.flex, s.label]}>{setup.mode === 'interview' ? `Mock interview · ${setup.role}` : `Spoken English · ${setup.topic}`}</T>
        <T style={s.timer} accessibilityLabel={`${Math.ceil(Math.max(0, max - elapsed) / 60)} minutes left`}>{clock(elapsed)} / {clock(max)}</T>
      </View>
      <View style={s.progress}><View style={[s.progressFill, { width: `${Math.min(100, (elapsed / max) * 100)}%` }]} /></View>
      <View style={[s.center, { paddingVertical: space.xl }]}>
        <View style={s.stage}>
          <Animated.View style={[s.ring2, { backgroundColor: aiSide ? '#e5532e1a' : '#202b6f0d', transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }] }]} />
          <Animated.View style={[s.ring1, { borderColor: aiSide ? '#e5532e66' : '#202b6f26', transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) }] }]} />
          <Image source={{ uri: apiUrl('/api/study-media/mentor-avatar.png'), headers: authHeaders() }} style={s.avatar} accessibilityLabel="Adhya" />
        </View>
        <T variant="h3" style={{ color: tone }} accessibilityLiveRegion="polite">{call?.muted && status === 'listening' ? 'You are muted' : status === 'listening' ? 'Your turn. Go ahead' : STATUS[status]}</T>
        {call?.hint ? <View style={s.hint}><T variant="small" style={{ color: colors.foreground }}>{call.hint}</T></View> : null}
        <View style={s.row}>
          <View style={s.meter}>{[0.08, 0.2, 0.35, 0.5, 0.7].map((t, i) => <View key={i} style={[s.meterBar, { height: 5 + i * 2, opacity: mic > t ? 1 : 0.2 }]} />)}</View>
          <T style={s.tiny}>{call?.muted ? 'Microphone muted' : call && !call.earphones && (status === 'speaking' || status === 'thinking') ? 'Microphone waits while Adhya talks' : 'Your microphone'}</T>
        </View>
        {status === 'connecting' ? <T variant="small" style={{ textAlign: 'center', maxWidth: 260 }}>Adhya will start speaking in a moment.</T> : null}
      </View>
      {captions ? (
        <ScrollView ref={captionsRef} style={s.captions} contentContainerStyle={{ gap: space.sm, padding: space.lg }} nestedScrollEnabled
          onContentSizeChange={() => captionsRef.current?.scrollToEnd({ animated: true })} accessibilityLabel="Live captions">
          {shown.length === 0 ? <T variant="small">Captions appear here as you talk.</T> : shown.slice(-30).map((l) => (
            <T key={l.id} variant="small" style={{ color: l.role === 'user' ? colors.foreground : colors.primary }}>
              <T style={s.who}>{l.role === 'user' ? 'YOU  ' : 'ADHYA  '}</T>
              {l.failed ? '(not heard clearly)' : l.text || '…'}{l.cut ? '  (you cut in)' : ''}
            </T>
          ))}
        </ScrollView>
      ) : null}
      <View style={s.controls}>
        <Button variant="outline" size="icon" icon={captions ? CaptionsOff : Captions} label={captions ? 'Hide captions' : 'Show captions'} onPress={() => setCaptions((c) => !c)} />
        {call && !call.earphones ? <Button variant="outline" size="icon" icon={Hand} label="Interrupt" disabled={!call.canInterrupt || status === 'closing'} onPress={() => call.interrupt()} /> : null}
        <Button variant={call?.muted ? 'default' : 'outline'} size="icon" icon={call?.muted ? MicOff : Mic} label={call?.muted ? 'Unmute' : 'Mute'} disabled={!call || status === 'closing'} onPress={() => call?.setMuted(!call.muted)} />
        <Button variant="destructive" icon={PhoneOff} disabled={!call} onPress={() => call?.end('user')}>End and get feedback</Button>
      </View>
    </View>
  );
}

function ReportView({ report, transcript, onAgain, onSetup }: { report: LiveReport; transcript: LiveTurn[]; onAgain: () => void; onSetup: () => void }) {
  const [showTranscript, setShowTranscript] = useState(false);
  const list = (title: string, items: string[]) => items.length ? (
    <View style={{ gap: space.sm }}>
      <T variant="label">{title}</T>
      {items.map((x, i) => <View key={i} style={s.bulletRow}><View style={s.bullet} /><T variant="small" style={s.flex}>{x}</T></View>)}
    </View>
  ) : null;
  return (
    <View style={{ gap: space.lg }}>
      <View style={[s.card, { gap: space.sm }]}>
        <T variant="kicker" style={{ color: colors.accent }}>Feedback report</T>
        <T variant="h2">{report.headline}</T>
        <T variant="muted">{report.overall}</T>
      </View>
      <View style={[s.card, { gap: space.lg }]}>
        <T variant="label">Scores <T variant="muted">(out of 5)</T></T>
        {report.scores.map((sc) => (
          <View key={sc.label} style={{ gap: 4 }} accessible accessibilityLabel={`${sc.label}: ${sc.score} out of 5. ${sc.note}`}>
            <View style={s.between}>
              <T variant="label" style={s.flex}>{sc.label}</T>
              <View style={s.row}>{[1, 2, 3, 4, 5].map((i) => <View key={i} style={[s.score, i <= sc.score && { backgroundColor: colors.primary }]} />)}<T style={s.mono}>{sc.score}/5</T></View>
            </View>
            <T variant="small">{sc.note}</T>
          </View>
        ))}
      </View>
      {report.strengths.length || report.improvements.length ? <View style={[s.card, { gap: space.lg }]}>{list('What went well', report.strengths)}{list('Work on', report.improvements)}</View> : null}
      {report.rephrasings.length ? (
        <View style={[s.card, { gap: space.md }]}>
          <T variant="label">Say it better</T>
          {report.rephrasings.map((r, i) => (
            <View key={i} style={s.rephrase}>
              <T variant="small"><T style={s.who}>YOU SAID  </T>“{r.said}”</T>
              <T variant="label" style={{ color: colors.primary }}><T style={[s.who, { color: colors.accent }]}>TRY  </T>“{r.better}”</T>
              <T style={s.tiny}>{r.why}</T>
            </View>
          ))}
        </View>
      ) : null}
      <View style={[s.card, { gap: space.lg }]}>
        {list('Practise before next time', report.nextSteps)}
        <Pressable onPress={() => setShowTranscript((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showTranscript }} style={s.details}>
          <T variant="label">{showTranscript ? 'Hide the transcript' : 'Read the transcript'}</T>
          {showTranscript ? <View style={{ gap: space.sm, marginTop: space.sm }}>{transcript.map((t, i) => (
            <T key={i} variant="small" style={{ color: t.role === 'user' ? colors.foreground : colors.primary }}><T style={s.who}>{t.role === 'user' ? 'YOU  ' : 'ADHYA  '}</T>{t.text}</T>
          ))}</View> : null}
        </Pressable>
        <T style={s.tiny}>This report is saved in your AI studio history. It is based on a text transcript, so it does not judge your accent or pronunciation.</T>
        <View style={s.wrapRow}>
          <Button icon={RotateCcw} onPress={onAgain}>Practise again</Button>
          <Button variant="outline" icon={Settings2} onPress={onSetup}>Change settings</Button>
          <Button variant="ghost" onPress={() => router.replace('/ai' as Href)}>Back to AI studio</Button>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  center: { alignItems: 'center', gap: space.md },
  start: { alignSelf: 'flex-start' },
  card: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.lg },
  label: { fontSize: 14, fontFamily: fonts.bold, color: colors.foreground },
  tiny: { fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  error: { fontSize: 14, color: colors.destructive, borderWidth: 1, borderColor: '#d03b3b4d', backgroundColor: '#d03b3b0d', borderRadius: radius.lg, padding: space.md },
  rule: { height: 1, backgroundColor: colors.border },
  mode: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, padding: space.lg },
  modeOn: { borderColor: colors.primary, backgroundColor: '#202b6f0a' },
  modeIcon: { width: 40, height: 40, borderRadius: radius.lg, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background },
  chip: { minHeight: 32, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.md },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontSize: 12, color: colors.mutedForeground },
  stepRow: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: 12, fontFamily: fonts.mono, color: colors.primary },
  tip: { flexDirection: 'row', gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.secondary, padding: space.md },
  liveBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#efe8dc66', paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  timer: { fontSize: 13, fontFamily: fonts.mono, color: colors.mutedForeground },
  progress: { height: 4, backgroundColor: colors.secondary },
  progressFill: { height: '100%', backgroundColor: colors.accent },
  stage: { width: 176, height: 176, alignItems: 'center', justifyContent: 'center' },
  ring2: { position: 'absolute', top: 12, left: 12, right: 12, bottom: 12, borderRadius: 88 },
  ring1: { position: 'absolute', top: 24, left: 24, right: 24, bottom: 24, borderRadius: 88, borderWidth: 2 },
  avatar: { width: 112, height: 112, borderRadius: 56, borderWidth: 4, borderColor: colors.card, backgroundColor: colors.secondary },
  hint: { borderRadius: radius.full, backgroundColor: '#e8a83026', paddingHorizontal: space.md, paddingVertical: 4 },
  meter: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 },
  meterBar: { width: 4, borderRadius: 2, backgroundColor: colors.mutedForeground },
  captions: { maxHeight: 220, minHeight: 96, marginHorizontal: space.lg, marginBottom: space.lg, borderRadius: radius.lg, backgroundColor: '#efe8dc66' },
  who: { fontSize: 10, fontFamily: fonts.mono, letterSpacing: 1.4, color: colors.mutedForeground },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, padding: space.lg },
  bulletRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8 },
  score: { width: 18, height: 8, borderRadius: 4, backgroundColor: colors.secondary },
  mono: { fontSize: 13, fontFamily: fonts.mono, color: colors.foreground, width: 32, textAlign: 'right' },
  rephrase: { gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  details: { borderRadius: radius.lg, backgroundColor: '#efe8dc66', padding: space.md },
});
