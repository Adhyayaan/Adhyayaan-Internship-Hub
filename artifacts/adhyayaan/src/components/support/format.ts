import type { SupportGroup, SupportGroupMessage } from '@workspace/api-client-react';

// Pure helpers of the Course groups screens, shared by the web page and the mobile app.

export const DAY = 86_400_000;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
/** A stable index into a palette of `size` tones for an id. */
export function toneIndex(id: string, size: number) { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % size; }

export function shortDate(iso: string | null | undefined, withTime = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  return withTime ? `${date} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : date;
}
/** Messenger-style time for the chat list: a time today, "Yesterday", a weekday this week, then a date. */
export function listTime(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date(Date.now() - DAY).toDateString()) return 'Yesterday';
  if (Date.now() - d.getTime() < 6 * DAY) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return shortDate(iso);
}
export function stamp(date: string | null | undefined) {
  if (!date) return 'No messages yet';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Date unavailable';
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}
export function clock(iso: string) { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const lastActive = (group: SupportGroup) => new Date(group.lastMessageAt ?? group.createdAt).getTime();
export const isActive = (group: SupportGroup) => group.insights.activity.some((n) => n > 0) || Date.now() - lastActive(group) < 14 * DAY;

export type GroupTab = 'all' | 'unread' | 'active';
export function filterGroups(all: SupportGroup[], tab: GroupTab, search: string) {
  const term = search.trim().toLocaleLowerCase();
  return all
    .filter((g) => tab === 'all' || (tab === 'active' ? isActive(g) : g.unreadCount > 0))
    .filter((g) => !term || [g.name, g.courseTitle, g.purpose, g.lastMessagePreview, g.guideName].join(' ').toLocaleLowerCase().includes(term))
    .sort((a, b) => lastActive(b) - lastActive(a));
}

/** The chat list's one-line preview of a message, as the server writes it. */
export function messagePreview(message: SupportGroupMessage) {
  return message.deletedAt ? 'Message deleted'
    : message.kind === 'meeting' ? `Google Meet session${message.meetingAgenda ? ` · ${message.meetingAgenda}` : ''}`
      : message.kind === 'question' ? `Learning question · ${message.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
        : message.kind === 'question_response' ? `Question response · ${message.body.trim().replace(/\s+/g, ' ').slice(0, 130)}`
          : message.body.trim().replace(/\s+/g, ' ').slice(0, 160) || 'Shared an attachment';
}

/** Inserts or replaces a message, keeping the list in time order. */
export function upsertMessage(messages: SupportGroupMessage[], message: SupportGroupMessage) {
  const next = messages.filter((item) => item.id !== message.id);
  next.push(message);
  next.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  return next;
}

export function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date(); const yesterday = new Date(Date.now() - DAY);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  return Number.isNaN(date.getTime()) ? 'Earlier' : sameDay(date, today) ? 'Today' : sameDay(date, yesterday) ? 'Yesterday'
    : date.toLocaleDateString('en-IN', { weekday: date.getTime() > Date.now() - 6 * DAY ? 'long' : undefined, day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** Messages to show, filtered by a search term (sender, text, file names), in day groups. */
export function messagesByDay(messages: SupportGroupMessage[], search: string) {
  const term = search.trim().toLocaleLowerCase();
  const byDay = new Map<string, SupportGroupMessage[]>();
  for (const message of messages) {
    if (message.kind === 'question_response') continue;
    if (term && ![message.senderName, message.body, ...message.attachments.map((a) => a.fileName)].join(' ').toLocaleLowerCase().includes(term)) continue;
    const day = dayLabel(message.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), message]);
  }
  return byDay;
}

/** First message of a run from one sender (within 5 minutes): shows the name, avatar and bubble tail. */
export function firstInRun(message: SupportGroupMessage, before: SupportGroupMessage | undefined) {
  return !before || before.senderId !== message.senderId || before.kind === 'question' || message.kind === 'question'
    || new Date(message.createdAt).getTime() - new Date(before.createdAt).getTime() > 5 * 60_000;
}

/** Files and datasets the group holds, in words ("2 documents", "1 voice note"). */
export const shelves = (files: SupportGroup['insights']['files']) => ([['documents', 'document'], ['datasets', 'dataset'], ['images', 'image'], ['audio', 'voice note']] as const)
  .filter(([k]) => files[k] > 0).map(([k, word]) => plural(files[k], word));

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
