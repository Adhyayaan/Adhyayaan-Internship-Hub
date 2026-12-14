export const REEL_LANGUAGES = [
  { code: 'all', label: 'All' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'bn', label: 'বাংলা' },
] as const;
export type ReelLanguageFilter = (typeof REEL_LANGUAGES)[number]['code'];

export const reelLanguageLabel = (code: string) => REEL_LANGUAGES.find((l) => l.code === code)?.label ?? code;

export function formatReelDuration(seconds: number | null): string {
  if (seconds === null) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const hashtagText = (tags: string[]) => tags.map((t) => `#${t}`).join(' ');

/** API paths start with /api; the app may be served under a base path. */
export const apiAsset = (path: string) => `${import.meta.env?.BASE_URL ?? '/'}${path.replace(/^\//, '')}`;

/** The link that opens Reels at this reel. */
export const reelShareUrl = (origin: string, id: string) => `${origin}/reels?reel=${encodeURIComponent(id)}`;

/** The reel id a shared link asks for, if any. */
export const sharedReelId = (search: string) => new URLSearchParams(search).get('reel') || null;

/** Like and comment counts as people read them on social apps: 999, 1.2K, 12K, 1.5M. */
export function formatCount(n: number): string {
  if (n < 1000) return String(Math.max(0, n));
  const [value, unit] = n < 1_000_000 ? [n / 1000, 'K'] : [n / 1_000_000, 'M'];
  const shown = value < 10 ? Math.floor(value * 10) / 10 : Math.floor(value);
  return `${String(shown).replace(/.0$/, '')}${unit}`;
}

/** How long ago a comment was written: just now, 5m, 3h, 2d, 4w, then the date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 35) return `${Math.floor(days / 7)}w`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(then);
}

/** Playback speeds, from normal up to twice as fast. */
export const REEL_SPEEDS = [1, 1.25, 1.5, 1.75, 2] as const;
export type ReelSpeed = (typeof REEL_SPEEDS)[number];

/** "Normal" for 1, otherwise the speed with a times sign: 1.25×, 2×. */
export const speedLabel = (speed: number) => (speed === 1 ? 'Normal' : `${speed}×`);
