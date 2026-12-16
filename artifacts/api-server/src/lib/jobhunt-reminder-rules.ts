import type { NotificationDraft } from "./notifications";

/** A notice a learner saved or tracks. `status` is the tracker stage, absent for saved-only rows. */
export type WatchedNotice = {
  userId: string;
  postId: string;
  title: string;
  lifecycle: string;
  openDate: string | null;
  closeDate: string | null;
  status?: string;
};

export type DigestItem = { postId: string; title: string; kind: "closes" | "opens"; day: string };

/** Tracker stages after which a closing reminder is no longer useful. */
const DONE = ["applied", "admit_card_available", "exam_completed", "result_awaited", "shortlisted", "selected", "not_selected", "withdrawn"];
/** Notices that will not take applications, whatever their dates say. */
const DEAD = ["cancelled", "archived", "completed"];
export const REMINDER_DAYS = 3;
export const DIGEST_DAYS = 7;
/** The weekly digest goes out from Monday 08:00 India time. */
const DIGEST_HOUR_IST = 8;
const IST_OFFSET_MS = 330 * 60_000;
/** A digest claim older than this belongs to a sender that died (sends time out after 15 seconds). Well inside Resend's 24-hour idempotency window. */
export const DIGEST_LEASE_MS = 15 * 60_000;

/** Stable per learner and week, so Resend sends a week's digest at most once however often it is retried. */
export const digestIdempotencyKey = (userId: string, week: string) => `jobhunt-digest/${userId}/${week}`;

export const indiaDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const readableDay = (day: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** Rows still worth a reminder: the notice is live and the learner has not moved past applying. */
function live(rows: WatchedNotice[]) {
  const done = new Set(rows.filter((row) => row.status && DONE.includes(row.status)).map((row) => `${row.userId}:${row.postId}`));
  return rows.filter((row) => !DEAD.includes(row.lifecycle) && !done.has(`${row.userId}:${row.postId}`));
}

/** In-app reminders: a watched notice closes within 3 days, or opens today. Once per post and date. */
export function reminderDrafts(rows: WatchedNotice[], today: string): NotificationDraft[] {
  const until = addDays(today, REMINDER_DAYS);
  const drafts = new Map<string, NotificationDraft>();
  for (const row of live(rows)) {
    const key = `${row.userId}:${row.postId}`;
    if (row.closeDate && row.closeDate >= today && row.closeDate <= until) {
      drafts.set(`close:${key}`, {
        recipientId: row.userId,
        type: "jobhunt_deadline",
        title: row.closeDate === today ? "Applications close today" : "An application deadline is close",
        body: `“${row.title}” closes ${row.closeDate === today ? "today" : `on ${readableDay(row.closeDate)}`}. Check the official notice before you apply.`,
        href: `/jobhunt/jobs/${row.postId}`,
        dedupeKey: `jobhunt-close:${key}:${row.closeDate}`,
      });
    } else if (row.openDate === today) {
      drafts.set(`open:${key}`, {
        recipientId: row.userId,
        type: "jobhunt_opening",
        title: "Applications are open",
        body: `“${row.title}” opens for applications today.`,
        href: `/jobhunt/jobs/${row.postId}`,
        dedupeKey: `jobhunt-open:${key}:${row.openDate}`,
      });
    }
  }
  return [...drafts.values()];
}

/** Each learner's watched notices that close or open in the next 7 days (today included), soonest first. */
export function digestItems(rows: WatchedNotice[], today: string): Map<string, DigestItem[]> {
  const until = addDays(today, DIGEST_DAYS - 1);
  const within = (day: string | null): day is string => !!day && day >= today && day <= until;
  const byUser = new Map<string, Map<string, DigestItem>>();
  for (const row of live(rows)) {
    const item: DigestItem | null = within(row.closeDate) ? { postId: row.postId, title: row.title, kind: "closes", day: row.closeDate }
      : within(row.openDate) ? { postId: row.postId, title: row.title, kind: "opens", day: row.openDate }
      : null;
    if (!item) continue;
    const items = byUser.get(row.userId) ?? new Map<string, DigestItem>();
    items.set(row.postId, item);
    byUser.set(row.userId, items);
  }
  return new Map([...byUser].map(([userId, items]) => [userId, [...items.values()].sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title))]));
}

/** The India-time Monday that names this week's digest, or null before Monday 08:00 IST. */
export function digestWeek(now: Date): string | null {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const sinceMonday = (ist.getUTCDay() + 6) % 7;
  if (sinceMonday === 0 && ist.getUTCHours() < DIGEST_HOUR_IST) return null;
  return addDays(ist.toISOString().slice(0, 10), -sinceMonday);
}
