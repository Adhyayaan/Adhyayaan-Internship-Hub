/**
 * Dual N-Back engine: sequences with controlled match rates, scoring and the adaptive rule.
 * Scoring follows the common Brain Workshop convention: accuracy = hits / (hits + misses + false alarms),
 * so pressing on every trial is not rewarded and correct rejections do not inflate the score.
 */
import type { Difficulty } from '../games/difficulty.ts';

export type Channel = 'position' | 'audio';
export type PlayMode = 'dual' | 'position' | 'audio';
export type FeedbackMode = 'training' | 'exam';
export type SpeedId = 'slow' | 'standard' | 'fast';

export const LETTERS = ['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T'] as const;
export type Letter = (typeof LETTERS)[number];
export const SPEEDS: { id: SpeedId; label: string; ms: number }[] = [
  { id: 'slow', label: 'Slow', ms: 3500 }, { id: 'standard', label: 'Standard', ms: 3000 }, { id: 'fast', label: 'Fast', ms: 2200 },
];
/** What picking a level sets. The settings can still change N and speed one by one. */
export const LEVELS: Record<Difficulty, { n: number; speed: SpeedId }> = {
  easy: { n: 1, speed: 'slow' }, medium: { n: 2, speed: 'standard' }, hard: { n: 3, speed: 'fast' },
};
export const difficultyOf = (n: number): Difficulty => (n <= 1 ? 'easy' : n === 2 ? 'medium' : 'hard');
/** How long the square stays lit. */
export const STIMULUS_MS = 500;
export const BASE_TRIALS = 20;
export const MIN_N = 1, MAX_MANUAL_N = 6, MAX_N = 9;
export const ADVANCE_AT = 80, FALL_BELOW = 50;

export type Sequence = { n: number; positions: number[]; letters: Letter[]; positionMatch: boolean[]; audioMatch: boolean[] };

type Rng = () => number;
const pick = <T,>(items: readonly T[], rng: Rng) => items[Math.floor(rng() * items.length)]!;
function sample(pool: number[], k: number, rng: Rng) {
  const a = pool.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, k);
}

export const channelsOf = (mode: PlayMode): Channel[] => (mode === 'dual' ? ['position', 'audio'] : [mode]);

/**
 * 20 + N trials. Of the 20 trials that can match, 5–6 are position matches (25–30%), 5–6 are letter matches,
 * and 2 of those (10%) are dual matches. Every other trial is forced to differ from N back, so there are
 * no accidental extra matches.
 */
export function generateSequence(n: number, rng: Rng = Math.random): Sequence {
  const total = BASE_TRIALS + n;
  const scoreable = Array.from({ length: BASE_TRIALS }, (_, k) => k + n);
  const dualCount = 2;
  const posCount = 5 + Math.floor(rng() * 2);
  const audCount = 5 + Math.floor(rng() * 2);
  const shuffledIdx = sample(scoreable, BASE_TRIALS, rng);
  const dual = shuffledIdx.slice(0, dualCount);
  const posOnly = shuffledIdx.slice(dualCount, dualCount + posCount - dualCount);
  const audOnly = shuffledIdx.slice(posCount, posCount + audCount - dualCount);
  const positionMatch = new Array<boolean>(total).fill(false);
  const audioMatch = new Array<boolean>(total).fill(false);
  for (const i of [...dual, ...posOnly]) positionMatch[i] = true;
  for (const i of [...dual, ...audOnly]) audioMatch[i] = true;

  const positions: number[] = [];
  const letters: Letter[] = [];
  const cells = Array.from({ length: 9 }, (_, k) => k);
  for (let i = 0; i < total; i++) {
    if (i < n) { positions.push(pick(cells, rng)); letters.push(pick(LETTERS, rng)); continue; }
    positions.push(positionMatch[i] ? positions[i - n]! : pick(cells.filter((c) => c !== positions[i - n]), rng));
    letters.push(audioMatch[i] ? letters[i - n]! : pick(LETTERS.filter((l) => l !== letters[i - n]), rng));
  }
  return { n, positions, letters, positionMatch, audioMatch };
}

export type Response = { position: boolean; audio: boolean };
export type Outcome = 'hit' | 'falseAlarm' | 'miss' | 'correctRejection';
export const outcome = (isMatch: boolean, pressed: boolean): Outcome => (isMatch ? (pressed ? 'hit' : 'miss') : pressed ? 'falseAlarm' : 'correctRejection');

export type ChannelScore = { hits: number; misses: number; falseAlarms: number; correctRejections: number; matches: number; accuracy: number };

export function scoreChannel(seq: Sequence, responses: Response[], channel: Channel): ChannelScore {
  const s = { hits: 0, misses: 0, falseAlarms: 0, correctRejections: 0, matches: 0, accuracy: 0 };
  const matches = channel === 'position' ? seq.positionMatch : seq.audioMatch;
  for (let i = seq.n; i < matches.length; i++) {
    const o = outcome(matches[i]!, !!responses[i]?.[channel]);
    if (matches[i]) s.matches++;
    if (o === 'hit') s.hits++; else if (o === 'miss') s.misses++; else if (o === 'falseAlarm') s.falseAlarms++; else s.correctRejections++;
  }
  const scored = s.hits + s.misses + s.falseAlarms;
  s.accuracy = scored ? Math.round((100 * s.hits) / scored) : 100;
  return s;
}

export type Verdict = { next: number; change: 'up' | 'down' | 'stay'; message: string };
/** Brain Workshop's rule: every channel at 80% or better moves up; any channel under 50% moves down. */
export function adapt(n: number, accuracies: number[]): Verdict {
  if (accuracies.every((a) => a >= ADVANCE_AT) && n < MAX_N) return { next: n + 1, change: 'up', message: `Every channel was ${ADVANCE_AT}% or better. Move up to ${n + 1}-back.` };
  if (accuracies.some((a) => a < FALL_BELOW) && n > MIN_N) return { next: n - 1, change: 'down', message: `A channel fell below ${FALL_BELOW}%. Step down to ${n - 1}-back and build up again.` };
  const lowest = Math.min(...accuracies);
  return {
    next: n, change: 'stay',
    message: lowest >= ADVANCE_AT ? `You are at the top level (${n}-back). Keep it steady.` : lowest < FALL_BELOW ? `Stay at 1-back until both channels pass ${FALL_BELOW}%.` : `Stay at ${n}-back. Reach ${ADVANCE_AT}% on every channel to move up.`,
  };
}

export type SessionReport = { nLevel: number; visualAccuracy: number | null; audioAccuracy: number | null; overallScore: number; duration: number };
export function sessionReport(seq: Sequence, responses: Response[], mode: PlayMode, durationMs: number): { report: SessionReport; position: ChannelScore | null; audio: ChannelScore | null } {
  const position = mode === 'audio' ? null : scoreChannel(seq, responses, 'position');
  const audio = mode === 'position' ? null : scoreChannel(seq, responses, 'audio');
  const accs = [position?.accuracy, audio?.accuracy].filter((a): a is number => a !== undefined);
  return {
    report: {
      nLevel: seq.n, visualAccuracy: position?.accuracy ?? null, audioAccuracy: audio?.accuracy ?? null,
      overallScore: Math.round(accs.reduce((a, b) => a + b, 0) / accs.length), duration: Math.round(durationMs / 1000),
    },
    position, audio,
  };
}

/* ------------------------------------------------------------------ */
/* Preferences                                                          */
/* ------------------------------------------------------------------ */

export type Prefs = { n: number; adaptive: boolean; speed: SpeedId; mode: PlayMode; feedback: FeedbackMode; muted: boolean; volume: number };
export const DEFAULT_PREFS: Prefs = { n: 2, adaptive: true, speed: 'standard', mode: 'dual', feedback: 'training', muted: false, volume: 0.9 };
const PREFS_KEY = 'adhyayaan.nback.prefs';
export function loadPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Prefs {
  try {
    const r = JSON.parse(storage?.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    if (!r) return DEFAULT_PREFS;
    const n = Number(r.n);
    return {
      n: Number.isInteger(n) && n >= MIN_N && n <= MAX_N ? n : DEFAULT_PREFS.n,
      adaptive: r.adaptive !== false,
      speed: SPEEDS.some((s) => s.id === r.speed) ? r.speed! : 'standard',
      mode: r.mode === 'position' || r.mode === 'audio' ? r.mode : 'dual',
      feedback: r.feedback === 'exam' ? 'exam' : 'training',
      muted: r.muted === true,
      volume: typeof r.volume === 'number' && r.volume >= 0 && r.volume <= 1 ? r.volume : DEFAULT_PREFS.volume,
    };
  } catch { return DEFAULT_PREFS; }
}
export function savePrefs(p: Prefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* optional */ }
}
