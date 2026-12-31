import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  createRound, LEVELS, MODE_LABELS, previewDuration, SEQUENCE_FLASH_MS, SEQUENCE_GAP_MS, STARTING_LIVES, startSession,
  summarize, updateSession, type Action, type GameOver, type Mode, type Session,
} from '@/lib/memory-matrix/engine';
import { DifficultyPicker } from '../DifficultyPicker';
import { CoachTip, GameTutorial, LearnBar, type TutorialStep } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import type { Difficulty } from '@/lib/games/difficulty';
import { matrixResult } from '@/lib/games/results';
import { useSaveResult } from '@/lib/games/use-save-result';
import { MatrixBoard } from './MatrixBoard';
import { MatrixSummaryModal } from './MatrixSummaryModal';
import { PhaseIndicatorBar } from './PhaseIndicatorBar';

const LESSON: TutorialStep[] = [
  { title: 'Remember the highlighted tiles', body: <p>Watch the grid while the countdown runs. In <strong>Classic Pattern</strong>, all targets appear together. In <strong>Sequence Path</strong>, watch the order in which they light up.</p> },
  { title: 'Recall the pattern', body: <p>Tap the remembered tiles after the grid clears. Classic accepts any order. Sequence Path needs the same order as the preview. With a keyboard, use the arrow keys to move and Enter or Space to select.</p> },
  { title: 'Level up with a perfect recall', body: <p>Remember every tile to move up. A wrong tap or an incomplete answer costs a heart, then you retry the level with a fresh pattern. You start with three hearts.</p> },
];
const FEEDBACK_MS = 1100;
const DETAILS = { easy: LEVELS.easy.detail, medium: LEVELS.medium.detail, hard: LEVELS.hard.detail };

export function MemoryMatrixContainer() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('memory-matrix');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy'); // the settings are hidden during a round, so this cannot change mid-game
  const { pace, startLevel } = LEVELS[difficulty];
  const [mode, setMode] = useState<Mode>('classic');
  const [session, setSession] = useState<Session | null>(null);
  const [sequenceTile, setSequenceTile] = useState<number | null>(null);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const [result, setResult] = useState<GameOver | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const startedAt = useRef(0);

  const dispatch = useCallback((action: Action) => {
    setSession((current) => current ? updateSession(current, action) : current);
  }, []);

  useEffect(() => {
    const synchronize = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', synchronize);
    return () => document.removeEventListener('visibilitychange', synchronize);
  }, []);

  const round = session?.round;
  const phase = session?.phase;
  const activeMode = session?.mode;
  useEffect(() => {
    if (!round || phase !== 'memorize' || !activeMode || !visible) return;
    const timers: number[] = [];
    if (activeMode === 'sequence') {
      setSequenceTile(round.pattern[0]!);
      const slot = pace * (SEQUENCE_FLASH_MS + SEQUENCE_GAP_MS);
      round.pattern.forEach((tile, index) => {
        if (index > 0) timers.push(window.setTimeout(() => setSequenceTile(tile), index * slot));
        timers.push(window.setTimeout(() => setSequenceTile(null), index * slot + pace * SEQUENCE_FLASH_MS));
      });
    }
    timers.push(window.setTimeout(() => {
      setSequenceTile(null);
      dispatch({ type: 'recall', round });
    }, previewDuration(activeMode, round.pattern.length, pace)));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [activeMode, dispatch, pace, phase, round, visible]);

  useEffect(() => {
    if (session?.phase !== 'feedback' || !visible) return;
    const elapsed = performance.now() - startedAt.current;
    const timer = window.setTimeout(() => {
      if (session.lives > 0) {
        const nextLevel = session.round.level + Number(session.outcome === 'success');
        dispatch({ type: 'next', previous: session.round, round: createRound(nextLevel, session.round) });
        return;
      }
      const summary = summarize(session, elapsed);
      setResult(summary);
      setSession(null);
      saveResult(matrixResult(summary, difficulty));
    }, FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [difficulty, dispatch, saveResult, session, visible]);

  const start = () => {
    if (session || tutorial.open) return;
    startedAt.current = performance.now();
    setResult(null);
    setSequenceTile(null);
    setSession(startSession(mode, createRound(startLevel)));
  };
  const exit = () => {
    setSession(null);
    setSequenceTile(null);
    setResult(null);
    window.requestAnimationFrame(() => startButton.current?.focus());
  };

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

  return (
    <>
      {!session && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Memory Matrix" steps={LESSON} open={tutorial.open}
        onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {session ? (
        <section className="game-matrix-round" aria-label="Memory Matrix round">
          <header className="game-round-header flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <div>
              <p className="font-semibold text-primary" data-testid="matrix-level">Level {session.round.level}</p>
              <p className="text-xs text-muted-foreground">{session.round.size} × {session.round.size} grid · {session.round.pattern.length} targets</p>
            </div>
            <div className="flex gap-1.5" role="img" aria-label={`${session.lives} of ${STARTING_LIVES} hearts remaining`} data-testid="matrix-lives">
              {Array.from({ length: STARTING_LIVES }, (_, index) => (
                <Heart key={index} aria-hidden="true" className={`h-5 w-5 ${index < session.lives ? 'fill-current text-destructive' : 'text-muted-foreground/55'}`} />
              ))}
            </div>
          </header>
          <PhaseIndicatorBar key={session.round.level + ':' + session.attempted} phase={session.phase}
            visible={visible} duration={previewDuration(session.mode, session.round.pattern.length, pace)} message={message} />
          <MatrixBoard size={session.round.size} target={session.round.pattern} preview={preview} selected={session.selected}
            wrongTile={session.wrongTile} phase={session.phase} onSelect={(tile) => dispatch({ type: 'tile', tile })} />
          <div className="game-matrix-actions flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm tabular-nums text-muted-foreground" data-testid="matrix-selected">
              {session.selected.length} / {session.round.pattern.length} remembered
            </span>
            <Button disabled={session.phase !== 'recall'} onClick={() => dispatch({ type: 'check' })} className="min-h-11" data-testid="button-matrix-check">
              Check pattern
            </Button>
            <Button variant="ghost" className="min-h-11" onClick={exit}>Quit</Button>
          </div>
          {tutorial.bar.tips && session.phase === 'recall' && (
            <div className="game-matrix-tip"><CoachTip>{session.mode === 'classic'
              ? 'Picture the pattern row by row, or look for a shape the tiles made together.'
              : 'Picture the path from the first flash to the last. Start where the path began.'}</CoachTip></div>
          )}
        </section>
      ) : (
        <section className="game-settings ink-card" aria-label="Memory Matrix settings">
          <DifficultyPicker value={difficulty} onChange={setDifficulty} details={DETAILS} />
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-primary">Game mode</legend>
            {(['classic', 'sequence'] as const).map((option) => (
              <label key={option} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-secondary">
                <input type="radio" name="matrix-mode" value={option} checked={mode === option} onChange={() => setMode(option)} className="accent-primary" />
                <span><strong className="block text-sm text-primary">{MODE_LABELS[option]}</strong>
                  <span className="block text-xs text-muted-foreground">{option === 'classic' ? 'Remember which tiles lit up.' : 'Remember the order of the flashes.'}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {tutorial.bar.tips && <CoachTip>Start with Classic to learn the grid before trying Sequence Path.</CoachTip>}
          <Button ref={startButton} onClick={start} data-testid="button-matrix-start" className="min-h-11 w-full sm:w-auto">Start {MODE_LABELS[mode]}</Button>
        </section>
      )}
      <MatrixSummaryModal result={result} onClose={exit} onReplay={start} />
    </>
  );
}
