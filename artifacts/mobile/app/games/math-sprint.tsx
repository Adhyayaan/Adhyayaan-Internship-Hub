import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Delete } from 'lucide-react-native';
import { mathSprint as M, results } from '../../src/components/games/engines';
import { Choice, CoachTip, GameScreen, GameTutorial, LearnBar, ResultSheet, Settings, type TutorialStep } from '../../src/components/games/Kit';
import { gameStore, useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';

type Difficulty = M.Difficulty;
type Mode = M.Mode;
type Problem = M.Problem;
type Report = { result: M.GameOver; elapsedMs: number; personalBest: boolean };

const B = ({ children }: { children: string }) => <T style={{ fontFamily: fonts.bold }}>{children}</T>;
const LESSON: TutorialStep[] = [
  { title: 'Type the answer and keep going', body: <T>Use the keypad. A correct answer instantly opens the next problem. Use <B>−</B> for a negative answer and the delete key to edit.</T> },
  { title: 'Choose a timed challenge', body: <T>In <B>Sprint</B>, every five first-try solutions in a row adds two seconds. In <B>Speedrun</B>, the stopwatch stops when you’ve solved 20 problems.</T> },
  { title: 'Skip when you get stuck', body: <T>Use <B>Skip</B>. A skipped question counts as a miss and another appears after you skip.</T> },
];
const TIPS = {
  addition: 'Add in chunks. In a mixed expression, do multiplication first.',
  subtraction: 'Subtract in chunks. Work out any parentheses first.',
  multiplication: 'Break the calculation into smaller facts you know.',
  division: 'Think of the multiplication fact that gives this result.',
};
const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', 'Backspace'];
const secs = (v: number | null) => (v === null ? '—' : `${v.toFixed(2)} s`);
const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

type Session = {
  difficulty: Difficulty; mode: Mode; nextProblem: () => Problem;
  startedAt: number; problemAt: number; skipReadyAt: number;
  problem: Problem; input: string; madeMistake: boolean;
  attempts: M.Attempt[]; solved: number; streak: number; bonuses: number;
};

export default function MathSprintScreen() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('math-sprint');
  const [difficulty, setDifficulty] = useState<Difficulty>('warm-up');
  const [mode, setMode] = useState<Mode>('sprint');
  const [personalBest, setPersonalBest] = useState(() => M.loadBest('warm-up', gameStore));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState(false);
  const [message, setMessage] = useState('');
  const [streak, setStreak] = useState(0);
  const [solved, setSolved] = useState(0);
  const [timeMs, setTimeMs] = useState(M.SPRINT_MS);
  const [skipReady, setSkipReady] = useState(true);
  const [report, setReport] = useState<Report | null>(null);
  const session = useRef<Session | null>(null);
  const running = problem !== null;

  useLayoutEffect(() => {
    if (problem && session.current?.problem === problem) session.current.problemAt = performance.now();
  }, [problem]);

  const finish = useCallback((now: number) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    const elapsedMs = now - current.startedAt;
    const attempts = current.madeMistake
      ? [...current.attempts, { operation: current.problem.operation, seconds: (now - current.problemAt) / 1000, solved: false, firstTry: false }]
      : current.attempts;
    const result = M.summarize(current.difficulty, current.mode, attempts);
    const best = current.mode === 'speedrun' && current.solved === M.SPEEDRUN_TARGET && M.saveBest(current.difficulty, elapsedMs, gameStore);
    if (best) setPersonalBest(elapsedMs);
    setProblem(null);
    setReport({ result, elapsedMs, personalBest: best });
    if (attempts.length) saveResult(results.mathResult(result, elapsedMs));
  }, [saveResult]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const current = session.current;
      if (!current) return;
      const now = performance.now();
      const elapsed = now - current.startedAt;
      const ms = current.mode === 'sprint' ? M.sprintRemaining(elapsed, current.bonuses) : elapsed;
      setTimeMs(ms);
      setSkipReady(now >= current.skipReadyAt);
      if (current.mode === 'sprint' && ms === 0) finish(now);
    }, 100);
    return () => clearInterval(timer);
  }, [running, finish]);

  const start = () => {
    if (session.current || tutorial.open) return;
    const nextProblem = M.createProblemSource(difficulty);
    const first = nextProblem();
    const now = performance.now();
    session.current = { difficulty, mode, nextProblem, problem: first, startedAt: now, problemAt: now, skipReadyAt: now, input: '', madeMistake: false, attempts: [], solved: 0, streak: 0, bonuses: 0 };
    setReport(null); setProblem(first); setInput(''); setWrong(false); setMessage(''); setStreak(0); setSolved(0); setSkipReady(true);
    setTimeMs(mode === 'sprint' ? M.SPRINT_MS : 0);
  };

  const advance = (current: Session, now: number, correct: boolean) => {
    const firstTry = correct && !current.madeMistake;
    current.attempts.push({ operation: current.problem.operation, seconds: (now - current.problemAt) / 1000, solved: correct, firstTry });
    current.madeMistake = false;
    if (correct) current.solved++;
    current.streak = firstTry ? current.streak + 1 : 0;
    const bonus = current.mode === 'sprint' && M.earnsBonus(current.streak);
    if (bonus) { current.bonuses++; setTimeMs(M.sprintRemaining(now - current.startedAt, current.bonuses)); }
    setSolved(current.solved);
    setStreak(current.streak);
    if (current.mode === 'speedrun' && current.solved === M.SPEEDRUN_TARGET) { finish(now); return; }
    current.problem = current.nextProblem();
    current.problemAt = now;
    current.input = '';
    setProblem(current.problem); setInput(''); setWrong(false);
    setMessage(bonus ? `Correct. +${M.BONUS_MS / 1000}s streak bonus!` : correct ? 'Correct' : 'Skipped');
  };

  const playKey = (key: string) => {
    const current = session.current;
    if (!current) return;
    const now = performance.now();
    if (current.mode === 'sprint' && M.sprintRemaining(now - current.startedAt, current.bonuses) === 0) { finish(now); return; }
    if (key === 'Tab') {
      if (now < current.skipReadyAt) return;
      current.skipReadyAt = now + M.SKIP_COOLDOWN_MS;
      setSkipReady(false);
      advance(current, now, false);
      return;
    }
    const next = M.editAnswer(current.input, key);
    if (next === current.input) return;
    current.input = next;
    const state = M.answerState(next, current.problem.answer);
    if (state === 'correct') { advance(current, now, true); return; }
    if (state === 'wrong') { current.madeMistake = true; current.streak = 0; setStreak(0); }
    setInput(next); setWrong(state === 'wrong');
    setMessage(state === 'wrong' ? 'Try again, or skip this equation.' : '');
  };

  const exit = () => { session.current = null; setProblem(null); setReport(null); };
  const chooseDifficulty = (o: Difficulty) => { setDifficulty(o); setPersonalBest(M.loadBest(o, gameStore)); };
  const clock = mode === 'sprint' ? M.formatClock(Math.ceil(timeMs / 1000) * 1000) : M.formatClock(timeMs, true);
  const progress = streak > 0 && streak % M.BONUS_EVERY === 0 ? M.BONUS_EVERY : streak % M.BONUS_EVERY;

  return (
    <GameScreen title="Mental Math Sprint">
      {!running && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Mental Math Sprint" steps={LESSON} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {problem ? (
        <View style={{ gap: space.md }}>
          <Card style={styles.header}>
            <View>
              <T variant="small">{M.MODE_LABELS[mode]}</T>
              <T variant="label" style={{ color: colors.primary }}>{solved}{mode === 'speedrun' ? ` / ${M.SPEEDRUN_TARGET}` : ''} solved</T>
            </View>
            <T style={styles.timer} accessibilityLabel={`${clock} ${mode === 'sprint' ? 'remaining' : 'elapsed'}`}>{clock}</T>
          </Card>
          <View style={styles.streak}>
            <T variant="small" style={{ fontFamily: fonts.bold, color: colors.primary }}>{streak} in a row</T>
            {mode === 'sprint' && <>
              <View style={styles.bars}>{Array.from({ length: M.BONUS_EVERY }, (_, i) => <View key={i} style={[styles.bar, i < progress && { backgroundColor: colors.ledger }]} />)}</View>
              <T variant="small" style={{ fontSize: 12 }}>+2s every {M.BONUS_EVERY}</T>
            </>}
          </View>
          <View style={[styles.equation, wrong && { borderColor: colors.destructive + '99' }]}>
            <T style={styles.expr} accessibilityLiveRegion="polite">{problem.expression.includes('?') ? problem.expression : `${problem.expression} = ?`}</T>
            <View style={styles.answer} accessibilityLabel="Your answer">
              {input ? <T style={styles.answerText}>{input}</T> : <T variant="small">Your answer</T>}
            </View>
          </View>
          <T variant="small" style={[styles.status, wrong && { color: colors.destructive }]} accessibilityLiveRegion="polite">
            {message || (tutorial.bar.tips ? TIPS[problem.operation] : ' ')}
          </T>
          <View style={styles.pad} accessibilityLabel="Numeric keypad">
            {KEYS.map((k) => (
              <Pressable key={k} onPress={() => playKey(k)} accessibilityRole="button"
                accessibilityLabel={k === 'Backspace' ? 'Delete last digit' : k === '-' ? 'Toggle minus sign' : k}
                style={({ pressed }) => [styles.key, pressed && { backgroundColor: colors.secondary }]}>
                {k === 'Backspace' ? <Delete size={20} color={colors.primary} /> : <T style={styles.keyText}>{k === '-' ? '−' : k}</T>}
              </Pressable>
            ))}
          </View>
          <View style={styles.between}>
            <Button variant="ghost" onPress={exit}>Quit round</Button>
            <Button variant="outline" disabled={!skipReady} onPress={() => playKey('Tab')}>Skip</Button>
          </View>
        </View>
      ) : (
        <Settings>
          <T variant="label" style={{ color: colors.primary }}>Difficulty</T>
          {(Object.keys(M.DIFFICULTIES) as Difficulty[]).map((o) => (
            <Choice key={o} selected={difficulty === o} onPress={() => chooseDifficulty(o)} title={M.DIFFICULTIES[o].label} body={M.DIFFICULTIES[o].description} />
          ))}
          <T variant="label" style={{ color: colors.primary }}>Game mode</T>
          {(['sprint', 'speedrun'] as const).map((o) => (
            <Choice key={o} selected={mode === o} onPress={() => setMode(o)} title={M.MODE_LABELS[o]}
              body={o === 'sprint' ? 'Solve as many as you can.' : personalBest === null ? 'Solve 20 against the clock.' : `Personal best ${M.formatClock(personalBest, true)}`} />
          ))}
          {tutorial.bar.tips && <CoachTip>Start with Easy. Build up your speed once you can answer accurately.</CoachTip>}
          <Button onPress={start}>{`Start ${mode === 'sprint' ? 'Sprint' : 'Speedrun'}`}</Button>
        </Settings>
      )}
      <ResultSheet open={!!report} onClose={exit} title="Mental Math results"
        sub={report ? `${M.DIFFICULTIES[report.result.difficulty].label} · ${M.MODE_LABELS[report.result.mode]}${report.result.mode === 'speedrun' ? ` · ${M.formatClock(report.elapsedMs, true)} · ${report.personalBest ? 'New personal best' : 'Finish time'}` : ''}` : ''}
        metrics={report ? [
          { label: 'Solved', value: String(report.result.solvedCount) },
          { label: 'First-try accuracy', value: pct(report.result.accuracy) },
          { label: 'Average time', value: secs(report.result.avgSecondsPerQuestion) },
        ] : []}>
        {report ? (
          <View style={{ gap: 6 }}>
            <T variant="label" style={{ color: colors.primary }}>Performance by operation</T>
            {M.OPERATIONS.map((op) => {
              const s = report.result.operationBreakdown[op];
              return (
                <View key={op} style={styles.opRow}>
                  <T variant="small" style={{ flex: 1, color: colors.foreground, textTransform: 'capitalize' }}>{op} ({s.attempted})</T>
                  <T variant="small" style={styles.opCell}>{pct(s.accuracy)}</T>
                  <T variant="small" style={styles.opCell}>{secs(s.avgSecondsPerQuestion)}</T>
                </View>
              );
            })}
            <T variant="small" style={{ fontSize: 12 }}>Accuracy counts answers solved without a correction. Skips count as misses and are included in average time.</T>
            <Button variant="outline" onPress={() => { setReport(null); start(); }}>Play again</Button>
          </View>
        ) : null}
      </ResultSheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md },
  timer: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, color: colors.primary, fontVariant: ['tabular-nums'] },
  streak: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bars: { flex: 1, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.secondary },
  equation: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 18, padding: space.lg },
  expr: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 42, color: colors.primary, textAlign: 'center', fontVariant: ['tabular-nums'] },
  answer: { minWidth: 112, alignItems: 'center', backgroundColor: colors.secondary, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 6 },
  answerText: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary, fontVariant: ['tabular-nums'] },
  status: { textAlign: 'center', minHeight: 20 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  key: { width: '31%', flexGrow: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg },
  keyText: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  opRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6 },
  opCell: { width: 72, color: colors.foreground, fontVariant: ['tabular-nums'] },
});
