import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color, type Move, type Square } from 'chess.js';
import { Lightbulb, ListOrdered, Loader2, Settings2, Undo2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  agreedDraw, boardResult, captures, colorName, LEVELS, loadPrefs, moveSound, resignResult, savePrefs, TIME_CONTROLS, timeoutResult, undoPlies,
  type Prefs, type Result, type Setup,
} from '@/lib/chess/game';
import type { AiReply, AiRequest } from '@/lib/chess/ai.worker';
import { beginnerTip, explainMove } from '@/lib/chess/coach';
import { CoachTip, LearnBar } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import { chessResult } from '@/lib/games/results';
import { useSaveResult } from '@/lib/games/use-save-result';
import { ChessTutorial } from './ChessTutorial';
import { playSound, type SoundName } from '@/lib/chess/sounds';
import { ChessBoardView } from './ChessBoardView';
import { GameControlsPanel } from './GameControlsPanel';
import { MoveHistorySidebar } from './MoveHistorySidebar';
import { PromotionModal } from './PromotionModal';
import { EndGameModal, GameSetupForm, PlayerCard } from './parts';

type Game = { mode: Setup['mode']; level: Setup['level']; player: Color; timeMs: number };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const AI_MIN_DELAY = 350;

export function ChessGameContainer() {
  const saveResult = useSaveResult();
  const startedAt = useRef(0);
  const tutorial = useGameTutorial('chess');
  const [hint, setHint] = useState<{ fen: string; explanation: ReturnType<typeof explainMove> } | null>(null);
  const [pendingHint, setPendingHint] = useState<{ id: number; fen: string } | null>(null);
  const { toast } = useToast();
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  useEffect(() => { savePrefs(prefs); }, [prefs]);
  const updatePrefs = (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }));

  const chessRef = useRef(new Chess());
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const [game, setGame] = useState<Game | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [drawPending, setDrawPending] = useState(false);
  const [confirm, setConfirm] = useState<'resign' | 'draw' | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [panel, setPanel] = useState<'options' | 'moves' | null>(null);
  const [draft, setDraft] = useState<Setup>(prefs.setup);
  const [announce, setAnnounce] = useState('');

  // Clocks: time left at the start of the current turn, and when that turn began (null until the first move).
  const [clocks, setClocks] = useState<Record<Color, number>>({ w: 0, b: 0 });
  const [turnStart, setTurnStart] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const chess = chessRef.current;
  const muted = prefs.muted;
  const sound = useCallback((s: SoundName) => { if (!muted) playSound(s); }, [muted]);

  /* ---------------- Computer opponent (in a Web Worker) ---------------- */
  const workerRef = useRef<Worker | null>(null);
  const reqId = useRef(0);
  const requestedAt = useRef(0);
  const worker = () => {
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('../../../lib/chess/ai.worker.ts', import.meta.url), { type: 'module' });
      // A short pause before the computer's move lands, so an instant reply does not feel abrupt.
      workerRef.current.onmessage = (e: MessageEvent<AiReply>) => {
        const wait = e.data.kind === 'move' ? Math.max(0, AI_MIN_DELAY - (Date.now() - requestedAt.current)) : 0;
        window.setTimeout(() => onReply.current(e.data), wait);
      };
    }
    return workerRef.current;
  };
  const stopAi = () => {
    reqId.current++;
    workerRef.current?.terminate();
    workerRef.current = null;
    setThinking(false);
    setDrawPending(false);
    setPendingHint(null);
    setHint(null);
  };
  useEffect(() => () => { workerRef.current?.terminate(); }, []);

  /* ---------------- Game flow ---------------- */
  const finish = (r: Result, flagged?: Color) => {
    const c = chessRef.current;
    c.setHeader('Result', r.result);
    c.setHeader('Termination', r.reason);
    setResult(r);
    if (game?.mode === 'ai') saveResult(chessResult(r, game.level, game.player, Date.now() - startedAt.current));
    setPanel(null);
    setEndOpen(true);
    if (turnStart !== null) {
      const elapsed = Date.now() - turnStart;
      const side = c.turn();
      setClocks((k) => ({ ...k, [side]: flagged ? 0 : Math.max(0, k[side] - elapsed) }));
    }
    setTurnStart(null);
    setAnnounce(`Game over. ${r.title} ${r.reason}.`);
    reqId.current++;
    setThinking(false);
    setDrawPending(false);
    sound('end');
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const applyMove = (mv: { from: string; to: string; promotion?: string }): Move | null => {
    const c = chessRef.current;
    let m: Move;
    try { m = c.move(mv); } catch { return null; }
    setHint(null);
    setPendingHint(null);
    if (game?.timeMs) {
      const at = Date.now();
      if (turnStart !== null) setClocks((k) => ({ ...k, [m.color]: Math.max(0, k[m.color] - (at - turnStart)) }));
      setTurnStart(at);
      setNow(at);
    }
    bump();
    const end = boardResult(c);
    setAnnounce(`${colorName(m.color)}: ${m.san}${end ? '' : c.inCheck() ? '. Check' : ''}`);
    if (end) finish(end);
    else sound(moveSound(m));
    return m;
  };

  const startGame = (setup: Setup) => {
    stopAi();
    const player: Color = setup.playerColor === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.playerColor;
    const timeMs = TIME_CONTROLS.find((t) => t.id === setup.time)?.ms ?? 0;
    const c = new Chess();
    const levelLabel = LEVELS.find((l) => l.id === setup.level)?.label ?? setup.level;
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
    setTurnStart(null);
    setResult(null);
    setEndOpen(false);
    setFlipped(false);
    setPromotion(null);
    setAnnounce(setup.mode === 'ai' ? `New game. You play ${colorName(player)}.` : 'New game. White to move.');
    updatePrefs({ setup });
    setSetupOpen(false);
    bump();
  };

  const turn = chess.turn();
  const history = chess.history({ verbose: true });
  const playing = !!game && !result;
  const aiTurn = playing && game.mode === 'ai' && turn !== game.player;

  // Ask the computer for a move when it is its turn.
  const onReply = useRef<(r: AiReply) => void>(() => {});
  onReply.current = (r) => {
    if (r.kind === 'hint') {
      if (r.id !== pendingHint?.id) return;
      setPendingHint(null);
      if (playing && r.fen === chess.fen()) setHint({ fen: r.fen, explanation: r.move ? explainMove(r.fen, r.move) : null });
      return;
    }
    if (r.id !== reqId.current) return;
    if (r.kind === 'draw') {
      setDrawPending(false);
      if (r.accept) { toast({ title: 'The computer accepts your draw offer' }); finish(agreedDraw()); }
      else toast({ title: 'The computer declines the draw', description: 'It thinks it still has the better chances. Play on.' });
      return;
    }
    setThinking(false);
    if (r.move) applyMove(r.move);
  };
  const positionKey = chess.fen();
  useEffect(() => {
    if (!aiTurn || !game || promotion) return;
    const id = ++reqId.current;
    setThinking(true);
    requestedAt.current = Date.now();
    const req: AiRequest = { id, kind: 'move', fen: positionKey, level: game.level, history: chessRef.current.history({ verbose: true }).map((m) => m.before) };
    worker().postMessage(req);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiTurn, positionKey, game]);

  /* ---------------- Clocks ---------------- */
  const timed = !!game?.timeMs;
  useEffect(() => {
    if (!timed || !playing || turnStart === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const c = chessRef.current;
      if (clocks[c.turn()] - (t - turnStart) <= 0) finishRef.current(timeoutResult(c.board(), c.turn()), c.turn());
    }, 100);
    return () => window.clearInterval(id);
  }, [timed, playing, turnStart, clocks]);
  const clockOf = (c: Color) => (!timed ? null : c === turn && turnStart !== null && playing ? Math.max(0, clocks[c] - (now - turnStart)) : clocks[c]);

  /* ---------------- Board interaction ---------------- */
  const interactive = playing && !promotion && !thinking && (game.mode === 'local' || turn === game.player);
  const activeHint = interactive && hint?.fen === positionKey ? hint : null;
  const tip = useMemo(() => interactive && tutorial.bar.tips ? beginnerTip(positionKey) : null, [interactive, positionKey, tutorial.bar.tips]);
  const askForHint = () => {
    if (!interactive || pendingHint || drawPending) return;
    const id = ++reqId.current;
    setPendingHint({ id, fen: positionKey });
    const request: AiRequest = { id, kind: 'hint', fen: positionKey, history: history.map((move) => move.before) };
    worker().postMessage(request);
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

  /* ---------------- Controls ---------------- */
  const undoCount = game ? undoPlies(game.mode, history.length, turn, game.player) : 0;
  const undo = () => {
    if (!playing || !undoCount) return;
    stopAi();
    for (let i = 0; i < undoCount; i++) chessRef.current.undo();
    if (timed) { setTurnStart(chessRef.current.history().length ? Date.now() : null); setNow(Date.now()); }
    setAnnounce(`Took back ${undoCount === 1 ? 'one move' : 'two moves'}. ${colorName(chessRef.current.turn())} to move.`);
    bump();
  };
  const resigningSide: Color = game?.mode === 'ai' ? game.player : turn;
  const offerDraw = () => {
    if (!playing || !game) return;
    if (game.mode === 'local') { setConfirm('draw'); return; }
    setDrawPending(true);
    const id = ++reqId.current;
    worker().postMessage({ id, kind: 'draw', fen: chess.fen(), aiColor: other(game.player) } satisfies AiRequest);
  };
  const copyPgn = async () => {
    try { await navigator.clipboard.writeText(chess.pgn()); toast({ title: 'PGN copied' }); }
    catch { toast({ title: 'Could not copy', description: 'Your browser blocked the clipboard.', variant: 'destructive' }); }
  };
  const openSetup = () => { setDraft(prefs.setup); setEndOpen(false); setSetupOpen(true); };

  /* ---------------- Derived view ---------------- */
  const board = chess.board();
  const material = useMemo(() => captures(history, board), [positionKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = history.at(-1);
  const checkSquare = chess.inCheck() ? (board.flat().find((p) => p?.type === 'k' && p.color === turn)?.square ?? null) : null;
  const baseOrientation: Color = !game ? 'w' : game.mode === 'ai' ? game.player : prefs.setup.autoFlip ? turn : 'w';
  const orientation = flipped ? other(baseOrientation) : baseOrientation;
  const name = (c: Color) => (!game ? colorName(c) : game.mode === 'ai' ? (c === game.player ? 'You' : `Computer · ${LEVELS.find((l) => l.id === game.level)?.label}`) : colorName(c));
  const endTitle = !result || !game ? '' : result.winner === null ? 'Draw' : game.mode === 'ai' ? (result.winner === game.player ? 'You won' : 'The computer won') : result.title;

  const player = (c: Color) => {
    const ms = clockOf(c);
    return (
      <PlayerCard color={c} name={name(c)} active={playing && turn === c} thinking={thinking && game?.mode === 'ai' && c !== game.player}
        captured={c === 'w' ? material.byWhite : material.byBlack} lead={c === 'w' ? material.lead : -material.lead}
        clockMs={ms} lowTime={ms !== null && ms < 20_000} />
    );
  };
  const status = !game ? 'Set up a game to start'
    : result ? `${endTitle}: ${result.reason}`
    : thinking ? 'The computer is thinking…'
    : promotion ? 'Choose a piece for your pawn'
    : `${game.mode === 'ai' ? (turn === game.player ? 'Your move' : "Computer's move") : `${colorName(turn)} to move`}${chess.inCheck() ? ' · Check' : ''}`;

  return (
    <>
    <LearnBar {...tutorial.bar} />
    <ChessTutorial open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
    <div className={`cg-layout ${game ? '' : 'cg-setup'}`}>
      <div className="cg-top">{player(other(orientation))}</div>
      <div className="cg-board">
        <ChessBoardView board={board} fen={positionKey} orientation={orientation} theme={prefs.theme}
          lastMove={last ? { from: last.from, to: last.to } : null} checkSquare={checkSquare as Square | null}
          interactive={interactive} canSelect={canSelect} targetsFrom={targetsFrom} onMove={onMove} hint={activeHint?.explanation?.move} />
      </div>
      <div className="cg-bottom">{player(orientation)}</div>

      {!game ? (
        <section className="cg-status ink-card p-5" aria-labelledby="chess-setup-title">
          <h2 id="chess-setup-title" className="mb-1 font-display text-2xl font-semibold text-primary">New game</h2>
          <GameSetupForm setup={prefs.setup} onChange={(setup) => updatePrefs({ setup })} onStart={() => startGame(prefs.setup)} />
        </section>
      ) : (
        <>
          <div className="cg-status">
            <p className={`cs-status ${chess.inCheck() && playing ? 'cs-check' : ''}`} data-testid="status-game">{status}</p>
            <p className="sr-only" aria-live="polite">{announce}</p>
            {activeHint ? <CoachTip>{activeHint.explanation
              ? <><strong>Try {activeHint.explanation.move.from} to {activeHint.explanation.move.to}.</strong> {activeHint.explanation.reasons[0]}</>
              : 'No suggested move is available for this position.'}</CoachTip>
              : tip && <CoachTip tone={tip.tone}>{tip.text}</CoachTip>}
          </div>
          <div className="cg-controls">
            <div className="game-chess-actions" aria-label="Game controls">
              <Button variant="secondary" onClick={askForHint} disabled={!interactive || drawPending || pendingHint !== null} data-testid="button-chess-hint">
                {pendingHint ? <Loader2 className="animate-spin" /> : <Lightbulb />}Hint
              </Button>
              <Button variant="outline" onClick={undo} disabled={!playing || undoCount === 0} data-testid="button-undo"><Undo2 />Undo</Button>
              <Button variant="outline" onClick={() => setPanel('moves')} aria-haspopup="dialog"><ListOrdered />Moves</Button>
              <Button variant="outline" onClick={() => setPanel('options')} aria-haspopup="dialog"><Settings2 />Options</Button>
            </div>
            <Dialog open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
              <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{panel === 'moves' ? 'Move history' : 'Game options'}</DialogTitle>
                  <DialogDescription className="sr-only">{panel === 'moves' ? 'Review or copy your moves.' : 'Configure the board or manage the match.'}</DialogDescription>
                </DialogHeader>
                {panel === 'moves' ? <MoveHistorySidebar san={history.map((m) => m.san)} pgn={() => chess.pgn()} /> : (
                  <GameControlsPanel
                    canResign={playing} canOfferDraw={playing && history.length >= 2 && !thinking && !pendingHint} drawPending={drawPending}
                    muted={muted} theme={prefs.theme} showAutoFlip={game.mode === 'local'} autoFlip={prefs.setup.autoFlip}
                    onNew={() => { setPanel(null); openSetup(); }} onFlip={() => { setFlipped((f) => !f); setPanel(null); }}
                    onResign={() => { setPanel(null); setConfirm('resign'); }} onOfferDraw={() => { setPanel(null); offerDraw(); }}
                    onToggleMute={() => updatePrefs({ muted: !muted })} onTheme={(theme) => updatePrefs({ theme })}
                    onAutoFlip={(autoFlip) => { updatePrefs({ setup: { ...prefs.setup, autoFlip } }); setFlipped(false); }} />
                )}
              </DialogContent>
            </Dialog>
          </div>
        </>
      )}

      <PromotionModal color={turn} open={!!promotion} onCancel={() => setPromotion(null)}
        onPick={(p) => { const pr = promotion; setPromotion(null); if (pr) applyMove({ ...pr, promotion: p }); }} />

      <EndGameModal result={result} open={endOpen} onOpenChange={setEndOpen} onNew={openSetup} onCopy={copyPgn} subtitle={endTitle} />

      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" data-testid="dialog-new-game">
          <DialogHeader>
            <DialogTitle>New game</DialogTitle>
            <DialogDescription>{playing ? 'Starting a new game ends the current one.' : 'Choose who to play and how long each side gets.'}</DialogDescription>
          </DialogHeader>
          <GameSetupForm setup={draft} onChange={setDraft} onStart={() => startGame(draft)} />
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <AlertDialogContent>
          {confirm === 'resign' ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{game?.mode === 'ai' ? 'Resign this game?' : `Resign for ${colorName(resigningSide)}?`}</AlertDialogTitle>
                <AlertDialogDescription>{game?.mode === 'ai' ? 'The computer wins the game.' : `${colorName(other(resigningSide))} wins the game.`}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-11">Keep playing</AlertDialogCancel>
                <AlertDialogAction className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => finish(resignResult(resigningSide))} data-testid="button-confirm-resign">Resign</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{colorName(other(turn))}, do you accept a draw?</AlertDialogTitle>
                <AlertDialogDescription>{colorName(turn)} offers a draw. Hand the device to {colorName(other(turn))} to answer.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-11" onClick={() => toast({ title: 'Draw declined', description: 'The game goes on.' })}>Decline</AlertDialogCancel>
                <AlertDialogAction className="min-h-11" onClick={() => finish(agreedDraw())} data-testid="button-accept-draw">Accept draw</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </>
  );
}
