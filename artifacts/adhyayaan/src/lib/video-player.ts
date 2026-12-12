/** "m:ss", or "h:mm:ss" past an hour; anything not a real time reads as 0:00. */
export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), s = String(whole % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Playback speeds in the order the speed button cycles through them. */
export const SPEEDS = [1, 1.25, 1.5, 0.75];
export const nextSpeed = (current: number) => SPEEDS[(SPEEDS.indexOf(current) + 1) % SPEEDS.length];

/** End of the loaded stretch that contains `time` (0 when that moment is not loaded yet). */
export function bufferedEnd(ranges: { length: number; start(i: number): number; end(i: number): number }, time: number): number {
  for (let i = 0; i < ranges.length; i++) if (ranges.start(i) <= time + 0.5 && time <= ranges.end(i)) return ranges.end(i);
  return 0;
}
