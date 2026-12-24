/** What a timeline row looks like to the signal rules. */
export type Activity = { type: string; occurredAt: Date; payload: Record<string, unknown> };

/** Patterns derived only from the learner's own recorded activity. Nothing here is estimated or invented. */
export type Signals = {
  /** Distinct India days with any activity in the last 30 days. */
  activeDays30: number;
  lastActiveAt: string | null;
  /** India hours of the day, most active first. Empty until there are at least 5 events in 60 days. */
  preferredHours: number[];
  /** Logged hours per week over the last 4 weeks, or null with no logs in that time. */
  weeklyLogHours: number | null;
  /** Practice results per concept over 90 days, the 20 most practised first. */
  conceptAccuracy: { concept: string; correct: number; total: number }[];
  reelsFinished30: number;
};

/** Each personalisation purpose may read only these signals, and only with the learner's consent. */
export const PERSONALISATION_PURPOSES = ["courses_order", "practice_level", "ai_context", "reels_feed"] as const;
export type PersonalisationPurpose = typeof PERSONALISATION_PURPOSES[number];
export const PURPOSE_FIELDS: Record<PersonalisationPurpose, readonly (keyof Signals)[]> = {
  courses_order: ["activeDays30", "weeklyLogHours", "lastActiveAt"],
  practice_level: ["conceptAccuracy"],
  ai_context: ["conceptAccuracy", "preferredHours", "activeDays30"],
  reels_feed: ["reelsFinished30", "preferredHours"],
};
/** Bump when the consent text changes; earlier grants stop counting. */
export const CONSENT_VERSION = 1;

const DAY = 24 * 60 * 60_000;
const indiaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const indiaHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" });

export function deriveSignals(activities: readonly Activity[], now = new Date()): Signals {
  const since = (days: number) => activities.filter((activity) => now.getTime() - activity.occurredAt.getTime() <= days * DAY);

  const recent30 = since(30);
  const activeDays30 = new Set(recent30.map((activity) => indiaDay.format(activity.occurredAt))).size;
  const lastActiveAt = activities.reduce<Date | null>((latest, activity) => !latest || activity.occurredAt > latest ? activity.occurredAt : latest, null);

  const recent60 = since(60);
  const hourCounts = new Map<number, number>();
  for (const activity of recent60) {
    const hour = Number(indiaHour.format(activity.occurredAt));
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
  }
  const preferredHours = recent60.length < 5 ? [] : [...hourCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([hour]) => hour);

  const logs = since(28).filter((activity) => activity.type === "worklog.created");
  const loggedHours = logs.reduce((sum, activity) => sum + (typeof activity.payload.hours === "number" ? activity.payload.hours : 0), 0);
  const weeklyLogHours = logs.length ? Math.round((loggedHours / 4) * 10) / 10 : null;

  const concepts = new Map<string, { correct: number; total: number }>();
  for (const activity of since(90)) {
    if (activity.type !== "practice.submitted" || !Array.isArray(activity.payload.concepts)) continue;
    for (const item of activity.payload.concepts as unknown[]) {
      if (!item || typeof item !== "object") continue;
      const { concept, correct } = item as { concept?: unknown; correct?: unknown };
      if (typeof concept !== "string" || !concept || typeof correct !== "boolean") continue;
      const tally = concepts.get(concept) ?? { correct: 0, total: 0 };
      tally.total++;
      if (correct) tally.correct++;
      concepts.set(concept, tally);
    }
  }
  const conceptAccuracy = [...concepts.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0])).slice(0, 20)
    .map(([concept, tally]) => ({ concept, ...tally }));

  return {
    activeDays30,
    lastActiveAt: lastActiveAt?.toISOString() ?? null,
    preferredHours,
    weeklyLogHours,
    conceptAccuracy,
    reelsFinished30: recent30.filter((activity) => activity.type === "reel.finished").length,
  };
}

/** Only the fields a purpose may read. */
export function signalsForPurpose(signals: Partial<Signals>, purpose: PersonalisationPurpose): Partial<Signals> {
  return Object.fromEntries(PURPOSE_FIELDS[purpose].filter((field) => field in signals).map((field) => [field, signals[field]]));
}
