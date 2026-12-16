// Rules for the reels learning loop: the next-step link, and how the analytics are counted. No database here, so it can be tested alone.

export type ReelLinkType = "lesson" | "practice";
export type ReelDateRange = "7d" | "30d" | "all";

/** Longest watch time kept for one student and reel. Reels are at most 90 seconds; this leaves room for slow playback. */
export const MAX_WATCH_SECONDS = 600;
export const CTA_LABEL_MAX = 40;

export function defaultCtaLabel(type: ReelLinkType): string {
  return type === "lesson" ? "Read the lesson" : "Practise this";
}

/** The label shown on the reel's next-step button: the superadmin's, trimmed, or the default for the link type. */
export function ctaLabelFor(type: ReelLinkType, label: string | null | undefined): string {
  const trimmed = (label ?? "").replace(/\s+/g, " ").trim().slice(0, CTA_LABEL_MAX);
  return trimmed || defaultCtaLabel(type);
}

/** Where the analytics window starts, or null for all time. */
export function analyticsSince(range: ReelDateRange, now: Date = new Date()): Date | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/** Finishes divided by views, 0 to 1, or null when nobody watched. Never above 1. */
export function completionRate(views: number, completions: number): number | null {
  if (views <= 0) return null;
  return Math.min(1, Math.max(0, completions / views));
}

/** Watch seconds as sent by the browser, made safe to store: a whole number from 0 to MAX_WATCH_SECONDS. */
export function cleanWatchSeconds(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(MAX_WATCH_SECONDS, Math.max(0, n));
}

export type ReelRow = { language: string; views: number; completions: number; shares: number; ready: boolean };

/** Per-language totals. totalReels counts reels students can see now; the average completion rate is the mean over reels that had views. */
export function languageSummary(rows: ReelRow[], languages: readonly string[]) {
  return languages.map((language) => {
    const mine = rows.filter((row) => row.language === language);
    const rates = mine.map((row) => completionRate(row.views, row.completions)).filter((rate): rate is number => rate !== null);
    return {
      language,
      totalReels: mine.filter((row) => row.ready).length,
      views: mine.reduce((sum, row) => sum + row.views, 0),
      completions: mine.reduce((sum, row) => sum + row.completions, 0),
      avgCompletionRate: rates.length ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length : null,
      shares: mine.reduce((sum, row) => sum + row.shares, 0),
    };
  });
}
