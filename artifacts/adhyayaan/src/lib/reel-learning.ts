// The reels learning loop in the browser: when a reel counts as watched or finished, and where its next step leads. No React here, so it can be tested alone.

export type ReelEvent = 'view' | 'complete';
export type LinkedResource = { type: 'lesson' | 'practice'; id: string; courseId: string; title: string; ctaLabel: string };

/** Seconds of actual play before a reel counts as watched. */
export const VIEW_AFTER_SECONDS = 2;
/** Share of the reel played before it counts as finished. */
export const COMPLETE_AT = 0.9;
/** A jump in the playhead bigger than this is a seek or a reload, not play. */
const MAX_STEP = 1.5;

export type WatchState = { played: number; last: number | null; viewed: boolean; completed: boolean };

export const newWatchState = (alreadyWatched = false): WatchState => ({ played: 0, last: null, viewed: alreadyWatched, completed: alreadyWatched });

/**
 * One timeupdate from the player. Adds the time actually played (seeks and loops add nothing), and returns the events that became true:
 * "view" after 2 seconds of play, "complete" at 90% or when the reel loops back from its end. Each event is returned once per state.
 */
export function watchStep(state: WatchState, currentTime: number, duration: number): { state: WatchState; events: ReelEvent[] } {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(currentTime)) return { state, events: [] };
  const next = { ...state };
  const events: ReelEvent[] = [];
  const step = state.last === null ? 0 : currentTime - state.last;
  const looped = state.last !== null && step < -1 && state.last >= duration * 0.8;
  if (step > 0 && step <= MAX_STEP) next.played += step;
  next.last = currentTime;
  if (!next.viewed && next.played >= Math.min(VIEW_AFTER_SECONDS, duration * 0.5)) { next.viewed = true; events.push('view'); }
  if (next.viewed && !next.completed && (currentTime / duration >= COMPLETE_AT || looped)) { next.completed = true; events.push('complete'); }
  return { state: next, events };
}

/** The reel ended (a player that does not loop). Counts as finished if it was watched at all. */
export function watchEnded(state: WatchState): { state: WatchState; events: ReelEvent[] } {
  const events: ReelEvent[] = [];
  const next = { ...state };
  if (!next.viewed) { next.viewed = true; events.push('view'); }
  if (!next.completed) { next.completed = true; events.push('complete'); }
  return { state: next, events };
}

/** Where the reel's next-step pill goes. ?fromReel lets that page offer a way back. */
export function reelLinkHref(resource: LinkedResource, reelId: string): string {
  const from = `fromReel=${encodeURIComponent(reelId)}`;
  return resource.type === 'lesson'
    ? `/study/${encodeURIComponent(resource.courseId)}/${encodeURIComponent(resource.id)}?${from}`
    : `/practice?course=${encodeURIComponent(resource.courseId)}&${from}`;
}

/** The reel a page was opened from, if any. */
export const fromReelId = (search: string) => new URLSearchParams(search).get('fromReel') || null;

/** Finished divided by views, 0 to 1, or null with no views. */
export const completionRate = (views: number, completions: number) => (views > 0 ? Math.min(1, completions / views) : null);

/** Completion rate as people read it: "72%", or a dash with no views. */
export const formatRate = (rate: number | null) => (rate === null ? '–' : `${Math.round(rate * 100)}%`);

/** Below this, with enough views to mean something, a reel is flagged as losing students. */
export const LOW_COMPLETION = 0.4;
export const MIN_VIEWS_FOR_FLAG = 5;
export const isLowCompletion = (views: number, rate: number | null) => views >= MIN_VIEWS_FOR_FLAG && rate !== null && rate < LOW_COMPLETION;

/** One CSV field, quoted when needed, and guarded against spreadsheet formulas. */
export function csvField(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows: (string | number | null)[][]) => rows.map((row) => row.map(csvField).join(',')).join('\r\n');

/** The link a superadmin chose in the reel form, or null for none. */
export type ReelLinkChoice = { type: 'lesson' | 'practice'; courseId: string; lessonId: string | null; title: string } | null;

/** The link as the API takes it. */
export const linkInput = (choice: ReelLinkChoice) => choice ? { type: choice.type, courseId: choice.courseId, ...(choice.lessonId ? { lessonId: choice.lessonId } : {}) } : null;
