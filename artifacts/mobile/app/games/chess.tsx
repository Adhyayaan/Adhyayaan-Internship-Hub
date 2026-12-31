import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { FlagTriangleRight, Handshake, Lightbulb, ListOrdered, Plus, Repeat2, Settings2, Share2, Timer, Undo2 } from 'lucide-react-native';
import { chessCoach, chessEngine, chessGame as CG, results } from '../../src/components/games/engines';
import { ChessBoard, MiniBoard, PlayerCard } from '../../src/components/games/ChessBoard';
import { CoachTip, GameScreen, GameTutorial, LearnBar, Segmented, Sheet, type TutorialStep } from '../../src/components/games/Kit';
import { Piece } from '../../src/components/games/Piece';
import { gameStore, useGameTutorial, useSaveResult } from '../../src/components/games/store';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { T } from '../../src/ui/Text';

type Game = { mode: CG.Setup['mode']; level: CG.Level; player: Color; timeMs: number };
type AiMove = { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const AI_MIN_DELAY = 350;
// shortcut: the search runs on the JS thread (no Web Worker in React Native), so its time budget is capped well below the web's to keep taps responsive; move it to a worklet thread if Hard feels weak.
const MOBILE_CAP_MS: Record<CG.Level, number> = { easy: 800, medium: 1500, hard: 2500 };

const B = ({ children }: { children: ReactNode }) => <T style={{ fontFamily: fonts.bold }}>{children}</T>;
const P = ({ children }: { children: ReactNode }) => <T>{children}</T>;
const List = ({ items, ordered }: { items: ReactNode[]; ordered?: boolean }) => (
  <View style={{ gap: 4 }}>{items.map((it, i) => <View key={i} style={{ flexDirection: 'row', gap: 8 }}><T>{ordered ? `${i + 1}.` : '•'}</T><T style={{ flex: 1 }}>{it}</T></View>)}</View>
);
const STEPS: TutorialStep[] = [
  { title: 'The goal', visual: <MiniBoard fen="R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1" check="g8" />,
    body: <><P>Two players take turns; White moves first. You win by <B>checkmate</B>: attacking the other king so it has no way to escape.</P><P>Here the black king on g8 is attacked by the rook and its own pawns block every escape. That is checkmate.</P></> },
  { title: 'The pawn', visual: <MiniBoard fen="k7/8/8/8/8/3p1p2/4P3/K7 w - - 0 1" focus="e2" />, body: <P>Pawns move <B>straight forward one square</B> (two on their very first move) but <B>capture one square diagonally</B>. Dots show moves; rings show captures. A pawn that reaches the far side becomes a queen (or another piece).</P> },
  { title: 'The knight', visual: <MiniBoard fen="7k/8/8/8/3N4/8/8/K7 w - - 0 1" focus="d4" />, body: <P>The knight moves in an <B>L</B>: two squares one way, then one square to the side. It is the only piece that can <B>jump over</B> other pieces. Worth 3 points.</P> },
  { title: 'The bishop', visual: <MiniBoard fen="7k/8/8/8/3B4/8/8/K7 w - - 0 1" focus="d4" />, body: <P>The bishop moves any distance <B>diagonally</B>, so it always stays on squares of one colour. Worth 3 points.</P> },
  { title: 'The rook', visual: <MiniBoard fen="7k/8/8/8/3R4/8/8/K7 w - - 0 1" focus="d4" />, body: <P>The rook moves any distance in a <B>straight line</B>: up, down, left or right. Worth 5 points.</P> },
  { title: 'The queen', visual: <MiniBoard fen="7k/8/8/8/3Q4/8/8/K7 w - - 0 1" focus="d4" />, body: <P>The queen moves like a rook <B>and</B> a bishop together: any distance, straight or diagonal. She is your strongest piece, worth 9 points, so keep her safe.</P> },
  { title: 'The king', visual: <MiniBoard fen="7k/8/8/8/3K4/8/8/8 w - - 0 1" focus="d4" />, body: <P>The king moves <B>one square</B> in any direction. It can never move onto a square that is attacked. If your king is attacked (<B>check</B>), you must deal with it at once: move the king, block, or capture the attacker.</P> },
  { title: 'Castling', visual: <MiniBoard fen="r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1" focus="e1" />, body: <P>Once per game, your king can move <B>two squares toward a rook</B> and the rook jumps to the other side. This hides the king and wakes up the rook. Allowed only if neither piece has moved, the squares between are empty, and the king is not in or passing through check.</P> },
  { title: 'Draws', body: <List items={[<><B>Stalemate:</B> the player to move has no legal move but is not in check.</>, 'Neither side has enough pieces left to checkmate.', 'The same position happens three times.', '50 moves each with no capture and no pawn move.', 'Both players agree to a draw.']} /> },
  { title: 'How to play here', body: <List items={['Tap a piece, then tap a dot.', <>Press <B>Hint</B> when you are stuck: the board marks a good move and says why.</>, <>With <B>Beginner tips</B> on, the coach warns you when a piece is in danger.</>, <>Start against the computer on <B>Easy</B>, with no clock.</>]} /> },
  { title: 'Five habits of good players', body: <List ordered items={['Start by moving a centre pawn (e or d).', 'Bring out knights and bishops before the queen.', 'Castle early to keep your king safe.', 'Before every move, ask: what is my opponent threatening?', 'Count before you trade: pawn 1, knight and bishop 3, rook 5, queen 9.']} /> },
];

function SetupForm({ setup, onChange, onStart }: { setup: CG.Setup; onChange: (s: CG.Setup) => void; onStart: () => void }) {
  const set = (patch: Partial<CG.Setup>) => onChange({ ...setup, ...patch });
  return (
    <View style={{ gap: space.md }}>
      <Segmented label="Opponent" value={setup.mode} onChange={(mode) => set({ mode })} options={[{ id: 'ai', label: 'Computer' }, { id: 'local', label: 'Pass and play' }]} />
      {setup.mode === 'ai' && <>
        <Segmented label="Difficulty" value={setup.level} onChange={(level) => set({ level })} options={CG.LEVELS.map((l) => ({ id: l.id, label: l.label }))} />
        <T variant="small" style={{ marginTop: -6 }}>{CG.LEVELS.find((l) => l.id === setup.level)?.detail}</T>
        <Segmented label="You play" value={setup.playerColor} onChange={(playerColor) => set({ playerColor })} options={[{ id: 'w', label: 'White' }, { id: 'b', label: 'Black' }, { id: 'random', label: 'Random' }]} />
      </>}
      <Segmented label="Clock (each player)" value={setup.time} onChange={(time) => set({ time })} options={CG.TIME_CONTROLS.map((t) => ({ id: t.id, label: t.label }))} />
      <Button icon={Timer} onPress={onStart}>Start game</Button>
    </View>
  );
}

export default function ChessScreen() {
  const saveResult = useSaveResult();
  const startedAt = useRef(0);
  const tutorial = useGameTutorial('chess');
  const { width } = useWindowDimensions();
  const boardSize = Math.min(width - space.lg * 2, 520);
  const [hint, setHint] = useState<{ fen: string; explanation: ReturnType<typeof chessCoach.explainMove> } | null>(null);
  const [pendingHint, setPendingHint] = useState(false);
  const [prefs, setPrefs] = useState<CG.Prefs>(() => CG.loadPrefs(gameStore));
  useEffect(() => { CG.savePrefs(prefs, gameStore); }, [prefs]);
  const updatePrefs = (patch: Partial<CG.Prefs>) => setPrefs((p) => ({ ...p, ...patch }));

  const chessRef = useRef(new Chess());
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const [game, setGame] = useState<Game | null>(null);
  const [result, setResult] = useState<CG.Result | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [drawPending, setDrawPending] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [panel, setPanel] = useState<'options' | 'moves' | null>(null);
  const [draft, setDraft] = useState<CG.Setup>(prefs.setup);
  const [clocks, setClocks] = useState<Record<Color, number>>({ w: 0, b: 0 });
  const [turnStart, setTurnStart] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const chess = chessRef.current;

  /* Computer opponent: each request gets an id; a newer request or a new game makes older replies stale. */
  const reqId = useRef(0);
  const think = (work: () => void) => { setTimeout(work, 30); };
  const stopAi = () => { reqId.current++; setThinking(false); setDrawPending(false); setPendingHint(false); setHint(null); };

  const finish = (r: CG.Result, flagged?: Color) => {
    const c = chessRef.current;
    c.setHeader('Result', r.result);
    c.setHeader('Termination', r.reason);
    setResult(r); setPanel(null); setEndOpen(true);
    if (game?.mode === 'ai') saveResult(results.chessResult(r, game.level, game.player, Date.now() - startedAt.current));
    if (turnStart !== null) {
      const elapsed = Date.now() - turnStart;
      const side = c.turn();
      setClocks((k) => ({ ...k, [side]: flagged ? 0 : Math.max(0, k[side] - elapsed) }));
    }
    setTurnStart(null);
    reqId.current++;
    setThinking(false); setDrawPending(false);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const applyMove = (mv: { from: string; to: string; promotion?: string }): Move | null => {
    const c = chessRef.current;
    let m: Move;
    try { m = c.move(mv); } catch { return null; }
    setHint(null); setPendingHint(false);
    if (game?.timeMs) {
      const at = Date.now();
      if (turnStart !== null) setClocks((k) => ({ ...k, [m.color]: Math.max(0, k[m.color] - (at - turnStart)) }));
      setTurnStart(at); setNow(at);
    }
    bump();
    const end = CG.boardResult(c);
    if (end) finish(end);
    return m;
  };

  const startGame = (setup: CG.Setup) => {
    stopAi();
    const player: Color = setup.playerColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.playerColor;
    const timeMs = CG.TIME_CONTROLS.find((t) => t.id === setup.time)?.ms ?? 0;
    const c = new Chess();
    const levelLabel = CG.LEVELS.find((l) => l.id === setup.level)?.label ?? setup.level;
    const names = setup.mode === 'ai'
      ? { w: player === 'w' ? 'You' : `Computer (${levelLabel})`, b: player === 'b' ? 'You' : `Computer (${levelLabel})` }
      : { w: 'White', b: 'Black' };
    c.setHeader('Event', setup.mode === 'ai' ? 'Casual game against the computer' : 'Casual pass-and-play game');
    c.setHeader('Site', 'Adhyayaan');
    c.setHeader('Date', today());
    c.setHeader('White', names.w);
    c.setHeader('Black', names.b);
    if (timeMs) c.setHeader('TimeControl', String(timeMs / 1000));
    chessRef.current = c;
    startedAt.current = Date.now();
    setGame({ mode: setup.mode, level: setup.level, player, timeMs });
    setClocks({ w: timeMs, b: timeMs });
    setTurnStart(null); setResult(null); setEndOpen(false); setFlipped(false); setPromotion(null);
    updatePrefs({ setup });
    setSetupOpen(false);
    bump();
  };

  const turn = chess.turn();
  const history = chess.history({ verbose: true });
  const playing = !!game && !result;
  const aiTurn = playing && game.mode === 'ai' && turn !== game.player;
  const positionKey = chess.fen();

  useEffect(() => {
    if (!aiTurn || !game || promotion) return;
    const id = ++reqId.current;
    setThinking(true);
    const startedAt = Date.now();
    const fen = positionKey;
    const past = chessRef.current.history({ verbose: true }).map((m) => m.before);
    think(() => {
      if (id !== reqId.current) return;
      const opts = chessEngine.levelOptions(game.level);
      const { move } = chessEngine.search(fen, { ...opts, timeMs: Math.min(opts.timeMs ?? 8000, MOBILE_CAP_MS[game.level]), history: past });
      setTimeout(() => {
        if (id !== reqId.current) return;
        setThinking(false);
        if (move) applyMove(move);
      }, Math.max(0, AI_MIN_DELAY - (Date.now() - startedAt)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiTurn, positionKey, game]);

  /* Clocks */
  const timed = !!game?.timeMs;
  useEffect(() => {
    if (!timed || !playing || turnStart === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const c = chessRef.current;
      if (clocks[c.turn()] - (t - turnStart) <= 0) finishRef.current(CG.timeoutResult(c.board(), c.turn()), c.turn());
    }, 100);
    return () => clearInterval(id);
  }, [timed, playing, turnStart, clocks]);
  const clockOf = (c: Color) => (!timed ? null : c === turn && turnStart !== null && playing ? Math.max(0, clocks[c] - (now - turnStart)) : clocks[c]);

  /* Board interaction */
  const interactive = playing && !promotion && !thinking && (game.mode === 'local' || turn === game.player);
  const activeHint = interactive && hint?.fen === positionKey ? hint : null;
  const tip = useMemo(() => (interactive && tutorial.bar.tips ? chessCoach.beginnerTip(positionKey) : null), [interactive, positionKey, tutorial.bar.tips]);
  const askForHint = () => {
    if (!interactive || pendingHint || drawPending) return;
    const id = ++reqId.current;
    const fen = positionKey;
    const past = history.map((m) => m.before);
    setPendingHint(true);
    think(() => {
      const { move } = chessEngine.search(fen, { depth: 3, timeMs: 1500, history: past });
      if (id !== reqId.current) return;
      setPendingHint(false);
      if (chessRef.current.fen() === fen) setHint({ fen, explanation: move ? chessCoach.explainMove(fen, move as AiMove) : null });
    });
  };
  const targetsFrom = useCallback((sq: Square) => {
    const seen = new Map<Square, boolean>();
    for (const m of chessRef.current.moves({ square: sq, verbose: true })) seen.set(m.to, seen.get(m.to) || !!m.captured);
    return [...seen].map(([to, capture]) => ({ to, capture }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionKey]);
  const canSelect = (sq: Square) => interactive && chess.get(sq)?.color === turn;
  const onMove = (from: Square, to: Square) => {
    const options = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length) return;
    if (options.some((m) => m.promotion)) { setPromotion({ from, to }); return; }
    applyMove({ from, to });
  };

  /* Controls */
  const undoCount = game ? CG.undoPlies(game.mode, history.length, turn, game.player) : 0;
  const undo = () => {
    if (!playing || !undoCount) return;
    stopAi();
    for (let i = 0; i < undoCount; i++) chessRef.current.undo();
    if (timed) { setTurnStart(chessRef.current.history().length ? Date.now() : null); setNow(Date.now()); }
    bump();
  };
  const resigningSide: Color = game?.mode === 'ai' ? game.player : turn;
  const confirmResign = () => {
    setPanel(null);
    Alert.alert(game?.mode === 'ai' ? 'Resign this game?' : `Resign for ${CG.colorName(resigningSide)}?`,
      game?.mode === 'ai' ? 'The computer wins the game.' : `${CG.colorName(other(resigningSide))} wins the game.`,
      [{ text: 'Keep playing', style: 'cancel' }, { text: 'Resign', style: 'destructive', onPress: () => finish(CG.resignResult(resigningSide)) }]);
  };
  const offerDraw = () => {
    if (!playing || !game) return;
    setPanel(null);
    if (game.mode === 'local') {
      Alert.alert(`${CG.colorName(other(turn))}, do you accept a draw?`, `${CG.colorName(turn)} offers a draw. Hand the device to ${CG.colorName(other(turn))} to answer.`, [
        { text: 'Decline', style: 'cancel', onPress: () => Alert.alert('Draw declined', 'The game goes on.') },
        { text: 'Accept draw', onPress: () => finish(CG.agreedDraw()) },
      ]);
      return;
    }
    // A draw offer: the computer accepts only when it is clearly worse (a pawn or more down).
    setDrawPending(true);
    const id = ++reqId.current;
    const fen = chess.fen();
    const aiColor = other(game.player);
    think(() => {
      const { score } = chessEngine.search(fen, { depth: 3, timeMs: 800 });
      if (id !== reqId.current) return;
      setDrawPending(false);
      const forAi = fen.split(' ')[1] === aiColor ? score : -score;
      if (forAi <= -100) { Alert.alert('The computer accepts your draw offer'); finish(CG.agreedDraw()); }
      else Alert.alert('The computer declines the draw', 'It thinks it still has the better chances. Play on.');
    });
  };
  const sharePgn = () => { void Share.share({ message: chess.pgn() }).catch(() => {}); };
  const openSetup = () => { setDraft(prefs.setup); setEndOpen(false); setSetupOpen(true); };

  /* Derived view */
  const board = chess.board();
  const material = useMemo(() => CG.captures(history, board), [positionKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = history.at(-1);
  const checkSquare = chess.inCheck() ? (board.flat().find((p) => p?.type === 'k' && p.color === turn)?.square ?? null) : null;
  const baseOrientation: Color = !game ? 'w' : game.mode === 'ai' ? game.player : prefs.setup.autoFlip ? turn : 'w';
  const orientation = flipped ? other(baseOrientation) : baseOrientation;
  const name = (c: Color) => (!game ? CG.colorName(c) : game.mode === 'ai' ? (c === game.player ? 'You' : `Computer · ${CG.LEVELS.find((l) => l.id === game.level)?.label}`) : CG.colorName(c));
  const endTitle = !result || !game ? '' : result.winner === null ? 'Draw' : game.mode === 'ai' ? (result.winner === game.player ? 'You won' : 'The computer won') : result.title;
  const player = (c: Color) => {
    const ms = clockOf(c);
    return <PlayerCard color={c} name={name(c)} active={playing && turn === c} thinking={thinking && game?.mode === 'ai' && c !== game.player}
      captured={c === 'w' ? material.byWhite : material.byBlack} lead={c === 'w' ? material.lead : -material.lead} clockMs={ms} lowTime={ms !== null && ms < 20_000} />;
  };
  const status = !game ? 'Set up a game to start'
    : result ? `${endTitle}: ${result.reason}`
      : thinking ? 'The computer is thinking…'
        : promotion ? 'Choose a piece for your pawn'
          : `${game.mode === 'ai' ? (turn === game.player ? 'Your move' : "Computer's move") : `${CG.colorName(turn)} to move`}${chess.inCheck() ? ' · Check' : ''}`;
  const rows = CG.moveRows(history.map((m) => m.san));

  return (
    <GameScreen title="Chess">
      <LearnBar {...tutorial.bar} />
      <GameTutorial title="Learn chess" steps={STEPS} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
      <View style={{ gap: space.sm }}>
        {player(other(orientation))}
        <ChessBoard board={board} fen={positionKey} orientation={orientation} theme={prefs.theme} size={boardSize}
          lastMove={last ? { from: last.from, to: last.to } : null} checkSquare={checkSquare as Square | null}
          interactive={interactive} canSelect={canSelect} targetsFrom={targetsFrom} onMove={onMove} hint={activeHint?.explanation?.move ?? null} />
        {player(orientation)}
      </View>

      {!game ? (
        <Card style={{ gap: space.md }}>
          <T variant="h2">New game</T>
          <SetupForm setup={prefs.setup} onChange={(setup) => updatePrefs({ setup })} onStart={() => startGame(prefs.setup)} />
        </Card>
      ) : (
        <>
          <T variant="label" style={[styles.status, chess.inCheck() && playing && { color: colors.destructive }]} accessibilityLiveRegion="polite">{status}</T>
          {activeHint ? <CoachTip>{activeHint.explanation
            ? <><T style={{ fontFamily: fonts.bold, fontSize: 13 }}>Try {activeHint.explanation.move.from} to {activeHint.explanation.move.to}.</T> {activeHint.explanation.reasons[0]}</>
            : 'No suggested move is available for this position.'}</CoachTip>
            : tip ? <CoachTip tone={tip.tone}>{tip.text}</CoachTip> : null}
          <View style={styles.actions}>
            <Button variant="secondary" icon={pendingHint ? undefined : Lightbulb} loading={pendingHint} onPress={askForHint} disabled={!interactive || drawPending || pendingHint} style={styles.action}>Hint</Button>
            <Button variant="outline" icon={Undo2} onPress={undo} disabled={!playing || undoCount === 0} style={styles.action}>Undo</Button>
            <Button variant="outline" icon={ListOrdered} onPress={() => setPanel('moves')} style={styles.action}>Moves</Button>
            <Button variant="outline" icon={Settings2} onPress={() => setPanel('options')} style={styles.action}>Options</Button>
          </View>
          {thinking ? <ActivityIndicator color={colors.primary} /> : null}
        </>
      )}

      <Sheet open={panel === 'moves'} onClose={() => setPanel(null)}>
        <View style={styles.between}>
          <T variant="h2">Move history</T>
          <Button variant="outline" size="sm" icon={Share2} disabled={!history.length} onPress={sharePgn}>Share PGN</Button>
        </View>
        {rows.length === 0 ? <T variant="muted">No moves yet. White moves first.</T> : (
          <View style={styles.moves}>
            {rows.map((r, i) => (
              <View key={r.n} style={[styles.moveRow, i % 2 === 0 && { backgroundColor: colors.secondary + '66' }]}>
                <T style={[styles.moveCell, { width: 44, color: colors.mutedForeground }]}>{r.n}.</T>
                <T style={[styles.moveCell, r.whitePly === history.length - 1 && styles.current]}>{r.white ?? '…'}</T>
                <T style={[styles.moveCell, r.blackPly === history.length - 1 && styles.current]}>{r.black ?? ''}</T>
              </View>
            ))}
          </View>
        )}
        <Button variant="ghost" onPress={() => setPanel(null)}>Close</Button>
      </Sheet>

      {/* shortcut: no move sounds (the web synthesises them with Web Audio), add clips through expo-audio if players miss them */}
      <Sheet open={panel === 'options'} onClose={() => setPanel(null)}>
        <T variant="h2">Game options</T>
        <View style={styles.grid2}>
          <Button icon={Plus} onPress={() => { setPanel(null); openSetup(); }} style={styles.half}>New game</Button>
          <Button variant="outline" icon={Repeat2} onPress={() => { setFlipped((f) => !f); setPanel(null); }} style={styles.half}>Flip board</Button>
          <Button variant="outline" icon={Handshake} onPress={offerDraw} disabled={!(playing && history.length >= 2 && !thinking && !pendingHint) || drawPending} style={styles.half}>{drawPending ? 'Offer sent…' : 'Offer draw'}</Button>
          <Button variant="outline" icon={FlagTriangleRight} onPress={confirmResign} disabled={!playing} style={styles.half}>Resign</Button>
        </View>
        {game?.mode === 'local' && (
          <View style={styles.toggle}>
            <View style={{ flex: 1 }}><T variant="label">Auto-flip</T><T variant="small">Turn the board to face the player to move</T></View>
            <Switch value={prefs.setup.autoFlip} onValueChange={(autoFlip) => { updatePrefs({ setup: { ...prefs.setup, autoFlip } }); setFlipped(false); }}
              accessibilityLabel="Auto-flip" trackColor={{ true: colors.primary, false: colors.input }} thumbColor={colors.white} />
          </View>
        )}
        <T style={styles.legend}>Board</T>
        <View style={styles.grid2}>
          {(Object.keys(CG.BOARD_THEMES) as CG.ThemeId[]).map((id) => {
            const t = CG.BOARD_THEMES[id];
            const on = prefs.theme === id;
            return (
              <Pressable key={id} onPress={() => updatePrefs({ theme: id })} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={[styles.theme, on && { borderColor: colors.primary, backgroundColor: colors.primary + '0d' }]}>
                <View style={styles.swatch}>{[t.light, t.dark, t.dark, t.light].map((c, i) => <View key={i} style={{ width: 12, height: 12, backgroundColor: c }} />)}</View>
                <T variant="small" style={{ color: on ? colors.primary : colors.mutedForeground, fontFamily: fonts.bold }}>{t.label}</T>
              </Pressable>
            );
          })}
        </View>
        <Button variant="ghost" onPress={() => setPanel(null)}>Close</Button>
      </Sheet>

      <Sheet open={!!promotion} onClose={() => setPromotion(null)}>
        <T variant="h2">Promote your pawn</T>
        <T variant="small">Choose the piece your pawn becomes. Most players pick the queen.</T>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {(['q', 'r', 'b', 'n'] as const).map((p) => (
            <Pressable key={p} accessibilityRole="button" accessibilityLabel={CG.PIECE_NAME[p as PieceSymbol]} style={styles.promo}
              onPress={() => { const pr = promotion; setPromotion(null); if (pr) applyMove({ ...pr, promotion: p }); }}>
              <Piece type={p} color={turn} size={44} />
              <T variant="small" style={{ textTransform: 'capitalize', color: colors.foreground }}>{CG.PIECE_NAME[p as PieceSymbol]}</T>
            </Pressable>
          ))}
        </View>
      </Sheet>

      <Sheet open={endOpen && !!result} onClose={() => setEndOpen(false)}>
        <T variant="kicker" style={{ textAlign: 'center' }}>Game over · {result?.result.replace('1/2-1/2', '½–½')}</T>
        <T variant="title" style={{ textAlign: 'center', fontSize: 28 }}>{endTitle}</T>
        <T variant="small" style={{ textAlign: 'center' }}>{result ? result.reason.charAt(0).toUpperCase() + result.reason.slice(1) : ''}.</T>
        <Button icon={Plus} onPress={openSetup}>New game</Button>
        <Button variant="outline" icon={Share2} onPress={sharePgn}>Share PGN</Button>
        <Button variant="ghost" onPress={() => setEndOpen(false)}>Look at the board</Button>
      </Sheet>

      <Sheet open={setupOpen} onClose={() => setSetupOpen(false)}>
        <T variant="h2">New game</T>
        <T variant="small">{playing ? 'Starting a new game ends the current one.' : 'Choose who to play and how long each side gets.'}</T>
        <SetupForm setup={draft} onChange={setDraft} onStart={() => startGame(draft)} />
        <Button variant="ghost" onPress={() => setSetupOpen(false)}>Cancel</Button>
      </Sheet>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  status: { textAlign: 'center', color: colors.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  moves: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
  moveRow: { flexDirection: 'row' },
  moveCell: { flex: 1, fontFamily: fonts.mono, fontSize: 14, paddingVertical: 6, paddingHorizontal: 8 },
  current: { backgroundColor: colors.turmeric + '59', fontFamily: fonts.bold },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  half: { width: '48%', flexGrow: 1, justifyContent: 'flex-start' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  legend: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.mutedForeground },
  theme: { width: '31%', flexGrow: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.sm },
  swatch: { width: 24, height: 24, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 4, overflow: 'hidden' },
  promo: { flex: 1, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.secondary + '66', borderRadius: radius.lg, padding: space.sm },
});
