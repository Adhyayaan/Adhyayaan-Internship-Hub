import type { Difficulty } from '../games/difficulty.ts';

export const COLORS = [
  { id: 'red', label: 'Red', ink: '#b42318', key: 'r' },
  { id: 'blue', label: 'Blue', ink: '#1745ad', key: 'b' },
  { id: 'green', label: 'Green', ink: '#146c43', key: 'g' },
  { id: 'yellow', label: 'Yellow', ink: '#805900', key: 'y' },
] as const;

export type Color = typeof COLORS[number]['id'];
export type Mode = 'blitz' | 'precision';
export type Rule = 'ink' | 'word';
export type Trial = { word: Color; ink: Color; rule: Rule; congruent: boolean };
export type Answer = { correct: boolean; congruent: boolean; reactionMs: number };
export type GameOver = {
  mode: Mode;
  score: number;
  accuracy: number;
  avgReactionMs: number | null;
  interferenceMs: number | null;
  bestStreak: number;
};

export const BLITZ_MS = 60_000;
export const PRECISION_TRIALS = 30;
export const PENALTY_MS = 1000;
export const MODE_LABELS: Record<Mode, string> = { blitz: '60-Second Blitz', precision: '30-Trial Precision' };
export const RULE_LABELS: Record<Rule, string> = { ink: 'Tap ink color', word: 'Tap word meaning' };

export const LEVEL_DETAILS: Record<Difficulty, string> = {
  easy: 'Words and ink often match.',
  medium: 'Words and ink rarely match.',
  hard: 'The rule also switches between ink color and word meaning.',
};

const pairs = COLORS.flatMap(({ id: word }) =>
  COLORS.map(({ id: ink }) => ({ word, ink, congruent: word === ink })));

export function createTrialSource(difficulty: Difficulty, random = Math.random) {
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)]!;
  const matching = difficulty === 'easy' ? 6 : 3;
  let mix: boolean[] = [];
  let previous: Trial | undefined;
  let rule: Rule = 'ink';
  const switchInterval = () => 4 + Math.floor(random() * 4);
  let untilSwitch = difficulty === 'hard' ? switchInterval() : Infinity;

  return (): Trial => {
    if (mix.length === 0) {
      // Each shuffled block of ten has a fixed number of congruent trials.
      mix = Array.from({ length: 10 }, (_, i) => i < matching);
      for (let i = mix.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [mix[i], mix[j]] = [mix[j]!, mix[i]!];
      }
    }
    if (untilSwitch === 0) {
      rule = rule === 'ink' ? 'word' : 'ink';
      untilSwitch = switchInterval();
    }
    untilSwitch--;
    const congruent = mix.pop()!;
    const pair = pick(pairs.filter((candidate) => candidate.congruent === congruent &&
      (candidate.word !== previous?.word || candidate.ink !== previous?.ink)));
    previous = { ...pair, rule };
    return previous;
  };
}

export function answerColor(trial: Trial): Color {
  return trial.rule === 'word' ? trial.word : trial.ink;
}

export function colorForKey(key: string): Color | undefined {
  return COLORS.find((color, index) => key === String(index + 1) || key.toLowerCase() === color.key)?.id;
}

export const multiplier = (streak: number) => Math.min(3, 1 + Math.floor(streak / 3));

export function clockMs(mode: Mode, elapsedMs: number, errors: number) {
  const adjusted = elapsedMs + errors * PENALTY_MS;
  return mode === 'blitz' ? Math.max(0, BLITZ_MS - adjusted) : adjusted;
}

export function summarize(mode: Mode, answers: readonly Answer[]): {
  result: GameOver; congruentMs: number | null; incongruentMs: number | null; correct: number;
} {
  const correct = answers.filter((answer) => answer.correct);
  const mean = (sample: readonly Answer[]) => sample.length
    ? sample.reduce((total, answer) => total + answer.reactionMs, 0) / sample.length
    : null;
  const congruent = mean(correct.filter((answer) => answer.congruent));
  const incongruent = mean(correct.filter((answer) => !answer.congruent));
  let score = 0, streak = 0, bestStreak = 0;
  for (const answer of answers) {
    streak = answer.correct ? streak + 1 : 0;
    if (answer.correct) score += multiplier(streak);
    bestStreak = Math.max(bestStreak, streak);
  }
  const round = (value: number | null) => value === null ? null : Math.round(value);
  return {
    result: {
      mode, score, accuracy: answers.length ? Math.round(correct.length / answers.length * 100) : 0,
      avgReactionMs: round(mean(correct)),
      interferenceMs: congruent === null || incongruent === null ? null : Math.round(incongruent - congruent),
      bestStreak,
    },
    congruentMs: round(congruent), incongruentMs: round(incongruent), correct: correct.length,
  };
}
