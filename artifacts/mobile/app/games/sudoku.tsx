import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Clock3, Eraser, Lightbulb, Pause, PencilLine, Play, Plus, Redo2, RotateCcw, Settings2, Undo2, XCircle } from 'lucide-react-native';
import { results, sudoku as E, sudokuGame as G } from '../../src/components/games/engines';
import { GameScreen, GameTutorial, LearnBar, Sheet, type TutorialStep } from '../../src/components/games/Kit';
import { gameStore, useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';

type Level = E.Level;
type GameState = G.GameState;
const B = ({ children }: { children: string }) => <T style={{ fontFamily: fonts.bold }}>{children}</T>;
const STEPS: TutorialStep[] = [
  { title: 'Fill the empty squares', body: <T>Use the digits <B>1 to 9</B> once in every row, every column, and every outlined 3 × 3 box. The printed numbers are your clues and stay in place.</T> },
  { title: 'Look for a square with one option', body: <T>If a row already contains <B>1, 2, 3, 4, 6, 7, 8 and 9</B>, its empty square must be <B>5</B>. Check its column and box too. Tap the square, then tap the number.</T> },
  { title: 'Use Notes and Hint when stuck', body: <T><B>Notes</B> lets you pencil in possible digits. <B>Hint</B> fills one square and explains the choice. Try an Easy puzzle first and scan rows or boxes that are nearly full.</T> },
];
const NOTE_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const line = colors.primary + '29';
const boxLine = colors.primary + 'bf';

type CellView = { index: number; value: number; notes: number; given: boolean; hinted: boolean; wrong: boolean; selected: boolean; peer: boolean; same: boolean; noteMatch: number; hidden: boolean };

function describe(c: CellView) {
  const where = `Row ${Math.floor(c.index / 9) + 1}, column ${(c.index % 9) + 1}`;
  if (c.hidden) return `${where}, hidden while paused`;
  if (c.value) return `${where}, ${c.value}${c.given ? ', given' : c.hinted ? ', from a hint' : c.wrong ? ', incorrect' : ''}`;
  const notes = NOTE_DIGITS.filter((d) => c.notes & (1 << d));
  return `${where}, empty${notes.length ? `, notes ${notes.join(' ')}` : ''}`;
}

const Cell = memo(function Cell({ cell, onSelect }: { cell: CellView; onSelect: (i: number) => void }) {
  const r = Math.floor(cell.index / 9), c = cell.index % 9;
  const bg = cell.selected ? colors.turmeric + '73' : cell.wrong && !cell.hidden ? colors.destructive + '1a'
    : cell.same && !cell.hidden ? colors.primary + '26' : cell.peer ? colors.primary + '0f' : 'transparent';
  const fg = cell.wrong ? colors.destructive : cell.given ? colors.primary : colors.ledger;
  return (
    <Pressable onPress={() => onSelect(cell.index)} accessibilityRole="button" accessibilityLabel={describe(cell)} accessibilityState={{ selected: cell.selected }}
      style={[styles.cell, { backgroundColor: bg },
        c < 8 && { borderRightWidth: c % 3 === 2 ? 2 : 1, borderRightColor: c % 3 === 2 ? boxLine : line },
        r < 8 && { borderBottomWidth: r % 3 === 2 ? 2 : 1, borderBottomColor: r % 3 === 2 ? boxLine : line }]}>
      {cell.hidden ? null : cell.value ? (
        <T style={[styles.value, { color: fg, fontFamily: cell.given || cell.hinted ? fonts.bold : fonts.regular }]}>{cell.value}</T>
      ) : cell.notes ? (
        <View style={styles.notes}>
          {NOTE_DIGITS.map((d) => {
            const on = !!(cell.notes & (1 << d));
            const match = on && cell.noteMatch === d;
            return <T key={d} style={[styles.note, match && styles.noteMatch]}>{on ? d : ''}</T>;
          })}
        </View>
      ) : null}
      {cell.hinted && !cell.hidden ? <View style={styles.hintDot} /> : null}
    </Pressable>
  );
});

export default function SudokuScreen() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('sudoku');
  const [prefs, setPrefs] = useState(() => G.loadPrefs(gameStore));
  useEffect(() => { G.savePrefs(prefs, gameStore); }, [prefs]);
  const [game, setGame] = useState<GameState | null>(() => G.loadGame(gameStore));
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState(() => (game ? 'Welcome back. Your puzzle is where you left it.' : ''));
  const [summary, setSummary] = useState<G.GameOverReport | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // shortcut: puzzles are made on the JS thread (up to the engine's 2.5 s budget), so the screen waits on a spinner; move to a worklet if it feels slow on low-end phones.
  const start = useCallback((level: Level, mode: G.MistakeMode) => {
    setGame(null);
    setTimeout(() => {
      setGame(G.newGame(level, mode));
      setPrefs({ level, mode });
      setSelected(null); setNotesMode(false); setPaused(false); setSummary(null);
      setMessage(`New ${G.LEVELS.find((l) => l.id === level)?.label} puzzle. Select a square, then pick a number.`);
    }, 30);
  }, []);
  useEffect(() => { if (!game) start(prefs.level, prefs.mode); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Timer: elapsed time is kept in the state; `startedAt` marks the running stretch. */
  const gameRef = useRef(game);
  gameRef.current = game;
  const running = !!game && game.status === 'playing' && !paused && !tutorial.open && !settingsOpen;
  const startedAt = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(tick);
      const ran = startedAt.current !== null ? Date.now() - startedAt.current : 0;
      startedAt.current = null;
      if (gameRef.current) gameRef.current = { ...gameRef.current, elapsedMs: gameRef.current.elapsedMs + ran };
      setGame((g) => (g ? { ...g, elapsedMs: g.elapsedMs + ran } : g));
    };
  }, [running]);
  const shownMs = game ? game.elapsedMs + (running && startedAt.current !== null ? now - startedAt.current : 0) : 0;

  // Pause when the app goes to the background, so time away does not count.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') setPaused(true); });
    return () => sub.remove();
  }, []);

  /* Saving: after every change, every 5 s, and on leaving. */
  const save = useCallback(() => {
    const g = gameRef.current;
    if (g) G.saveGame({ ...g, elapsedMs: g.elapsedMs + (startedAt.current !== null ? Date.now() - startedAt.current : 0) }, gameStore);
  }, []);
  useEffect(() => { save(); }, [game, save]);
  useEffect(() => {
    const id = setInterval(save, 5000);
    return () => { clearInterval(id); save(); };
  }, [save]);

  /* Game over */
  const reported = useRef<number[] | null>(null);
  useEffect(() => {
    if (!game || tutorial.open || game.status === 'playing' || reported.current === game.puzzle) return;
    reported.current = game.puzzle;
    const r = G.report({ ...game, elapsedMs: gameRef.current?.elapsedMs ?? game.elapsedMs });
    setSummary(r);
    saveResult(results.sudokuResult(r));
    setSelected(null);
  }, [game, saveResult, tutorial.open]);

  const values = game?.board.values ?? [];
  const clash = useMemo(() => G.conflicts(values), [values]);
  const selValue = selected !== null ? values[selected] ?? 0 : 0;
  const cells: CellView[] = useMemo(() => (game ? values.map((v, i) => ({
    index: i, value: v, notes: game.board.notes[i]!, given: game.puzzle[i] !== 0, hinted: game.hinted.includes(i),
    wrong: G.isWrong(game, i) || (v !== 0 && game.puzzle[i] === 0 && clash.has(i)),
    selected: selected === i, peer: selected !== null && selected !== i && G.sameHouse(selected, i), same: selValue !== 0 && v === selValue && selected !== i,
    noteMatch: selValue, hidden: paused,
  })) : []), [game, values, clash, selected, selValue, paused]);
  const selectedOptions = useMemo(() => {
    if (!tutorial.bar.tips || selected === null || values[selected] !== 0) return null;
    const allowed = E.candidates(values)[selected]!;
    return NOTE_DIGITS.filter((d) => allowed & E.bit(d));
  }, [selected, tutorial.bar.tips, values]);
  const onSelect = useCallback((i: number) => { if (!paused) setSelected(i); }, [paused]);

  if (!game) {
    return (
      <GameScreen title="Sudoku">
        <View style={styles.making}><ActivityIndicator color={colors.primary} /><T variant="muted">Making a fresh puzzle…</T></View>
      </GameScreen>
    );
  }

  const act = (fn: (g: GameState) => GameState) => setGame((g) => (g ? fn(g) : g));
  const enter = (d: number) => {
    if (selected === null || paused || game.status !== 'playing') return;
    if (G.isLocked(game, selected)) { setMessage('That square is part of the puzzle and cannot change.'); return; }
    if (notesMode && !game.board.values[selected]) { act((g) => G.toggleNote(g, selected, d)); return; }
    const next = G.place(game, selected, d);
    if (next === game) return;
    setGame(next);
    if (next.mistakes > game.mistakes) {
      setMessage(next.status === 'lost' ? 'Third mistake.' : `${d} does not belong there.${game.mode === 'limit' ? ` Mistake ${next.mistakes} of ${G.MISTAKE_LIMIT}.` : ''}`);
    } else setMessage('');
  };
  const eraseSelected = () => { if (selected !== null && !paused) act((g) => G.erase(g, selected)); };
  const hint = () => {
    if (paused) return;
    const { state, hint: h } = G.takeHint(game, selected);
    if (!h) return;
    setGame(state);
    setSelected(h.cell);
    setMessage(`Hint for row ${Math.floor(h.cell / 9) + 1}, column ${(h.cell % 9) + 1}: ${h.digit}. ${h.reason}`);
  };
  const requestNew = (level: Level) => {
    const progress = game.status === 'playing' && (game.past.length > 0 || game.hints > 0 || game.elapsedMs > 30_000);
    const label = G.LEVELS.find((l) => l.id === level)?.label;
    if (!progress) { start(level, prefs.mode); return; }
    Alert.alert(`Start a new ${label} puzzle?`, 'Your current puzzle will be lost.', [
      { text: 'Keep playing', style: 'cancel' },
      { text: 'New puzzle', style: 'destructive', onPress: () => start(level, prefs.mode) },
    ]);
  };
  const setMode = (limit: boolean) => {
    const mode: G.MistakeMode = limit ? 'limit' : 'zen';
    setPrefs((p) => ({ ...p, mode }));
    act((g) => (g.status === 'playing' && (mode === 'zen' || g.mistakes < G.MISTAKE_LIMIT) ? { ...g, mode } : g));
  };

  const left = G.remaining(game);
  const playing = game.status === 'playing';
  const levelLabel = G.LEVELS.find((l) => l.id === game.level)?.label ?? game.level;
  const canErase = selected !== null && !G.isLocked(game, selected) && (values[selected] !== 0 || game.board.notes[selected] !== 0);
  const hintsLeft = G.HINT_LIMIT - game.hints;
  const tip = selectedOptions?.length === 0 ? 'This square has no available digits. Check nearby entries for a mistake.'
    : selectedOptions?.length === 1 ? `Only ${selectedOptions[0]} is available in this square. Check its row, column and box to see why.`
      : selectedOptions ? `The row, column and box leave these possibilities: ${selectedOptions.join(', ')}. Use Notes to keep track while you look for another clue.`
        : 'Look for a row, column or box with just one empty square. Select a blank square to see which digits are still possible.';
  const off = !playing || paused;
  const actions = [
    { id: 'undo', label: 'Undo', icon: Undo2, onPress: () => act(G.undo), disabled: !(game.past.length > 0 && playing) },
    { id: 'redo', label: 'Redo', icon: Redo2, onPress: () => act(G.redo), disabled: !(game.future.length > 0 && playing) },
    { id: 'erase', label: 'Erase', icon: Eraser, onPress: eraseSelected, disabled: !(canErase && playing) },
    { id: 'notes', label: 'Notes', icon: PencilLine, onPress: () => setNotesMode((m) => !m), pressed: notesMode, badge: notesMode ? 'On' : 'Off' },
    { id: 'hint', label: 'Hint', icon: Lightbulb, onPress: hint, disabled: hintsLeft === 0, badge: String(hintsLeft) },
  ];

  return (
    <GameScreen title="Sudoku">
      <LearnBar {...tutorial.bar} />
      <GameTutorial title="Learn Sudoku" steps={STEPS} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
      <Card style={styles.bar}>
        <View style={{ flex: 1 }}>
          <T style={styles.levelText}>{levelLabel}</T>
          <T style={styles.time} accessibilityLabel={`Time ${G.formatTime(shownMs)}`}>{G.formatTime(shownMs)}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="small" style={game.mode === 'limit' && game.mistakes >= G.MISTAKE_LIMIT - 1 && playing ? { color: colors.destructive, fontFamily: fonts.bold } : { color: colors.foreground }}>
            Mistakes {game.mistakes}{game.mode === 'limit' ? `/${G.MISTAKE_LIMIT}` : ''}
          </T>
          <T variant="small">Hints {hintsLeft} left</T>
        </View>
        <Button variant="outline" size="icon" icon={paused ? Play : Pause} label={paused ? 'Resume' : 'Pause'} disabled={!playing} onPress={() => setPaused((p) => !p)} style={styles.round} />
        <Button variant="outline" size="icon" icon={Settings2} label="Puzzle settings" onPress={() => setSettingsOpen(true)} style={styles.round} />
      </Card>

      <View>
        <View style={styles.grid} accessibilityLabel="Sudoku grid">
          {Array.from({ length: 9 }, (_, r) => (
            <View key={r} style={styles.row}>{cells.slice(r * 9, r * 9 + 9).map((c) => <Cell key={c.index} cell={c} onSelect={onSelect} />)}</View>
          ))}
        </View>
        {paused ? (
          <View style={styles.cover}>
            <T variant="h2">Paused</T>
            <T variant="small">The grid is hidden and the timer has stopped.</T>
            <Button icon={Play} onPress={() => setPaused(false)} style={{ borderRadius: radius.full }}>Resume</Button>
          </View>
        ) : null}
      </View>

      <T variant="small" style={styles.message} accessibilityLiveRegion="polite">
        {message || (notesMode ? 'Notes mode is on.' : tutorial.bar.tips && playing && !paused ? tip : 'Select a square, then pick a number.')}
      </T>

      <View style={styles.actions} accessibilityLabel="Sudoku tools">
        {actions.map((a) => {
          const Icon = a.icon;
          const fg = a.pressed ? colors.primaryForeground : colors.foreground;
          return (
            <Pressable key={a.id} onPress={a.onPress} disabled={off || a.disabled} accessibilityRole="button" accessibilityState={{ disabled: off || !!a.disabled, selected: a.pressed }}
              accessibilityLabel={a.id === 'hint' ? `Hint, ${hintsLeft} left` : a.id === 'notes' ? `Notes mode ${notesMode ? 'on' : 'off'}` : a.label}
              style={[styles.action, a.pressed && styles.actionOn, (off || a.disabled) && { opacity: 0.4 }]}>
              <View>
                <Icon size={20} color={fg} />
                {a.badge ? <View style={[styles.badge, a.pressed && { backgroundColor: colors.turmeric }]}><T style={[styles.badgeText, a.pressed && { color: colors.primary }]}>{a.badge}</T></View> : null}
              </View>
              <T style={[styles.actionText, { color: fg }]}>{a.label}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.pad} accessibilityLabel={notesMode ? 'Write a note' : 'Place a number'}>
        {NOTE_DIGITS.map((d) => {
          const done = left[d] === 0;
          return (
            <Pressable key={d} onPress={() => enter(d)} disabled={off || done} accessibilityRole="button"
              accessibilityLabel={done ? `${d}, all placed` : `${notesMode ? 'Note' : 'Place'} ${d}, ${left[d]} left`}
              style={({ pressed }) => [styles.digit, pressed && { backgroundColor: colors.secondary }, (off || done) && { opacity: 0.35 }]}>
              <T style={[styles.digitN, notesMode && { fontSize: 16, color: colors.mutedForeground }]}>{d}</T>
              <T style={styles.digitLeft}>{done ? '✓' : left[d]}</T>
            </Pressable>
          );
        })}
      </View>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <T variant="h2">Puzzle settings</T>
        <T variant="small">Choose a difficulty or change the mistake limit.</T>
        <T style={styles.levelText}>Difficulty</T>
        <View style={styles.levels}>
          {G.LEVELS.map((l) => {
            const on = game.level === l.id;
            return (
              <Pressable key={l.id} accessibilityRole="radio" accessibilityState={{ selected: on }}
                onPress={() => { setSettingsOpen(false); if (l.id !== game.level || game.status !== 'playing') requestNew(l.id); }}
                style={[styles.levelBtn, on && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                <T variant="label" style={{ color: on ? colors.primaryForeground : colors.foreground }}>{l.label}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.limit}>
          <View style={{ flex: 1 }}>
            <T variant="label">Mistake limit</T>
            <T variant="small">{game.mode === 'limit' ? `The game ends after ${G.MISTAKE_LIMIT} mistakes` : 'Zen mode: mistakes are shown but never end the game'}</T>
          </View>
          <Switch value={game.mode === 'limit'} onValueChange={setMode} disabled={!playing || (game.mode === 'zen' && game.mistakes >= G.MISTAKE_LIMIT)}
            accessibilityLabel="Mistake limit" trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white} />
        </View>
        <Button variant="outline" icon={Plus} onPress={() => { setSettingsOpen(false); requestNew(game.level); }}>New puzzle</Button>
        <Button variant="ghost" onPress={() => setSettingsOpen(false)}>Close</Button>
      </Sheet>

      <Sheet open={!!summary} onClose={() => setSummary(null)}>
        {summary ? <>
          <T variant="kicker" style={{ textAlign: 'center' }}>{levelLabel} puzzle</T>
          <T variant="title" style={{ textAlign: 'center', fontSize: 28 }}>{summary.completed ? 'Puzzle solved' : 'Out of mistakes'}</T>
          <T variant="small" style={{ textAlign: 'center' }}>
            {summary.completed
              ? summary.hintsUsed || summary.mistakes ? 'Every square is filled in correctly.' : 'Every square correct, with no mistakes and no hints.'
              : `That was mistake number ${G.MISTAKE_LIMIT}, so this game is over. Zen mode lets you keep going after mistakes.`}
          </T>
          <View style={styles.stats}>
            {[
              { icon: Clock3, label: 'Time', value: G.formatTime(summary.timeElapsed * 1000) },
              { icon: XCircle, label: 'Mistakes', value: game.mode === 'limit' ? `${summary.mistakes} of ${G.MISTAKE_LIMIT}` : String(summary.mistakes) },
              { icon: Lightbulb, label: 'Hints', value: String(summary.hintsUsed) },
            ].map((s) => (
              <View key={s.label} style={styles.stat}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><s.icon size={13} color={colors.mutedForeground} /><T variant="small" style={{ fontSize: 12 }}>{s.label}</T></View>
                <T variant="label">{s.value}</T>
              </View>
            ))}
          </View>
          <Button icon={RotateCcw} onPress={() => start(game.level, game.mode)}>{`New ${levelLabel} puzzle`}</Button>
          <Button variant="ghost" onPress={() => setSummary(null)}>Look at the grid</Button>
        </> : null}
      </Sheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  making: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl * 2 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  levelText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.mutedForeground },
  time: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.primary, fontVariant: ['tabular-nums'] },
  round: { borderRadius: radius.full },
  grid: { width: '100%', aspectRatio: 1, borderWidth: 2, borderColor: colors.primary, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.card },
  row: { flex: 1, flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 22, lineHeight: 26 },
  notes: { width: '100%', height: '100%', flexDirection: 'row', flexWrap: 'wrap', padding: 1 },
  note: { width: '33.33%', height: '33.33%', fontSize: 9, lineHeight: 12, textAlign: 'center', color: colors.mutedForeground },
  noteMatch: { backgroundColor: colors.primary, color: colors.primaryForeground, fontFamily: fonts.bold, borderRadius: 3, overflow: 'hidden' },
  hintDot: { position: 'absolute', right: '10%', top: '10%', width: '12%', height: '12%', borderRadius: 99, backgroundColor: colors.turmeric },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.sm, backgroundColor: colors.card + 'f2', borderRadius: 10, padding: space.lg },
  message: { textAlign: 'center', minHeight: 40, color: colors.foreground },
  actions: { flexDirection: 'row', gap: 6 },
  action: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg },
  actionOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionText: { fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  badge: { position: 'absolute', top: -6, right: -14, minWidth: 18, paddingHorizontal: 3, borderRadius: 9, backgroundColor: colors.secondary },
  badgeText: { fontSize: 9, lineHeight: 13, textAlign: 'center', fontFamily: fonts.bold, color: colors.foreground },
  pad: { flexDirection: 'row', gap: 4 },
  digit: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.md },
  digitN: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 26, color: colors.primary },
  digitLeft: { fontSize: 10, lineHeight: 13, color: colors.mutedForeground },
  levels: { flexDirection: 'row', gap: 6 },
  levelBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg },
  limit: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingVertical: space.md },
});
