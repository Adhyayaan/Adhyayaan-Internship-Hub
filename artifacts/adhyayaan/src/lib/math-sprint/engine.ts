export type Difficulty = 'warm-up' | 'standard' | 'olympiad';
export type Mode = 'sprint' | 'speedrun';
export const OPERATIONS = ['addition', 'subtraction', 'multiplication', 'division'] as const;
export type Operation = typeof OPERATIONS[number];
export type Problem = { expression: string; answer: number; operation: Operation };
export type Attempt = { operation: Operation; seconds: number; solved: boolean; firstTry: boolean };
type OperationStats = { attempted: number; accuracy: number | null; avgSecondsPerQuestion: number | null };
export type GameOver = {
  difficulty: Difficulty; mode: Mode; solvedCount: number; accuracy: number;
  avgSecondsPerQuestion: number | null; operationBreakdown: Record<Operation, OperationStats>;
};

export const SPRINT_MS = 120_000;
export const SPEEDRUN_TARGET = 20;
export const BONUS_EVERY = 5;
export const BONUS_MS = 2000;
export const SKIP_COOLDOWN_MS = 1600;
/** The ids predate the Easy, Medium and Hard names; saved best times use them. */
export const DIFFICULTIES = {
  'warm-up': { level: 'easy', label: 'Easy', description: 'Grades 4–6 · sums, differences and times tables' },
  standard: { level: 'medium', label: 'Medium', description: 'Grades 7–10 · two-step expressions, percentages and division' },
  olympiad: { level: 'hard', label: 'Hard', description: 'Advanced · missing operands, squares, roots and chains' },
} as const;
export const MODE_LABELS: Record<Mode, string> = { sprint: '2-Minute Sprint', speedrun: '20-Question Speedrun' };

type Integer = (min: number, max: number) => number;
type Template = (int: Integer) => Problem;
const templates: Record<Difficulty, readonly Template[]> = {
  'warm-up': [
    (int) => {
      const a = int(2, 98), b = int(2, 100 - a);
      return { expression: `${a} + ${b}`, answer: a + b, operation: 'addition' };
    },
    (int) => {
      const a = int(2, 100), b = int(1, a);
      return { expression: `${a} − ${b}`, answer: a - b, operation: 'subtraction' };
    },
    (int) => {
      const a = int(2, 12), b = int(2, 12);
      return { expression: `${a} × ${b}`, answer: a * b, operation: 'multiplication' };
    },
  ],
  standard: [
    (int) => {
      const a = int(4, 24), b = int(2, 9), c = int(5, 70);
      return { expression: `(${a} × ${b}) − ${c}`, answer: a * b - c, operation: 'subtraction' };
    },
    (int) => {
      const a = int(4, 24), b = int(2, 9), c = int(5, 60);
      return { expression: `${c} + ${a} × ${b}`, answer: c + a * b, operation: 'addition' };
    },
    (int) => {
      const percent = [5, 10, 20, 25, 40, 50, 75][int(0, 6)]!;
      const whole = int(2, 25) * 20;
      return { expression: `${percent}% of ${whole}`, answer: percent * whole / 100, operation: 'multiplication' };
    },
    (int) => {
      const divisor = int(3, 16), answer = int(4, 24);
      return { expression: `${divisor * answer} ÷ ${divisor}`, answer, operation: 'division' };
    },
  ],
  olympiad: [
    (int) => {
      const answer = int(4, 45), factor = int(3, 15), offset = int(8, 55);
      return { expression: `? × ${factor} + ${offset} = ${answer * factor + offset}`, answer, operation: 'multiplication' };
    },
    (int) => {
      const base = int(12, 35);
      return { expression: `${base}²`, answer: base * base, operation: 'multiplication' };
    },
    (int) => {
      const root = int(12, 36);
      return { expression: `√${root * root}`, answer: root, operation: 'division' };
    },
    (int) => {
      const a = int(12, 90), b = int(12, 95), c = int(30, 150), d = int(12, 95);
      return { expression: `${a} + ${b} − ${c} + ${d}`, answer: a + b - c + d, operation: 'addition' };
    },
    (int) => {
      const a = int(10, 30), b = int(5, 17), c = int(25, 185), d = int(10, 90);
      return { expression: `${a} × ${b} − ${c} − ${d}`, answer: a * b - c - d, operation: 'subtraction' };
    },
  ],
};

export function createProblemSource(difficulty: Difficulty, random = Math.random) {
  const list = templates[difficulty];
  const int: Integer = (min, max) => min + Math.floor(random() * (max - min + 1));
  let previous = '';
  return (): Problem => {
    const index = int(0, list.length - 1);
    let problem = list[index]!(int);
    if (problem.expression === previous) problem = list[(index + 1) % list.length]!(int);
    previous = problem.expression;
    return problem;
  };
}

export function editAnswer(value: string, key: string) {
  if (key === 'Backspace') return value.slice(0, -1);
  if (key === '-') return value.startsWith('-') ? value.slice(1) : `-${value}`;
  return /^\d$/.test(key) && value.replace('-', '').length < 5 ? value + key : value;
}

export function answerState(value: string, answer: number): 'pending' | 'correct' | 'wrong' {
  if (value === String(answer)) return 'correct';
  return value.replace('-', '').length >= String(Math.abs(answer)).length ? 'wrong' : 'pending';
}

export const sprintRemaining = (elapsedMs: number, bonuses: number) => Math.max(0, SPRINT_MS + bonuses * BONUS_MS - elapsedMs);
export const earnsBonus = (streak: number) => streak > 0 && streak % BONUS_EVERY === 0;

const mean = (attempts: readonly Attempt[]) => attempts.length
  ? Math.round(attempts.reduce((sum, item) => sum + item.seconds, 0) / attempts.length * 100) / 100
  : null;

export function summarize(difficulty: Difficulty, mode: Mode, attempts: readonly Attempt[]): GameOver {
  const accuracy = (items: readonly Attempt[]) => Math.round(items.filter((item) => item.firstTry).length / items.length * 100);
  const operationBreakdown = Object.fromEntries(OPERATIONS.map((operation) => {
    const items = attempts.filter((attempt) => attempt.operation === operation);
    return [operation, { attempted: items.length, accuracy: items.length ? accuracy(items) : null, avgSecondsPerQuestion: mean(items) }];
  })) as GameOver['operationBreakdown'];
  return {
    difficulty, mode, solvedCount: attempts.filter((attempt) => attempt.solved).length,
    accuracy: attempts.length ? accuracy(attempts) : 0, avgSecondsPerQuestion: mean(attempts), operationBreakdown,
  };
}

const bestKey = (difficulty: Difficulty) => `adhyayaan.math-sprint.best.${difficulty}`;
export function loadBest(difficulty: Difficulty, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage) {
  try {
    const ms = Number(storage?.getItem(bestKey(difficulty)));
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  } catch { return null; }
}

export function saveBest(difficulty: Difficulty, ms: number, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage) {
  const previous = loadBest(difficulty, storage);
  if (previous !== null && previous <= ms) return false;
  try {
    if (!storage) return false;
    storage.setItem(bestKey(difficulty), String(ms));
    return true;
  } catch { return false; }
}

export function formatClock(ms: number, tenths = false) {
  const seconds = Math.floor(ms / 1000);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return tenths ? `${clock}.${Math.floor(ms / 100) % 10}` : clock;
}
