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
