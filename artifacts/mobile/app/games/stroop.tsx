import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DIFFICULTIES, results, stroop, type Difficulty } from '../../src/components/games/engines';
import { Choice, CoachTip, GameScreen, GameTutorial, LearnBar, ResultSheet, Settings, type TutorialStep } from '../../src/components/games/Kit';
import { useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';

type Mode = stroop.Mode;
type Trial = stroop.Trial;
type Report = ReturnType<typeof stroop.summarize> & { answered: number; elapsedMs: number };

const B = ({ children, color }: { children: string; color?: string }) => <T style={{ fontFamily: fonts.bold, color }}>{children}</T>;
const LESSON: TutorialStep[] = [
  { title: 'Choose the ink color', body: <T>If you see <B color="#1745ad">RED</B> printed in blue, choose <B>Blue</B>. If the word and ink match, choose their shared color.</T> },
  { title: 'Answer with a tap', body: <T>Tap a labeled color. Correct answers build your streak. Each mistake costs one second.</T> },
  { title: 'Watch for the rule switch', body: <T>On <B>Hard</B>, the badge sometimes says <B>Tap word meaning</B>. Then <B color="#1745ad">RED</B> printed in blue means choose <B>Red</B>.</T> },
];
const FEEDBACK_MS = 260;
type Session = { difficulty: Difficulty; mode: Mode; startedAt: number; shownAt: number | null; nextTrial: () => Trial; answers: stroop.Answer[]; errors: number; streak: number };
const timeLabel = (ms: number | null) => (ms === null ? '—' : `${ms} ms`);

export default function StroopScreen() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('stroop');
  const [mode, setMode] = useState<Mode>('blitz');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [trial, setTrial] = useState<Trial | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [seconds, setSeconds] = useState(60);
  const [answered, setAnswered] = useState(0);
  const [streak, setStreak] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const session = useRef<Session | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = trial !== null;

  useLayoutEffect(() => { if (trial && session.current) session.current.shownAt = performance.now(); }, [trial]);
  useEffect(() => () => clearTimeout(feedbackTimer.current), []);

  const finish = useCallback((now: number) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    clearTimeout(feedbackTimer.current);
    const summary = stroop.summarize(current.mode, current.answers);
    setTrial(null);
    setFeedback(null);
    setReport({ ...summary, answered: current.answers.length, elapsedMs: stroop.clockMs('precision', now - current.startedAt, current.errors) });
    if (current.answers.length) saveResult(results.stroopResult(summary.result, current.difficulty, now - current.startedAt));
  }, [saveResult]);

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => {
      const current = session.current;
      if (!current) return;
      const now = performance.now();
      const ms = stroop.clockMs(current.mode, now - current.startedAt, current.errors);
      setSeconds(current.mode === 'blitz' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
      if (current.mode === 'blitz' && ms === 0) finish(now);
    }, 100);
    return () => clearInterval(tick);
  }, [finish, running]);

  const start = () => {
    if (session.current || tutorial.open) return;
    const nextTrial = stroop.createTrialSource(difficulty);
    session.current = { difficulty, mode, startedAt: performance.now(), shownAt: null, nextTrial, answers: [], errors: 0, streak: 0 };
    setReport(null); setAnswered(0); setStreak(0); setFeedback(null);
    setSeconds(mode === 'blitz' ? stroop.BLITZ_MS / 1000 : 0);
    setTrial(nextTrial());
  };

  const answer = (color: stroop.Color) => {
    const current = session.current;
    if (!trial || !current || current.shownAt === null) return;
    const now = performance.now();
    const elapsed = now - current.startedAt;
    if (current.mode === 'blitz' && stroop.clockMs(current.mode, elapsed, current.errors) === 0) { finish(now); return; }
    const correct = color === stroop.answerColor(trial);
    current.answers.push({ correct, congruent: trial.congruent, reactionMs: now - current.shownAt });
    current.shownAt = null;
    current.streak = correct ? current.streak + 1 : 0;
    if (!correct) current.errors++;
    const ms = stroop.clockMs(current.mode, elapsed, current.errors);
    setSeconds(current.mode === 'blitz' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
    setStreak(current.streak);
    setAnswered(current.answers.length);
    if (current.mode === 'blitz' ? ms === 0 : current.answers.length === stroop.PRECISION_TRIALS) { finish(now); return; }
    setFeedback(correct ? 'correct' : 'wrong');
    feedbackTimer.current = setTimeout(() => {
      if (session.current !== current) return;
      setFeedback(null);
      setTrial(current.nextTrial());
    }, FEEDBACK_MS);
  };

  const endRound = () => { session.current = null; clearTimeout(feedbackTimer.current); setTrial(null); setFeedback(null); };
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const ink = trial ? stroop.COLORS.find((c) => c.id === trial.ink)! : null;

  return (
    <GameScreen title="Stroop Color-Word">
      {!running && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Stroop" steps={LESSON} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {trial && ink ? (
        <View style={{ gap: space.md }}>
          <Card style={styles.header}>
            <View>
              <T variant="small">{stroop.MODE_LABELS[mode]}</T>
              <T variant="label" style={{ color: colors.primary }}>{mode === 'precision' ? `${answered} / ${stroop.PRECISION_TRIALS} answered` : `${answered} answered`}</T>
            </View>
            <View style={styles.badge}><T variant="small" style={{ color: colors.primary, fontFamily: fonts.bold }}>{streak} streak · ×{stroop.multiplier(streak)}</T></View>
            <T style={styles.timer} accessibilityLabel={`${time} ${mode === 'blitz' ? 'remaining' : 'elapsed'}`}>{time}</T>
          </Card>
          <View style={[styles.rule, trial.rule === 'word' && styles.ruleWord]} accessibilityLiveRegion="polite">
            <T style={[styles.ruleText, trial.rule === 'word' && { color: colors.accent }]}>{stroop.RULE_LABELS[trial.rule]}</T>
          </View>
          <View style={[styles.stimulus, feedback === 'correct' && { borderColor: colors.ledger }, feedback === 'wrong' && { borderColor: colors.destructive }]}>
            <T style={[styles.word, { color: ink.ink }]}>{trial.word.toUpperCase()}</T>
          </View>
          <View style={styles.pad} accessibilityLabel="Color responses">
            {stroop.COLORS.map((c) => (
              <Pressable key={c.id} onPress={() => { if (feedback === null) answer(c.id); }} accessibilityRole="button" accessibilityLabel={c.label}
                style={({ pressed }) => [styles.padBtn, pressed && { backgroundColor: colors.secondary }]}>
                <View style={[styles.swatch, { backgroundColor: c.ink }]} />
                <T variant="label">{c.label}</T>
              </Pressable>
            ))}
          </View>
          <T variant="small" style={[styles.status, feedback === 'wrong' && { color: colors.destructive }]} accessibilityLiveRegion="polite">
            {feedback === 'wrong' ? `Wrong color. ${mode === 'blitz' ? '1 second lost.' : '1 second added.'}`
              : feedback === 'correct' ? 'Correct' : tutorial.bar.tips ? (trial.rule === 'ink' ? 'Look at the color of the letters.' : 'Choose the color that the word names.') : ' '}
          </T>
          <Button variant="ghost" onPress={endRound} style={{ alignSelf: 'flex-start' }}>Quit round</Button>
        </View>
      ) : (
        <Settings>
          <T variant="label" style={{ color: colors.primary }}>Difficulty</T>
          {DIFFICULTIES.map((o) => (
            <Choice key={o.id} selected={difficulty === o.id} onPress={() => setDifficulty(o.id)} title={o.label} body={stroop.LEVEL_DETAILS[o.id]} />
          ))}
          <T variant="label" style={{ color: colors.primary }}>Game mode</T>
          {(['blitz', 'precision'] as const).map((o) => (
            <Choice key={o} selected={mode === o} onPress={() => setMode(o)} title={stroop.MODE_LABELS[o]}
              body={o === 'blitz' ? 'Answer as many as you can before time runs out.' : 'Answer all 30 with as few mistakes as possible.'} />
          ))}
          {tutorial.bar.tips && <CoachTip>For your first round, try Precision on Easy.</CoachTip>}
          <Button onPress={start}>{`Start ${mode === 'blitz' ? 'Blitz' : 'Precision'}`}</Button>
        </Settings>
      )}
      <ResultSheet open={!!report} onClose={() => setReport(null)} title="Stroop results"
        sub={report ? `${stroop.MODE_LABELS[report.result.mode]} · ${report.answered} answered${report.result.mode === 'precision' ? ` · ${(report.elapsedMs / 1000).toFixed(1)}s including penalties` : ''}` : ''}
        metrics={report ? [
          { label: 'Score', value: String(report.result.score) },
          { label: 'Accuracy', value: `${report.result.accuracy}% (${report.correct}/${report.answered})` },
          { label: 'Best streak', value: String(report.result.bestStreak) },
          { label: 'Average reaction', value: timeLabel(report.result.avgReactionMs) },
          { label: 'Congruent trials', value: timeLabel(report.congruentMs) },
          { label: 'Incongruent trials', value: timeLabel(report.incongruentMs) },
        ] : []}>
        {report ? (
          <View style={styles.interference}>
            <T variant="label" style={{ color: colors.primary }}>Stroop interference</T>
            <T style={styles.interVal}>{timeLabel(report.result.interferenceMs)}</T>
            <T variant="small">{report.result.interferenceMs === null
              ? 'Answer both trial types correctly to measure interference.'
              : 'Average reaction time on conflicting trials minus matching trials. Reaction times use correct answers.'}</T>
          </View>
        ) : null}
      </ResultSheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, padding: space.md },
  badge: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.card },
  timer: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, color: colors.primary, fontVariant: ['tabular-nums'] },
  rule: { alignSelf: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 16, paddingVertical: 6 },
  ruleWord: { borderColor: colors.accent + '66', backgroundColor: colors.accent + '1a' },
  ruleText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.primary },
  stimulus: { minHeight: 150, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 2, borderColor: '#e2e8f0', backgroundColor: colors.white, padding: space.xl },
  word: { fontFamily: fonts.black, fontSize: 52, lineHeight: 60, letterSpacing: -1 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  padBtn: { width: '48%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14 },
  swatch: { height: 16, width: 16, borderRadius: 3 },
  status: { textAlign: 'center', minHeight: 20 },
  interference: { backgroundColor: colors.secondary, borderRadius: radius.md, padding: space.md, gap: 4 },
  interVal: { fontFamily: fonts.bold, fontSize: 18, color: colors.primary },
});
