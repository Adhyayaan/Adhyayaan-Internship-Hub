import { isMeetUrl } from '../../../../adhyayaan/src/lib/mentorship-format.ts';
import { validDateKey } from './dates.ts';

// The rules of the guide's "Share a Google Meet" and "Ask a question" tools in course groups and mentorship
// (pages/support-groups.tsx GroupComposer, pages/mentorship.tsx meetingSchema and guideQuestionSchema).

export type MeetingDraft = { meetingUrl: string; meetingStartsAt?: string; meetingAgenda?: string };
export type QuestionDraft = { body: string; type: 'open_response' | 'multiple_choice'; options: string[] };

/** date is YYYY-MM-DD and time HH:MM in India time; both empty means no set time. */
export function parseMeeting(url: string, date: string, time: string, agenda: string): MeetingDraft | { error: string } {
  const meetingUrl = url.trim();
  if (!isMeetUrl(meetingUrl)) return { error: 'Paste a link from meet.google.com, like https://meet.google.com/abc-defg-hij.' };
  if (agenda.trim().length > 1000) return { error: 'Use no more than 1,000 characters for the agenda.' };
  const d = date.trim(); const t = time.trim();
  let meetingStartsAt: string | undefined;
  if (d || t) {
    meetingStartsAt = startIso(d, t) ?? undefined;
    if (!meetingStartsAt) return { error: 'Choose both a date and a time, or leave both empty.' };
  }
  return { meetingUrl, ...(meetingStartsAt ? { meetingStartsAt } : {}), ...(agenda.trim() ? { meetingAgenda: agenda.trim() } : {}) };
}

const startIso = (d: string, t: string) => validDateKey(d) && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? new Date(`${d}T${t}:00+05:30`).toISOString() : null;

export const MEET_DURATIONS = ['30', '45', '60', '90'] as const;
export type CalendarDraft = { startsAt: string; durationMinutes: number; agenda?: string };
/** The web's "create" mode: the start is required and from now on (5 minutes' grace), as in meetingSchema. */
export function parseCalendarMeeting(date: string, time: string, duration: string, agenda: string, now = Date.now()): CalendarDraft | { error: string } {
  const startsAt = startIso(date.trim(), time.trim());
  if (!startsAt) return { error: 'Choose when the session starts: a date and a time.' };
  if (Date.parse(startsAt) < now - 5 * 60_000) return { error: 'Choose a time from now onwards.' };
  if (!(MEET_DURATIONS as readonly string[]).includes(duration)) return { error: 'Choose how long the session lasts.' };
  if (agenda.trim().length > 1000) return { error: 'Use no more than 1,000 characters for the agenda.' };
  return { startsAt, durationMinutes: Number(duration), ...(agenda.trim() ? { agenda: agenda.trim() } : {}) };
}

export function parseQuestion(prompt: string, type: QuestionDraft['type'], optionsText: string): QuestionDraft | { error: string } {
  const body = prompt.trim();
  if (!body) return { error: 'Write a question prompt first.' };
  if (body.length > 1200) return { error: 'Use no more than 1,200 characters.' };
  const options = optionsText.split(/\r?\n/).map((o) => o.trim()).filter(Boolean);
  if (type === 'multiple_choice' && (options.length < 2 || options.length > 6 || options.some((o) => o.length > 200) || new Set(options.map((o) => o.toLowerCase())).size !== options.length)) {
    return { error: 'Add 2–6 different options of 200 characters or less, one on each line.' };
  }
  return { body, type, options: type === 'multiple_choice' ? options : [] };
}

/** Thrown by onCreate when the event exists but posting it failed: the form switches to sharing that link, so no second event is made. */
export class PostAfterCreateError extends Error { readonly meetingUrl: string; readonly date: string; readonly time: string;
  constructor(message: string, meetingUrl: string, date: string, time: string) { super(message); this.meetingUrl = meetingUrl; this.date = date; this.time = time; }  }
