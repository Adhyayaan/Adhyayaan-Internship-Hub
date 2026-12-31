import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  answerState, BONUS_MS, createProblemSource, DIFFICULTIES, earnsBonus, editAnswer, formatClock, loadBest, MODE_LABELS,
  saveBest, SKIP_COOLDOWN_MS, SPEEDRUN_TARGET, sprintRemaining, SPRINT_MS, summarize,
  type Attempt, type Difficulty, type Mode, type Problem,
} from '@/lib/math-sprint/engine';
import { CoachTip, GameTutorial, LearnBar, type TutorialStep } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import { mathResult } from '@/lib/games/results';
import { useSaveResult } from '@/lib/games/use-save-result';
import { EquationDisplay } from './EquationDisplay';
import { MathReportModal, type MathReport } from './MathReportModal';
import { NumericKeypad } from './NumericKeypad';
import { StreakProgressBar } from './StreakProgressBar';

const LESSON: TutorialStep[] = [
  { title: 'Type the answer and keep going', body: <p>Use the keypad or your keyboard. A correct answer instantly opens the next problem. Use <strong>−</strong> for a negative answer and <strong>Backspace</strong> to edit.</p> },
  { title: 'Choose a timed challenge', body: <p>In <strong>Sprint</strong>, every five first-try solutions in a row adds two seconds. In <strong>Speedrun</strong>, the stopwatch stops when you’ve solved 20 problems.</p> },
  { title: 'Skip when you get stuck', body: <p>Use <strong>Skip</strong>, or press <strong>Tab</strong> from the round panel. A skipped question counts as a miss and another appears after you skip.</p> },
];
const TIPS = {
  addition: 'Add in chunks. In a mixed expression, do multiplication first.',
  subtraction: 'Subtract in chunks. Work out any parentheses first.',
  multiplication: 'Break the calculation into smaller facts you know.',
  division: 'Think of the multiplication fact that gives this result.',
};

type Session = {
  difficulty: Difficulty; mode: Mode; nextProblem: () => Problem;
  startedAt: number; problemAt: number; skipReadyAt: number;
  problem: Problem; input: string; madeMistake: boolean;
  attempts: Attempt[]; solved: number; streak: number; bonuses: number;
};

export function MathSprintContainer() {
  const saveResult = useSaveResult();
  const tutorial = useGameTutorial('math-sprint');
  const [difficulty, setDifficulty] = useState<Difficulty>('warm-up');
  const [mode, setMode] = useState<Mode>('sprint');
  const [personalBest, setPersonalBest] = useState(() => loadBest('warm-up'));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState(false);
  const [message, setMessage] = useState('');
  const [streak, setStreak] = useState(0);
  const [solved, setSolved] = useState(0);
  const [timeMs, setTimeMs] = useState(SPRINT_MS);
  const [skipReady, setSkipReady] = useState(true);
  const [report, setReport] = useState<MathReport | null>(null);
  const session = useRef<Session | null>(null);
  const arena = useRef<HTMLElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const running = problem !== null;

  useLayoutEffect(() => {
    if (problem && session.current?.problem === problem) session.current.problemAt = performance.now();
  }, [problem]);
  useEffect(() => { if (running) arena.current?.focus({ preventScroll: true }); }, [running]);

  const finish = useCallback((now: number) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    const elapsedMs = now - current.startedAt;
    const attempts = current.madeMistake ? [
      ...current.attempts,
      { operation: current.problem.operation, seconds: (now - current.problemAt) / 1000, solved: false, firstTry: false },
    ] : current.attempts;
    const result = summarize(current.difficulty, current.mode, attempts);
    const best = current.mode === 'speedrun' && current.solved === SPEEDRUN_TARGET && saveBest(current.difficulty, elapsedMs);
    if (best) setPersonalBest(elapsedMs);
    setProblem(null);
    setReport({ result, elapsedMs, personalBest: best });
    if (attempts.length) saveResult(mathResult(result, elapsedMs));
  }, [saveResult]);

  const tick = useCallback(() => {
    const current = session.current;
    if (!current) return;
    const now = performance.now();
    const elapsed = now - current.startedAt;
    const ms = current.mode === 'sprint' ? sprintRemaining(elapsed, current.bonuses) : elapsed;
    setTimeMs(ms);
    setSkipReady(now >= current.skipReadyAt);
    if (current.mode === 'sprint' && ms === 0) finish(now);
  }, [finish]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [running, tick]);

  const start = () => {
    if (session.current || tutorial.open) return;
    const nextProblem = createProblemSource(difficulty);
    const first = nextProblem();
    const now = performance.now();
    session.current = {
      difficulty, mode, nextProblem, problem: first, startedAt: now, problemAt: now,
      skipReadyAt: now, input: '', madeMistake: false, attempts: [], solved: 0, streak: 0, bonuses: 0,
    };
    setReport(null);
    setProblem(first);
    setInput('');
    setWrong(false);
    setMessage('');
    setStreak(0);
    setSolved(0);
    setSkipReady(true);
    setTimeMs(mode === 'sprint' ? SPRINT_MS : 0);
  };

  const advance = (current: Session, now: number, correct: boolean) => {
    const firstTry = correct && !current.madeMistake;
    current.attempts.push({
      operation: current.problem.operation, seconds: (now - current.problemAt) / 1000, solved: correct, firstTry,
    });
    current.madeMistake = false;
    if (correct) current.solved++;
    current.streak = firstTry ? current.streak + 1 : 0;
    const bonus = current.mode === 'sprint' && earnsBonus(current.streak);
    if (bonus) {
      current.bonuses++;
      setTimeMs(sprintRemaining(now - current.startedAt, current.bonuses));
    }
    setSolved(current.solved);
    setStreak(current.streak);
    if (current.mode === 'speedrun' && current.solved === SPEEDRUN_TARGET) {
      finish(now);
      return;
    }
    current.problem = current.nextProblem();
    current.problemAt = now;
    current.input = '';
    setProblem(current.problem);
    setInput('');
    setWrong(false);
    setMessage(bonus ? `Correct. +${BONUS_MS / 1000}s streak bonus!` : correct ? 'Correct' : 'Skipped');
  };

  const playKey = (key: string) => {
    const current = session.current;
    if (!current) return;
    const now = performance.now();
    if (current.mode === 'sprint' && sprintRemaining(now - current.startedAt, current.bonuses) === 0) {
      finish(now);
      return;
    }
    if (key === 'Tab') {
      if (now < current.skipReadyAt) return;
      current.skipReadyAt = now + SKIP_COOLDOWN_MS;
      setSkipReady(false);
      advance(current, now, false);
      return;
    }
    const next = editAnswer(current.input, key);
    if (next === current.input) return;
    current.input = next;
    const state = answerState(next, current.problem.answer);
    if (state === 'correct') {
      advance(current, now, true);
      return;
    }
    if (state === 'wrong') {
      current.madeMistake = true;
      current.streak = 0;
      setStreak(0);
    }
    setInput(next);
    setWrong(state === 'wrong');
    setMessage(state === 'wrong' ? 'Try again, or skip this equation.' : '');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') {
      // A Tab from the focused round panel also moves focus normally to preserve keyboard navigation.
      if (event.target === arena.current && !event.shiftKey) playKey('Tab');
      return;
    }
    if (!/^[0-9-]$/.test(event.key) && event.key !== 'Backspace') return;
    event.preventDefault();
    playKey(event.key);
  };

  const exit = () => {
    session.current = null;
    setProblem(null);
    setReport(null);
    window.requestAnimationFrame(() => startButton.current?.focus());
  };
  const chooseDifficulty = (option: Difficulty) => {
    setDifficulty(option);
    setPersonalBest(loadBest(option));
  };

  const clock = mode === 'sprint' ? formatClock(Math.ceil(timeMs / 1000) * 1000) : formatClock(timeMs, true);
  return (
    <>
      {!running && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Mental Math Sprint" steps={LESSON} open={tutorial.open}
        onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {problem ? (
        <section ref={arena} tabIndex={0} onKeyDown={onKeyDown} aria-label="Mental Math round"
          className="game-math-round rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <header className="game-round-header flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5">
            <div>
              <p className="text-xs text-muted-foreground">{MODE_LABELS[mode]}</p>
              <p className="font-semibold tabular-nums text-primary" data-testid="math-solved">{solved}{mode === 'speedrun' ? ` / ${SPEEDRUN_TARGET}` : ''} solved</p>
            </div>
            <p role="timer" aria-label={`${clock} ${mode === 'sprint' ? 'remaining' : 'elapsed'}`}
              className="font-mono text-2xl font-semibold tabular-nums text-primary" data-testid="math-timer">{clock}</p>
          </header>
          <StreakProgressBar mode={mode} streak={streak} />
          <EquationDisplay problem={problem} answer={input} wrong={wrong} />
          <p role="status" className={`game-math-feedback min-h-5 text-center text-sm ${wrong ? 'text-destructive' : 'text-muted-foreground'}`} data-testid="math-feedback">
            {message || (tutorial.bar.tips ? TIPS[problem.operation] : '')}
          </p>
          <div className="game-math-pad space-y-2">
            <NumericKeypad onKey={playKey} />
            <div className="mx-auto flex max-w-md items-center justify-between gap-2">
              <Button variant="ghost" className="min-h-11" onClick={exit}>Quit round</Button>
              <Button variant="outline" className="min-h-11" disabled={!skipReady} onClick={() => playKey('Tab')} data-testid="button-math-skip">Skip</Button>
            </div>
          </div>
        </section>
      ) : (
        <section className="game-settings game-math-settings ink-card" aria-label="Mental Math settings">
          <div className="game-math-compact-options">
            <label>Difficulty
              <select value={difficulty} onChange={(event) => chooseDifficulty(event.target.value as Difficulty)}>
                {(Object.keys(DIFFICULTIES) as Difficulty[]).map((option) => <option key={option} value={option}>{DIFFICULTIES[option].label}</option>)}
              </select>
            </label>
            <label>Game mode
              <select value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
                {(['sprint', 'speedrun'] as const).map((option) => <option key={option} value={option}>{MODE_LABELS[option]}</option>)}
              </select>
            </label>
            {mode === 'speedrun' && personalBest !== null && <p className="text-xs text-muted-foreground">Personal best {formatClock(personalBest, true)}</p>}
          </div>
          <fieldset className="game-math-wide-options grid gap-2">
            <legend className="mb-2 text-sm font-semibold text-primary">Difficulty</legend>
            {(Object.keys(DIFFICULTIES) as Difficulty[]).map((option) => (
              <label key={option} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-secondary">
                <input type="radio" name="math-difficulty" value={option} checked={difficulty === option}
                  onChange={() => chooseDifficulty(option)} className="accent-primary" />
                <span><strong className="block text-sm text-primary">{DIFFICULTIES[option].label}</strong><span className="block text-xs text-muted-foreground">{DIFFICULTIES[option].description}</span></span>
              </label>
            ))}
          </fieldset>
          <fieldset className="game-math-wide-options grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-primary">Game mode</legend>
            {(['sprint', 'speedrun'] as const).map((option) => (
              <label key={option} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-secondary">
                <input type="radio" name="math-mode" value={option} checked={mode === option} onChange={() => setMode(option)} className="accent-primary" />
                <span><strong className="block text-sm text-primary">{MODE_LABELS[option]}</strong><span className="block text-xs text-muted-foreground">
                  {option === 'sprint' ? 'Solve as many as you can.' : personalBest === null ? 'Solve 20 against the clock.' : `Personal best ${formatClock(personalBest, true)}`}
                </span></span>
              </label>
            ))}
          </fieldset>
          {tutorial.bar.tips && <CoachTip>Start with Easy. Build up your speed once you can answer accurately.</CoachTip>}
          <Button ref={startButton} className="min-h-11 w-full sm:w-auto" onClick={start} data-testid="button-math-start">Start {mode === 'sprint' ? 'Sprint' : 'Speedrun'}</Button>
        </section>
      )}
      <MathReportModal report={report} onClose={exit} onReplay={start} />
    </>
  );
}
