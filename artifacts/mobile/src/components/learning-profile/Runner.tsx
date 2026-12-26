import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { ArrowLeft, ArrowRight, Check, CloudOff, Coffee, Timer } from 'lucide-react-native';
import {
  saveLearningProfileResponses, submitLearningProfileAttempt,
  type LearningProfileAttempt, type LearningProfilePart, type LearningProfileReport, type LearningProfileResponse,
} from '@workspace/api-client-react';
import { profileText as tr, type Lang } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// Port of components/learning-profile/runner.tsx at phone width: one question per page, no keyboard shortcuts.

type Answer = { value: number | null; ms: number };
type Step =
  | { kind: 'intro'; part: number }
  | { kind: 'items'; part: number; cursor: number }
  | { kind: 'break'; part: number; timedOut: boolean }
  | { kind: 'submit' };
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const isChoice = (p: LearningProfilePart) => p.responseScale === 'choice';
const isTimed = (p: LearningProfilePart) => !!p.timeLimitSec;

function resumeStep(parts: LearningProfilePart[], answers: Map<string, Answer>): Step {
  for (const [i, part] of parts.entries()) {
    const first = part.items.findIndex((it) => !answers.has(it.id));
    if (first === -1) continue;
    return first === 0 ? { kind: 'intro', part: i } : { kind: 'items', part: i, cursor: first };
  }
  return { kind: 'submit' };
}

export function ProfileRunner({ attempt, lang, pendingRef, onSubmitted, onScrollTop }: {
  attempt: LearningProfileAttempt;
  lang: Lang;
  pendingRef: MutableRefObject<boolean>;
  onSubmitted: (report: LearningProfileReport) => void;
  onScrollTop?: () => void;
}) {
  const parts = attempt.parts;
  const initial = () => new Map<string, Answer>(attempt.responses.map((r) => [r.itemId, { value: r.value, ms: r.ms }]));
  const [answers, setAnswers] = useState(initial);
  const [step, setStep] = useState<Step>(() => resumeStep(parts, initial()));
  const total = parts.reduce((n, p) => n + p.items.length, 0);

  /* Saving: answers queue up and go in small batches; failures retry. */
  const queue = useRef(new Map<string, LearningProfileResponse>());
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [save, setSave] = useState<SaveState>('idle');
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inflight.current) return false;
    if (!queue.current.size) { pendingRef.current = false; return true; }
    const batch = [...queue.current.values()].slice(0, 60);
    inflight.current = true;
    setSave('saving');
    try {
      await saveLearningProfileResponses(attempt.id, { responses: batch });
      for (const r of batch) if (queue.current.get(r.itemId) === r) queue.current.delete(r.itemId);
      inflight.current = false;
      if (queue.current.size) return flush();
      pendingRef.current = false;
      setSave('saved');
      return true;
    } catch {
      inflight.current = false;
      setSave('error');
      timer.current = setTimeout(() => { void flush(); }, 4000);
      return false;
    }
  }, [attempt.id, pendingRef]);
  const enqueue = useCallback((rs: LearningProfileResponse[]) => {
    for (const r of rs) queue.current.set(r.itemId, r);
    pendingRef.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 700);
  }, [flush, pendingRef]);
  // The app's stand-in for beforeunload: send what is queued when it goes to the background or the screen closes.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') void flush(); });
    return () => { sub.remove(); clearTimeout(timer.current); void flush(); };
  }, [flush]);

  /* Timing: milliseconds since the item appeared. */
  const mark = useRef(Date.now());
  const resetMark = () => { mark.current = Date.now(); };
  const answer = (itemId: string, value: number | null) => {
    const now = Date.now();
    const spent = Math.min(3_600_000, now - mark.current);
    mark.current = now;
    const ms = Math.min(3_600_000, (answers.get(itemId)?.ms ?? 0) + spent);
    setAnswers((prev) => new Map(prev).set(itemId, { value, ms }));
    enqueue([{ itemId, value, ms }]);
  };

  /* Timed section */
  const deadline = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timedPart = step.kind === 'items' && isTimed(parts[step.part]!) ? parts[step.part]! : null;
  useEffect(() => {
    if (!timedPart) { deadline.current = null; return; }
    if (deadline.current === null) {
      const used = timedPart.items.reduce((n, it) => n + (answers.get(it.id)?.ms ?? 0), 0);
      deadline.current = Date.now() + Math.max(15_000, timedPart.timeLimitSec! * 1000 - used);
    }
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
    // The deadline is set once when the section starts or resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timedPart]);
  const remaining = timedPart && deadline.current ? Math.max(0, Math.ceil((deadline.current - now) / 1000)) : null;

  const finishPart = useCallback((p: number, timedOut = false) => {
    const part = parts[p]!;
    if (isTimed(part)) {
      // Puzzles left unanswered are recorded as blank, which the scoring allows.
      const blanks = part.items.filter((it) => !answers.has(it.id)).map((it) => ({ itemId: it.id, value: null, ms: 0 }));
      if (blanks.length) {
        setAnswers((prev) => { const next = new Map(prev); for (const b of blanks) next.set(b.itemId, { value: null, ms: 0 }); return next; });
        enqueue(blanks);
      }
      deadline.current = null;
    }
    void flush();
    setStep(p + 1 < parts.length ? { kind: 'break', part: p, timedOut } : { kind: 'submit' });
    onScrollTop?.();
  }, [answers, enqueue, flush, parts, onScrollTop]);

  useEffect(() => {
    if (remaining === 0 && step.kind === 'items') finishPart(step.part, true);
  }, [remaining, step, finishPart]);

  /* Submit */
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitting = useRef(false);
  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    setSubmitError(null);
    try {
      let saved = await flush();
      for (let i = 0; !saved && i < 5; i++) { await new Promise((r) => setTimeout(r, 800)); saved = await flush(); }
      if (!saved) throw new Error('save');
      const report = await submitLearningProfileAttempt(attempt.id);
      pendingRef.current = false;
      onSubmitted(report);
    } catch (e) {
      const code = (e as { data?: { code?: string } } | null)?.data?.code;
      if (code === 'INCOMPLETE') {
        const back = resumeStep(parts, answers);
        if (back.kind !== 'submit') { setStep(back); setSubmitError(tr(lang, 'missing')); submitting.current = false; return; }
      }
      setSubmitError(tr(lang, 'submitError'));
    }
    submitting.current = false;
  }, [answers, attempt.id, flush, lang, onSubmitted, parts, pendingRef]);
  useEffect(() => { if (step.kind === 'submit') void submit(); }, [step.kind, submit]);

  const answered = useMemo(() => parts.reduce((n, p) => n + p.items.filter((it) => answers.has(it.id)).length, 0), [answers, parts]);

  return (
    <View style={s.fill}>
      <View style={s.progressRow}>
        <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: answered }} accessibilityLabel={tr(lang, 'title')}>
          <View style={[s.fillBar, { width: `${(answered / total) * 100}%` }]} />
        </View>
        <T style={s.count}>{answered}/{total}</T>
        {save === 'idle' ? null : save === 'saving' ? <ActivityIndicator size="small" color={colors.mutedForeground} />
          : save === 'saved' ? <Check size={14} color={colors.ledger} accessibilityLabel={tr(lang, 'allSaved')} />
          : <CloudOff size={14} color={colors.destructive} accessibilityLabel={tr(lang, 'offline')} />}
      </View>
      {submitError && step.kind !== 'submit' ? <T accessibilityRole="alert" style={s.err}>{submitError}</T> : null}

      {step.kind === 'intro' ? (
        <PartIntro lang={lang} part={parts[step.part]!} index={step.part} count={parts.length}
          onStart={() => { resetMark(); setStep({ kind: 'items', part: step.part, cursor: 0 }); }} />
      ) : null}
      {step.kind === 'items' ? (
        <ItemsPage
          key={`${step.part}`}
          lang={lang} part={parts[step.part]!} index={step.part} count={parts.length} cursor={step.cursor}
          answers={answers} remaining={remaining}
          onAnswer={answer}
          onMove={(cursor) => { resetMark(); void flush(); setStep({ kind: 'items', part: step.part, cursor }); onScrollTop?.(); }}
          onFinish={() => finishPart(step.part)}
        />
      ) : null}
      {step.kind === 'break' ? (
        <View style={s.center}>
          <View style={s.breakIcon}><Coffee size={28} color={colors.ledger} /></View>
          <T variant="h2" style={s.textCenter}>{tr(lang, 'breakTitle')}</T>
          {step.timedOut ? <T variant="small" style={s.textCenter}>{tr(lang, 'timeUp')}</T> : null}
          <T style={s.textCenter}>{tr(lang, 'breakNext', { title: parts[step.part + 1]!.title })}</T>
          <Button icon={ArrowRight} onPress={() => setStep({ kind: 'intro', part: step.part + 1 })}>{tr(lang, 'continue')}</Button>
        </View>
      ) : null}
      {step.kind === 'submit' ? (
        <View style={s.center} accessibilityLiveRegion="polite">
          {submitError ? (
            <>
              <CloudOff size={32} color={colors.destructive} />
              <T variant="small" style={s.textCenter}>{submitError}</T>
              <Button onPress={() => void submit()}>{tr(lang, 'retry')}</Button>
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={colors.accent} />
              <T variant="label">{tr(lang, 'submitting')}</T>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function PartIntro({ lang, part, index, count, onStart }: { lang: Lang; part: LearningProfilePart; index: number; count: number; onStart: () => void }) {
  return (
    <View style={s.card}>
      <T style={s.kicker}>{tr(lang, 'partOf', { n: index + 1, total: count })}</T>
      <T variant="title" accessibilityRole="header">{part.title}</T>
      <T style={s.lead}>{part.intro}</T>
      <View style={s.chips}>
        <T style={s.chip}>{tr(lang, 'questions', { n: part.items.length })}</T>
        <T style={s.chip}>{tr(lang, 'minutes', { n: part.minutes })}</T>
        {part.timeLimitSec ? <View style={[s.chipRow, s.chipAccent]}><Timer size={14} color={colors.accent} /><T style={s.chipAccentText}>{Math.round(part.timeLimitSec / 60)} min</T></View> : null}
      </View>
      {part.timeLimitSec ? <T variant="small">{tr(lang, 'puzzleNote')}</T> : null}
      <Button icon={ArrowRight} onPress={onStart} style={s.start}>{tr(lang, 'startSection')}</Button>
    </View>
  );
}

function ItemsPage({ lang, part, index, count, cursor, answers, remaining, onAnswer, onMove, onFinish }: {
  lang: Lang; part: LearningProfilePart; index: number; count: number; cursor: number;
  answers: Map<string, Answer>; remaining: number | null;
  onAnswer: (itemId: string, value: number | null) => void;
  onMove: (cursor: number) => void;
  onFinish: () => void;
}) {
  const choice = isChoice(part);
  const item = part.items[cursor]!;
  const last = cursor + 1 >= part.items.length;
  const pageDone = answers.has(item.id);
  const leftInPart = part.items.filter((it) => !answers.has(it.id)).length;
  const timed = isTimed(part);
  const canFinish = timed || leftInPart === 0;
  const advance = () => (last ? onFinish() : onMove(cursor + 1));
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(autoTimer.current), []);

  const pick = (value: number) => {
    onAnswer(item.id, value);
    // Move on by itself so answering feels quick. The last question waits for the button.
    if (!last) {
      clearTimeout(autoTimer.current);
      autoTimer.current = setTimeout(() => onMove(cursor + 1), 280);
    }
  };
  const value = answers.get(item.id)?.value;
  const mm = remaining !== null ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : null;

  return (
    <View style={s.items}>
      <View style={s.itemsHead}>
        <T variant="label" style={s.flex}><T style={s.muted}>{tr(lang, 'partOf', { n: index + 1, total: count })} · </T>{part.title}</T>
        {mm ? (
          <View accessibilityLabel={`${tr(lang, 'timeLeft')} ${mm}`} style={[s.timer, remaining! <= 60 && s.timerLow]}>
            <Timer size={16} color={remaining! <= 60 ? colors.destructive : colors.primary} />
            <T style={[s.timerText, remaining! <= 60 && { color: colors.destructive }]}>{mm}</T>
          </View>
        ) : null}
      </View>

      <View style={s.card}>
        <T style={s.question} accessibilityRole="header">{item.text}</T>
        <View accessibilityRole="radiogroup" style={s.options}>
          {(choice ? item.options : part.labels).map((label, i) => {
            const on = value === i;
            return (
              <Pressable key={i} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => pick(i)} style={[s.option, on && s.optionOn]}>
                <View style={[choice ? s.letter : s.num, on && s.markOn]}><T style={[s.markText, on && { color: colors.primaryForeground }]}>{choice ? LETTERS[i] : i + 1}</T></View>
                <T style={[s.optionText, on && { color: colors.primaryForeground }]}>{label}</T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {choice && part.items.length > 1 ? (
        <View style={s.dots}>
          {part.items.map((it, i) => {
            const done = answers.get(it.id)?.value != null;
            return (
              <Pressable key={it.id} onPress={() => onMove(i)} accessibilityRole="button" accessibilityLabel={`${i + 1}${done ? ' ✓' : ''}`} accessibilityState={{ selected: i === cursor }}
                style={[s.dot, i === cursor ? s.dotOn : done ? s.dotDone : null]}>
                <T style={[s.dotText, i === cursor ? { color: colors.primaryForeground } : done ? { color: colors.ledger } : null]}>{i + 1}</T>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={s.nav}>
        <Button variant="ghost" icon={ArrowLeft} disabled={cursor === 0} onPress={() => onMove(Math.max(0, cursor - 1))}>{tr(lang, 'back')}</Button>
        <View style={s.flex} />
        {last && timed && leftInPart > 0 ? <T variant="small">{tr(lang, 'unanswered', { n: leftInPart })}</T> : null}
        {timed && !last && !pageDone ? <Button variant="outline" onPress={() => onMove(cursor + 1)}>{tr(lang, 'skipPuzzle')}</Button> : null}
        {pageDone || last ? (
          <Button icon={ArrowRight} onPress={advance} disabled={last ? !canFinish : !pageDone}>{last ? tr(lang, 'finishSection') : tr(lang, 'next')}</Button>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { gap: space.md },
  flex: { flex: 1 },
  muted: { color: colors.mutedForeground },
  textCenter: { textAlign: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { flex: 1, height: 6, borderRadius: radius.full, backgroundColor: colors.secondary, overflow: 'hidden' },
  fillBar: { height: '100%', borderRadius: radius.full, backgroundColor: colors.accent },
  count: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  err: { borderRadius: radius.sm, backgroundColor: '#dc26261a', color: colors.destructive, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 14 },
  center: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl * 1.5 },
  breakIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#e4f2f1', alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: radius.lg, padding: space.xl, gap: space.md },
  kicker: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.accent },
  lead: { fontSize: 15, lineHeight: 23, color: '#161b3bcc' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { backgroundColor: colors.secondary, color: colors.primary, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: 4, fontSize: 14, fontFamily: fonts.bold, overflow: 'hidden' },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: 4 },
  chipAccent: { backgroundColor: '#e5532e1a' },
  chipAccentText: { color: colors.accent, fontSize: 14, fontFamily: fonts.bold },
  start: { alignSelf: 'flex-start', marginTop: space.sm },
  items: { gap: space.md },
  itemsHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: space.md, paddingVertical: 4 },
  timerLow: { backgroundColor: '#dc26261a' },
  timerText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, fontVariant: ['tabular-nums'] },
  question: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 26, color: colors.primary },
  options: { gap: 6 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: space.md, paddingVertical: 10 },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  letter: { width: 28, height: 28, borderRadius: 6, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  markOn: { backgroundColor: '#ffffff33' },
  markText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  optionText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.foreground },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: 34, height: 34, borderRadius: 6, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.primary },
  dotDone: { backgroundColor: '#e4f2f1' },
  dotText: { fontFamily: fonts.bold, fontSize: 12, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.md },
});
