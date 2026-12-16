/** Rules for a guide's note on a learner's logbook entry. */

export const LOG_NOTE_MAX = 500;
/** Enough for a real back-and-forth on one entry, without letting one entry turn into a chat room. */
export const LOG_NOTES_PER_ENTRY = 20;

/** A note as stored: trimmed, no trailing spaces on a line, at most one blank line in a row, 1 to 500 characters. */
export function cleanLogNote(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  const body = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!body) return { ok: false, error: "Write a note first." };
  if (body.length > LOG_NOTE_MAX) return { ok: false, error: `Notes can be at most ${LOG_NOTE_MAX} characters.` };
  return { ok: true, body };
}

/** The notification text a learner gets for a new note: who, which entry, and the start of the note. */
export function logNoteNotification(guideName: string, courseTitle: string, entryDate: string, body: string) {
  const day = new Date(`${entryDate}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  const oneLine = body.replace(/\s+/g, " ");
  const preview = oneLine.length > 140 ? `${oneLine.slice(0, 139).trimEnd()}…` : oneLine;
  return {
    title: `${guideName} left a note on your logbook`,
    body: `${courseTitle} · ${day} entry: “${preview}”`,
  };
}

/** Links a note's bell notification to the note, so the logbook can mark read exactly the notes it shows. */
export const logNoteDedupeKey = (noteId: string) => `logbook-note:${noteId}`;

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/** The daily guide-notes email goes out from 18:00 India time. */
export const LOG_NOTE_DIGEST_HOUR_IST = 18;
/** A digest never reaches further back than this, however long ago the last one went out. */
export const LOG_NOTE_DIGEST_LOOKBACK_DAYS = 7;
/** A claim older than this belongs to a sender that died (sends time out after 15 seconds); well inside Resend's 24-hour key memory. */
export const LOG_NOTE_DIGEST_LEASE_MS = 15 * 60_000;

/** The India date whose digest is due, or null before 18:00 IST that day. */
export function logNoteDigestDay(now: Date): string | null {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return ist.getUTCHours() >= LOG_NOTE_DIGEST_HOUR_IST ? ist.toISOString().slice(0, 10) : null;
}

const cutoff = (day: string) => new Date(`${day}T${String(LOG_NOTE_DIGEST_HOUR_IST).padStart(2, "0")}:00:00+05:30`);

/**
 * Which notes one day's digest covers: written after the previous digest's 18:00 cutoff, up to this one's,
 * so consecutive digests never overlap or leave a gap. A learner's first digest covers the last 24 hours.
 */
export function logNoteDigestWindow(day: string, lastDay: string | null): { from: Date; to: Date } {
  const to = cutoff(day);
  const floor = to.getTime() - LOG_NOTE_DIGEST_LOOKBACK_DAYS * DAY_MS;
  const from = lastDay ? Math.max(cutoff(lastDay).getTime(), floor) : to.getTime() - DAY_MS;
  return { from: new Date(from), to };
}

/** Stable per learner and day, so Resend sends a day's digest at most once however often it is retried. */
export const logNoteDigestKey = (userId: string, day: string) => `logbook-notes-digest/${userId}/${day}`;
