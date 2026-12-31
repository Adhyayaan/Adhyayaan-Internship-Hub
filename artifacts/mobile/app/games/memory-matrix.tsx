import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Check, Heart, X } from 'lucide-react-native';
import { DIFFICULTIES, matrix as MX, results, type Difficulty } from '../../src/components/games/engines';
import { Choice, CoachTip, GameScreen, GameTutorial, LearnBar, ResultSheet, Settings, type TutorialStep } from '../../src/components/games/Kit';
import { useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';

type Mode = MX.Mode;
type TileState = 'neutral' | 'preview' | 'correct' | 'missed' | 'wrong';
const B = ({ children }: { children: string }) => <T style={{ fontFamily: fonts.bold }}>{children}</T>;
const LESSON: TutorialStep[] = [
  { title: 'Remember the highlighted tiles', body: <T>Watch the grid while the countdown runs. In <B>Classic Pattern</B>, all targets appear together. In <B>Sequence Path</B>, watch the order in which they light up.</T> },
  { title: 'Recall the pattern', body: <T>Tap the remembered tiles after the grid clears. Classic accepts any order. Sequence Path needs the same order as the preview.</T> },
  { title: 'Level up with a perfect recall', body: <T>Remember every tile to move up. A wrong tap or an incomplete answer costs a heart, then you retry the level with a fresh pattern. You start with three hearts.</T> },
];
const FEEDBACK_MS = 1100;
const TILE: Record<TileState, { bg: string; border: string; fg: string }> = {
  neutral: { bg: colors.card, border: colors.border, fg: colors.mutedForeground },
  preview: { bg: '#334155', border: '#334155', fg: colors.white },
  correct: { bg: '#d9ebe2', border: '#659181', fg: '#245746' },
  missed: { bg: '#f9eac4', border: '#bb9145', fg: '#694b16' },
  wrong: { bg: colors.destructive + '1a', border: colors.destructive, fg: colors.destructive },
};

function Countdown({ duration }: { duration: number }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 0, duration, easing: Easing.linear, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [duration, v]);
  return <Animated.View style={[styles.countdown, { width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />;
}

export default function MemoryMatrixScreen() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('memory-matrix');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy'); // the settings are hidden during a round, so this cannot change mid-game
  const { pace, startLevel } = MX.LEVELS[difficulty];
  const [mode, setMode] = useState<Mode>('classic');
  const [session, setSession] = useState<MX.Session | null>(null);
  const [sequenceTile, setSequenceTile] = useState<number | null>(null);
  const [visible, setVisible] = useState(AppState.currentState === 'active');
  const [result, setResult] = useState<MX.GameOver | null>(null);
  const startedAt = useRef(0);

  const dispatch = useCallback((action: MX.Action) => setSession((c) => (c ? MX.updateSession(c, action) : c)), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setVisible(s === 'active'));
    return () => sub.remove();
  }, []);

  const round = session?.round;
  const phase = session?.phase;
  const activeMode = session?.mode;
  useEffect(() => {
    if (!round || phase !== 'memorize' || !activeMode || !visible) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (activeMode === 'sequence') {
      setSequenceTile(round.pattern[0]!);
      const slot = pace * (MX.SEQUENCE_FLASH_MS + MX.SEQUENCE_GAP_MS);
      round.pattern.forEach((tile, i) => {
        if (i > 0) timers.push(setTimeout(() => setSequenceTile(tile), i * slot));
        timers.push(setTimeout(() => setSequenceTile(null), i * slot + pace * MX.SEQUENCE_FLASH_MS));
      });
    }
    timers.push(setTimeout(() => { setSequenceTile(null); dispatch({ type: 'recall', round }); }, MX.previewDuration(activeMode, round.pattern.length, pace)));
    return () => timers.forEach(clearTimeout);
  }, [activeMode, dispatch, pace, phase, round, visible]);

  useEffect(() => {
    if (session?.phase !== 'feedback' || !visible) return;
    const elapsed = performance.now() - startedAt.current;
    const timer = setTimeout(() => {
      if (session.lives > 0) {
        const nextLevel = session.round.level + Number(session.outcome === 'success');
        dispatch({ type: 'next', previous: session.round, round: MX.createRound(nextLevel, session.round) });
        return;
      }
      const summary = MX.summarize(session, elapsed);
      setResult(summary);
      saveResult(results.matrixResult(summary, difficulty));
      setSession(null);
    }, FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [difficulty, dispatch, saveResult, session, visible]);

  const start = () => {
    if (session || tutorial.open) return;
    startedAt.current = performance.now();
    setResult(null); setSequenceTile(null);
    setSession(MX.startSession(mode, MX.createRound(startLevel)));
  };
  const exit = () => { setSession(null); setSequenceTile(null); setResult(null); };

  const preview = phase === 'memorize' && visible && round
    ? activeMode === 'classic' ? round.pattern : sequenceTile === null ? [] : [sequenceTile]
    : [];
  const message = session?.phase === 'memorize'
    ? session.mode === 'classic' ? 'Remember the highlighted tiles.' : 'Remember the tiles in the order they light up.'
    : session?.phase === 'recall'
      ? session.mode === 'classic' ? 'Select all the tiles you saw.' : 'Select the tiles in the order they appeared.'
      : session?.outcome === 'success' ? 'Pattern complete. Next level!'
        : session?.lives === 0 ? 'No hearts left. The missed targets are highlighted.'
          : session?.outcome === 'incomplete' ? 'Some tiles were missing. Try this level again.'
            : 'That tile was incorrect. Try this level again.';

  const minutes = result ? Math.floor(result.duration / 60) : 0;
  return (
    <GameScreen title="Memory Matrix">
      {!session && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Memory Matrix" steps={LESSON} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {session ? (
        <View style={{ gap: space.md }}>
          <Card style={styles.header}>
            <View>
              <T variant="label" style={{ color: colors.primary }}>Level {session.round.level}</T>
              <T variant="small">{session.round.size} × {session.round.size} grid · {session.round.pattern.length} targets</T>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="image" accessibilityLabel={`${session.lives} of ${MX.STARTING_LIVES} hearts remaining`}>
              {Array.from({ length: MX.STARTING_LIVES }, (_, i) => (
                <Heart key={i} size={20} color={i < session.lives ? colors.destructive : colors.mutedForeground + '8c'} fill={i < session.lives ? colors.destructive : 'transparent'} />
              ))}
            </View>
          </Card>
          <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
            <T style={styles.phase}>{session.phase}</T>
            <T variant="label" style={{ color: colors.primary, textAlign: 'center' }}>{message}</T>
            <View style={styles.track}>
              {session.phase === 'memorize' && visible
                ? <Countdown key={`${session.round.level}:${session.attempted}`} duration={MX.previewDuration(session.mode, session.round.pattern.length, pace)} />
                : null}
            </View>
          </View>
          <View style={[styles.board, { padding: session.round.size > 4 ? 8 : 14, gap: session.round.size > 4 ? 6 : 10 }]}
            pointerEvents={session.phase === 'memorize' ? 'none' : 'auto'} accessibilityLabel={`${session.round.size} by ${session.round.size} memory board`}>
            {Array.from({ length: session.round.size }, (_, r) => (
              <View key={r} style={[styles.boardRow, { gap: session.round.size > 4 ? 6 : 10 }]}>
                {Array.from({ length: session.round.size }, (_, c) => {
                  const i = r * session.round.size + c;
                  let state: TileState = 'neutral';
                  if (preview.includes(i)) state = 'preview';
                  else if (session.selected.includes(i)) state = 'correct';
                  else if (session.phase === 'feedback' && i === session.wrongTile) state = 'wrong';
                  else if (session.phase === 'feedback' && session.round.pattern.includes(i)) state = 'missed';
                  const t = TILE[state];
                  const detail = state === 'correct' ? ', remembered' : state === 'missed' ? ', missed target' : state === 'wrong' ? ', incorrect selection' : '';
                  return (
                    <Pressable key={i} disabled={session.phase !== 'recall'} onPress={() => dispatch({ type: 'tile', tile: i })}
                      accessibilityRole="button" accessibilityLabel={`Row ${r + 1}, column ${c + 1}${detail}`}
                      style={[styles.tile, { backgroundColor: t.bg, borderColor: t.border }, state === 'preview' && { transform: [{ scale: 0.95 }] }]}>
                      {state === 'correct' ? <Check size={22} color={t.fg} /> : state === 'wrong' ? <X size={22} color={t.fg} />
                        : state === 'preview' || state === 'missed' ? <View style={[styles.dot, { backgroundColor: t.fg }]} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
          <View style={styles.actions}>
            <T variant="small" style={{ fontVariant: ['tabular-nums'] }}>{session.selected.length} / {session.round.pattern.length} remembered</T>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button variant="ghost" onPress={exit}>Quit</Button>
              <Button disabled={session.phase !== 'recall'} onPress={() => dispatch({ type: 'check' })}>Check pattern</Button>
            </View>
          </View>
          {tutorial.bar.tips && session.phase === 'recall' && (
            <CoachTip>{session.mode === 'classic'
              ? 'Picture the pattern row by row, or look for a shape the tiles made together.'
              : 'Picture the path from the first flash to the last. Start where the path began.'}</CoachTip>
          )}
        </View>
      ) : (
        <Settings>
          <T variant="label" style={{ color: colors.primary }}>Difficulty</T>
          {DIFFICULTIES.map((o) => (
            <Choice key={o.id} selected={difficulty === o.id} onPress={() => setDifficulty(o.id)} title={o.label} body={MX.LEVELS[o.id].detail} />
          ))}
          <T variant="label" style={{ color: colors.primary }}>Game mode</T>
          {(['classic', 'sequence'] as const).map((o) => (
            <Choice key={o} selected={mode === o} onPress={() => setMode(o)} title={MX.MODE_LABELS[o]}
              body={o === 'classic' ? 'Remember which tiles lit up.' : 'Remember the order of the flashes.'} />
          ))}
          {tutorial.bar.tips && <CoachTip>Start with Classic to learn the grid before trying Sequence Path.</CoachTip>}
          <Button onPress={start}>{`Start ${MX.MODE_LABELS[mode]}`}</Button>
        </Settings>
      )}
      <ResultSheet open={!!result} onClose={exit} title="Memory Matrix results"
        sub={result ? `${MX.MODE_LABELS[result.mode]}. Accuracy is the share of patterns you recalled completely.` : ''}
        metrics={result ? [
          { label: 'Highest level', value: String(result.maxLevel) },
          { label: 'Most tiles remembered', value: String(result.maxTiles) },
          { label: 'Pattern accuracy', value: `${result.accuracy}%` },
          { label: 'Session time', value: `${minutes}:${String(result.duration % 60).padStart(2, '0')}` },
        ] : []}>
        <Button variant="outline" onPress={() => { setResult(null); start(); }}>Play again</Button>
      </ResultSheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md },
  phase: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.mutedForeground, textAlign: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.secondary },
  countdown: { height: '100%', borderRadius: 3, backgroundColor: colors.primary + 'a6' },
  board: { width: '100%', aspectRatio: 1, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.secondary + '73' },
  boardRow: { flex: 1, flexDirection: 'row' },
  tile: { flex: 1, borderWidth: 2, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  dot: { width: '25%', aspectRatio: 1, borderRadius: 999 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
