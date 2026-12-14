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
