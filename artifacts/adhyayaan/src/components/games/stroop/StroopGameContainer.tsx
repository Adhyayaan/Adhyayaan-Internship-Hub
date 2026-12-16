import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  answerColor, BLITZ_MS, clockMs, colorForKey, createTrialSource, MODE_LABELS, PRECISION_TRIALS, summarize,
  type Answer, type Color, type GameOver, type Mode, type Trial,
} from '@/lib/stroop/engine';
import { CoachTip, GameTutorial, LearnBar, type TutorialStep } from '../GameTutorial';
import { useGameTutorial } from '@/lib/games/use-game-tutorial';
import { ColorResponsePad } from './ColorResponsePad';
import { ComboStreakBadge } from './ComboStreakBadge';
import { StimulusWordCard } from './StimulusWordCard';
import { StroopAnalyticsModal, type StroopReport } from './StroopAnalyticsModal';

const LESSON: TutorialStep[] = [
  {
    title: 'Choose the ink color',
    body: <p>If you see <strong className="text-[#1745ad]">RED</strong> printed in blue, choose <strong>Blue</strong>. If the word and ink match, choose their shared color.</p>,
  },
  {
    title: 'Answer with a tap or a key',
    body: <p>Tap a labeled color or use <strong>1–4</strong> or <strong>R, B, G, Y</strong>. Correct answers build your streak. Each mistake costs one second.</p>,
  },
  {
    title: 'Watch for the rule switch',
    body: <p>With <strong>Rule switcher</strong> on, the badge sometimes says <strong>Tap word meaning</strong>. Then <strong className="text-[#1745ad]">RED</strong> printed in blue means choose <strong>Red</strong>.</p>,
  },
];
const FEEDBACK_MS = 260;
type Session = {
  mode: Mode;
  startedAt: number;
  shownAt: number | null;
  nextTrial: () => Trial;
  answers: Answer[];
  errors: number;
  streak: number;
};

export function StroopGameContainer({ onGameOver }: { onGameOver?: (result: GameOver) => void }) {
  const tutorial = useGameTutorial('stroop');
  const [mode, setMode] = useState<Mode>('blitz');
  const [advanced, setAdvanced] = useState(false);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [seconds, setSeconds] = useState(60);
  const [answered, setAnswered] = useState(0);
  const [streak, setStreak] = useState(0);
  const [report, setReport] = useState<StroopReport | null>(null);
  const session = useRef<Session | null>(null);
  const feedbackTimer = useRef<number | undefined>(undefined);
  const arena = useRef<HTMLElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const running = trial !== null;

  useLayoutEffect(() => {
    if (trial && session.current) session.current.shownAt = performance.now();
  }, [trial]);
  useEffect(() => { if (running) arena.current?.focus(); }, [running]);
  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  const finish = useCallback((now: number) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    window.clearTimeout(feedbackTimer.current);
    const summary = summarize(current.mode, current.answers);
    setTrial(null);
    setFeedback(null);
    setReport({
      ...summary,
      answered: current.answers.length,
      elapsedMs: clockMs('precision', now - current.startedAt, current.errors),
    });
    onGameOver?.(summary.result);
  }, [onGameOver]);

  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => {
      const current = session.current;
      if (!current) return;
      const now = performance.now();
      const ms = clockMs(current.mode, now - current.startedAt, current.errors);
      setSeconds(current.mode === 'blitz' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
      if (current.mode === 'blitz' && ms === 0) finish(now);
    }, 100);
    return () => window.clearInterval(tick);
  }, [finish, running]);

  const start = () => {
    if (session.current || tutorial.open) return;
    const nextTrial = createTrialSource(advanced);
    session.current = { mode, startedAt: performance.now(), shownAt: null, nextTrial, answers: [], errors: 0, streak: 0 };
    setReport(null);
    setAnswered(0);
    setStreak(0);
    setFeedback(null);
    setSeconds(mode === 'blitz' ? BLITZ_MS / 1000 : 0);
    setTrial(nextTrial());
  };

  const answer = useCallback((color: Color) => {
    const current = session.current;
    if (!trial || !current || current.shownAt === null) return;
    const now = performance.now();
    const elapsed = now - current.startedAt;
    if (current.mode === 'blitz' && clockMs(current.mode, elapsed, current.errors) === 0) {
      finish(now);
      return;
    }
    const correct = color === answerColor(trial);
    current.answers.push({ correct, congruent: trial.congruent, reactionMs: now - current.shownAt });
    current.shownAt = null;
    current.streak = correct ? current.streak + 1 : 0;
    if (!correct) current.errors++;
    const ms = clockMs(current.mode, elapsed, current.errors);
    setSeconds(current.mode === 'blitz' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
    setStreak(current.streak);
    setAnswered(current.answers.length);
    if (current.mode === 'blitz' ? ms === 0 : current.answers.length === PRECISION_TRIALS) {
      finish(now);
      return;
    }
    setFeedback(correct ? 'correct' : 'wrong');
    feedbackTimer.current = window.setTimeout(() => {
      if (session.current !== current) return;
      setFeedback(null);
      setTrial(current.nextTrial());
    }, FEEDBACK_MS);
  }, [finish, trial]);

  useEffect(() => {
    if (!running) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        target?.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      const color = colorForKey(event.key);
      if (!color) return;
      event.preventDefault();
      answer(color);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answer, running]);

  const endRound = () => {
    session.current = null;
    window.clearTimeout(feedbackTimer.current);
    setTrial(null);
    setFeedback(null);
    window.requestAnimationFrame(() => startButton.current?.focus());
  };
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <>
      {!running && <LearnBar {...tutorial.bar} />}
      <GameTutorial title="Learn Stroop" steps={LESSON} open={tutorial.open} onOpenChange={tutorial.onOpenChange} onFinish={tutorial.onFinish} finishLabel="Choose a mode" />
      {trial ? (
        <section ref={arena} tabIndex={-1} aria-label="Stroop round" className="game-stroop-round outline-none">
          <header className="game-round-header flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3">
            <div>
              <p className="text-xs text-muted-foreground">{MODE_LABELS[mode]}</p>
              <p className="font-semibold tabular-nums text-primary" data-testid="stroop-progress">
                {mode === 'precision' ? `${answered} / ${PRECISION_TRIALS} answered` : `${answered} answered`}
              </p>
            </div>
            <ComboStreakBadge streak={streak} />
            <p role="timer" aria-label={`${time} ${mode === 'blitz' ? 'remaining' : 'elapsed'}`}
              className="font-mono text-2xl font-semibold tabular-nums text-primary" data-testid="stroop-timer">{time}</p>
          </header>
          <StimulusWordCard trial={trial} feedback={feedback} />
          <ColorResponsePad locked={feedback !== null} onAnswer={answer} />
          <p role="status" className={`game-stroop-feedback min-h-6 text-center text-sm ${feedback === 'wrong' ? 'text-destructive' : 'text-muted-foreground'}`}>
            {feedback === 'wrong' ? `Wrong color. ${mode === 'blitz' ? '1 second lost.' : '1 second added.'}`
              : feedback === 'correct' ? 'Correct' : tutorial.bar.tips ? (trial.rule === 'ink' ? 'Look at the color of the letters.' : 'Choose the color that the word names.') : ''}
          </p>
          <Button variant="ghost" className="game-stroop-quit min-h-11 justify-self-start" onClick={endRound}>Quit round</Button>
        </section>
      ) : (
        <section className="game-settings ink-card" aria-label="Stroop settings">
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-primary">Game mode</legend>
            {(['blitz', 'precision'] as const).map((option) => (
              <label key={option} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-secondary">
                <input type="radio" name="stroop-mode" value={option} checked={mode === option} onChange={() => setMode(option)} className="accent-primary" />
                <span><strong className="block text-sm text-primary">{MODE_LABELS[option]}</strong><span className="block text-xs text-muted-foreground">
                  {option === 'blitz' ? 'Answer as many as you can before time runs out.' : 'Answer all 30 with as few mistakes as possible.'}
                </span></span>
              </label>
            ))}
          </fieldset>
          <label className="flex min-h-11 items-center justify-between gap-3">
            <span><strong className="block text-sm text-primary">Rule switcher</strong><span className="text-xs text-muted-foreground">Advanced mode switches between ink color and word meaning.</span></span>
            <Switch checked={advanced} onCheckedChange={setAdvanced} />
          </label>
          {tutorial.bar.tips && <CoachTip>For your first round, try Precision with the rule switcher off.</CoachTip>}
          <Button ref={startButton} className="min-h-11 w-full sm:w-auto" onClick={start} data-testid="button-stroop-start">Start {mode === 'blitz' ? 'Blitz' : 'Precision'}</Button>
        </section>
      )}
      <StroopAnalyticsModal report={report} onClose={() => {
        setReport(null);
        window.requestAnimationFrame(() => startButton.current?.focus());
      }} />
    </>
  );
}
