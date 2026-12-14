/** Helpers for guide notes on logbook entries. */

/** Same limit the server applies after trimming. */
export const LOG_NOTE_MAX = 500;

/** When a note was written, in India time: "3 Dec, 4:15 pm" (adds the year if it is not this year). */
export function noteTime(value: string | Date, now = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(d);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
  }).format(date).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase());
}

/** Two letters for an author's avatar. */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase() || '?';
}

/** How many characters are left, after the same trimming the server does. */
export function noteCharsLeft(draft: string) {
  return LOG_NOTE_MAX - draft.trim().length;
}

/** The entry a notification link points at: /logbook?entry=<id>. */
export function entryFromSearch(search: string) {
  const id = new URLSearchParams(search).get('entry');
  return id && /^[\w-]{1,80}$/.test(id) ? id : null;
}
