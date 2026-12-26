// Kept apart from reels.ts so the mobile app can share that file (it has no import.meta).
/** API paths start with /api; the app may be served under a base path. */
export const apiAsset = (path: string) => `${import.meta.env?.BASE_URL ?? '/'}${path.replace(/^\//, '')}`;
