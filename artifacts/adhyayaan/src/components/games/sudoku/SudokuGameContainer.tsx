import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Plus, Settings2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { bit, candidates, type Level } from '@/lib/sudoku/engine';
import {
  conflicts, erase, formatTime, HINT_LIMIT, isLocked, isWrong, LEVELS, loadGame, loadPrefs, MISTAKE_LIMIT, newGame, place, redo, remaining, report,
  saveGame, savePrefs, sameHouse, takeHint, toggleNote, undo, type GameOverReport, type GameState, type MistakeMode,
} from '@/lib/sudoku/game';
import { GameSummaryModal } from './GameSummaryModal';
import { NumberPadControls } from './NumberPadControls';
import { SudokuGrid } from './SudokuGrid';
import type { CellView } from './SudokuCell';
import { GameTutorial, LearnBar, type TutorialStep } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import { sudokuResult } from '@/lib/games/results';
import { useSaveResult } from '@/lib/games/use-save-result';

const STEPS: TutorialStep[] = [
  { title: 'Fill the empty squares', body: <p>Use the digits <strong>1 to 9</strong> once in every row, every column, and every outlined 3 × 3 box. The printed numbers are your clues and stay in place.</p> },
  { title: 'Look for a square with one option', body: <p>If a row already contains <strong>1, 2, 3, 4, 6, 7, 8 and 9</strong>, its empty square must be <strong>5</strong>. Check its column and box too. Tap the square, then tap the number.</p> },
  { title: 'Use Notes and Hint when stuck', body: <p><strong>Notes</strong> lets you pencil in possible digits. <strong>Hint</strong> fills one square and explains the choice. Try an Easy puzzle first and scan rows or boxes that are nearly full.</p> },
];

export function SudokuGameContainer() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('sudoku');
  const [prefs, setPrefs] = useState(() => loadPrefs());
  useEffect(() => { savePrefs(prefs); }, [prefs]);
  const resumed = useRef(false);
  const [game, setGame] = useState<GameState>(() => {
    const saved = loadGame();
    if (saved) { resumed.current = true; return saved; }
    return newGame(prefs.level, prefs.mode);
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState(() => (resumed.current ? 'Welcome back. Your puzzle is where you left it.' : ''));
  const [shake, setShake] = useState<{ cell: number; n: number } | null>(null);
  const [summary, setSummary] = useState<GameOverReport | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirmLevel, setConfirmLevel] = useState<Level | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  /* ---------------- Timer: elapsed time is kept in the state; `startedAt` marks the running stretch. ---------------- */
  const gameRef = useRef(game);
  gameRef.current = game;
  const running = game.status === 'playing' && !paused && !tutorial.open && !settingsOpen && !confirmLevel;
  const startedAt = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.clearInterval(tick);
      const ran = startedAt.current !== null ? Date.now() - startedAt.current : 0;
      startedAt.current = null;
      gameRef.current = { ...gameRef.current, elapsedMs: gameRef.current.elapsedMs + ran };
      setGame((g) => ({ ...g, elapsedMs: g.elapsedMs + ran }));
    };
  }, [running]);
  const shownMs = game.elapsedMs + (running && startedAt.current !== null ? now - startedAt.current : 0);

  // Pause when the tab is hidden, so time away does not count.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') setPaused(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  /* ---------------- Saving ---------------- */
  const save = useCallback(() => {
    const g = gameRef.current;
    saveGame({ ...g, elapsedMs: g.elapsedMs + (startedAt.current !== null ? Date.now() - startedAt.current : 0) });
  }, []);
  useEffect(() => { save(); }, [game, save]);
  useEffect(() => {
    const id = window.setInterval(save, 5000);
    window.addEventListener('pagehide', save);
    return () => { window.clearInterval(id); window.removeEventListener('pagehide', save); save(); };
  }, [save]);

  /* ---------------- Game over ---------------- */
  const reported = useRef<number[] | null>(null);
  useEffect(() => {
    if (tutorial.open || game.status === 'playing' || reported.current === game.puzzle) return;
    reported.current = game.puzzle;
    const r = report({ ...game, elapsedMs: gameRef.current.elapsedMs });
    setSummary(r);
    setSummaryOpen(true);
    setSelected(null);
    saveResult(sudokuResult(r));
  }, [game, saveResult, tutorial.open]);

  /* ---------------- Actions ---------------- */
  const start = (level: Level, mode: MistakeMode = prefs.mode) => {
    setGame(newGame(level, mode));
    setPrefs({ level, mode });
    setSelected(null); setNotesMode(false); setPaused(false); setSummaryOpen(false); setSummary(null); setShake(null);
    setMessage(`New ${LEVELS.find((l) => l.id === level)?.label} puzzle. Select a square, then pick a number.`);
  };
  const act = (fn: (g: GameState) => GameState) => setGame((g) => fn(g));
  const enter = (d: number) => {
    if (selected === null || paused || game.status !== 'playing') return;
    if (isLocked(game, selected)) { setMessage('That square is part of the puzzle and cannot change.'); return; }
    if (notesMode && !game.board.values[selected]) { act((g) => toggleNote(g, selected, d)); return; }
    const next = place(game, selected, d);
    if (next === game) return;
    setGame(next);
    if (next.mistakes > game.mistakes) {
      setShake({ cell: selected, n: (shake?.n ?? 0) + 1 });
      setMessage(next.status === 'lost' ? 'Third mistake.' : `${d} does not belong there.${game.mode === 'limit' ? ` Mistake ${next.mistakes} of ${MISTAKE_LIMIT}.` : ''}`);
    } else setMessage('');
  };
  const eraseSelected = () => { if (selected !== null && !paused) act((g) => erase(g, selected)); };
  const hint = () => {
    if (paused) return;
    const { state, hint: h } = takeHint(game, selected);
    if (!h) return;
    setGame(state);
    setSelected(h.cell);
    setMessage(`Hint for row ${Math.floor(h.cell / 9) + 1}, column ${(h.cell % 9) + 1}: ${h.digit}. ${h.reason}`);
  };
  const requestNew = (level: Level) => {
    const progress = game.status === 'playing' && (game.past.length > 0 || game.hints > 0 || game.elapsedMs > 30_000);
    if (progress) setConfirmLevel(level); else start(level);
  };
  const chooseLevel = (level: Level) => { if (level !== game.level || game.status !== 'playing') requestNew(level); };
  const setMode = (limit: boolean) => {
    const mode: MistakeMode = limit ? 'limit' : 'zen';
    setPrefs((p) => ({ ...p, mode }));
    setGame((g) => (g.status === 'playing' && (mode === 'zen' || g.mistakes < MISTAKE_LIMIT) ? { ...g, mode } : g));
  };

  /* ---------------- Keyboard ---------------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('input, textarea, select, [role="dialog"], [role="alertdialog"], [contenteditable="true"]')) return;
    if (summaryOpen || confirmLevel || tutorial.open || settingsOpen) return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); act(e.shiftKey ? redo : undo); return; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); act(redo); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'n' || k === 'N') { setNotesMode((m) => !m); return; }
    if (k === 'p' || k === 'P') { if (game.status === 'playing') setPaused((p) => !p); return; }
    if (paused) return;
    const moves: Record<string, number> = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (k in moves) {
      e.preventDefault();
      setSelected((s) => {
        if (s === null) return 40;
        const r = Math.floor(s / 9), c = s % 9;
        if (k === 'ArrowUp') return r > 0 ? s - 9 : s;
        if (k === 'ArrowDown') return r < 8 ? s + 9 : s;
        if (k === 'ArrowLeft') return c > 0 ? s - 1 : s;
        return c < 8 ? s + 1 : s;
      });
      return;
    }
    if (/^[1-9]$/.test(k)) { e.preventDefault(); enter(Number(k)); return; }
    if (k === 'Backspace' || k === 'Delete' || k === '0') { e.preventDefault(); eraseSelected(); return; }
    if (k === 'Escape') setSelected(null);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  /* ---------------- View ---------------- */
  const values = game.board.values;
  const clash = useMemo(() => conflicts(values), [values]);
  const selValue = selected !== null ? values[selected]! : 0;
  const cells: CellView[] = useMemo(() => values.map((v, i) => ({
    index: i, value: v, notes: game.board.notes[i]!, given: game.puzzle[i] !== 0, hinted: game.hinted.includes(i),
    wrong: isWrong(game, i) || (v !== 0 && game.puzzle[i] === 0 && clash.has(i)),
    selected: selected === i, peer: selected !== null && selected !== i && sameHouse(selected, i), same: selValue !== 0 && v === selValue && selected !== i,
    noteMatch: selValue, shake: shake?.cell === i, hidden: paused, focusable: (selected ?? 0) === i,
  })), [game, values, clash, selected, selValue, shake, paused]);
  const left = remaining(game);
  const playing = game.status === 'playing';
  const levelLabel = LEVELS.find((l) => l.id === game.level)?.label;
  const canErase = selected !== null && !isLocked(game, selected) && (values[selected] !== 0 || game.board.notes[selected] !== 0);
  const selectedOptions = useMemo(() => {
    if (!tutorial.bar.tips || selected === null || values[selected] !== 0) return null;
    const allowed = candidates(values)[selected]!;
    return Array.from({ length: 9 }, (_, i) => i + 1).filter((digit) => allowed & bit(digit));
  }, [selected, tutorial.bar.tips, values]);
  const tip = selectedOptions?.length === 0 ? 'This square has no available digits. Check nearby entries for a mistake.'
    : selectedOptions?.length === 1 ? `Only ${selectedOptions[0]} is available in this square. Check its row, column and box to see why.`
    : selectedOptions ? `The row, column and box leave these possibilities: ${selectedOptions.join(', ')}. Use Notes to keep track while you look for another clue.`
    : 'Look for a row, column or box with just one empty square. Select a blank square to see which digits are still possible.';

  return (
    <>
    <LearnBar {...tutorial.bar} />
    <GameTutorial title="Learn Sudoku" steps={STEPS} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} />
    <div className="sd-layout">
      <section className="sd-bar ink-card" aria-label="Game status">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{levelLabel}</p>
          <p className="sd-time" role="timer" aria-label={`Time ${formatTime(shownMs)}`} data-testid="sudoku-timer">{formatTime(shownMs)}</p>
        </div>
        <div className="text-right text-sm">
          <p className={game.mode === 'limit' && game.mistakes >= MISTAKE_LIMIT - 1 && playing ? 'font-semibold text-destructive' : 'text-foreground'} data-testid="sudoku-mistakes">
            Mistakes {game.mistakes}{game.mode === 'limit' ? `/${MISTAKE_LIMIT}` : ''}
          </p>
          <p className="text-muted-foreground">Hints {HINT_LIMIT - game.hints} left</p>
        </div>
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full" onClick={() => setPaused((p) => !p)} disabled={!playing}
          aria-label={paused ? 'Resume (P)' : 'Pause (P)'} data-testid="button-sudoku-pause">
          {paused ? <Play /> : <Pause />}
        </Button>
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full" onClick={() => setSettingsOpen(true)}
          aria-label="Puzzle settings" aria-haspopup="dialog"><Settings2 /></Button>
      </section>

      <div className="sd-board">
        <SudokuGrid cells={cells} paused={paused} selected={selected} onSelect={(i) => { if (!paused) setSelected(i); }} onResume={() => setPaused(false)} />
      </div>

      <p className="sd-message" aria-live="polite" data-testid="sudoku-message">{message || (notesMode ? 'Notes mode is on.' : tutorial.bar.tips && playing && !paused ? tip : 'Select a square, then pick a number.')}</p>

      <div className="sd-controls">
        <NumberPadControls remaining={left} notesMode={notesMode} canUndo={game.past.length > 0 && playing} canRedo={game.future.length > 0 && playing}
          canErase={canErase && playing} hintsLeft={HINT_LIMIT - game.hints} disabled={!playing || paused}
          onDigit={enter} onUndo={() => act(undo)} onRedo={() => act(redo)} onErase={eraseSelected} onToggleNotes={() => setNotesMode((m) => !m)} onHint={hint} />
      </div>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Puzzle settings</DialogTitle><DialogDescription>Choose a difficulty or change the mistake limit.</DialogDescription></DialogHeader>
        <section className="space-y-4" aria-label="Puzzle settings">
        <fieldset>
          <legend className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Difficulty</legend>
          <div role="radiogroup" aria-label="Difficulty" className="grid grid-cols-4 gap-1.5">
            {LEVELS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={game.level === l.id} onClick={() => { setSettingsOpen(false); chooseLevel(l.id); }} data-testid={`button-level-${l.id}`}
                className={`min-h-11 rounded-xl border px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${game.level === l.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40'}`}>
                {l.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm">
          <span>
            <span className="font-medium text-foreground">Mistake limit</span>
            <span className="block text-xs text-muted-foreground">{game.mode === 'limit' ? `The game ends after ${MISTAKE_LIMIT} mistakes` : 'Zen mode: mistakes are shown but never end the game'}</span>
          </span>
          <Switch checked={game.mode === 'limit'} onCheckedChange={setMode} disabled={!playing || (game.mode === 'zen' && game.mistakes >= MISTAKE_LIMIT)} data-testid="switch-mistake-limit" />
        </label>
        <Button variant="outline" className="min-h-11 w-full" onClick={() => { setSettingsOpen(false); requestNew(game.level); }} data-testid="button-sudoku-new">
          <Plus />New puzzle
        </Button>
        <p className="hidden text-xs text-muted-foreground lg:block">Keys: arrows move, 1–9 fill in, N notes, Backspace erases, Ctrl+Z undo, Ctrl+Y redo, P pause.</p>
        </section>
      </DialogContent>
      </Dialog>

      <GameSummaryModal report={summary} mode={game.mode} open={summaryOpen} onOpenChange={setSummaryOpen} onNew={() => start(game.level)} />

      <AlertDialog open={confirmLevel !== null} onOpenChange={(o) => { if (!o) setConfirmLevel(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start a new {LEVELS.find((l) => l.id === confirmLevel)?.label} puzzle?</AlertDialogTitle>
            <AlertDialogDescription>Your current puzzle will be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Keep playing</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => { if (confirmLevel) start(confirmLevel); setConfirmLevel(null); }} data-testid="button-confirm-new-puzzle">New puzzle</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </>
  );
}
