import type { MentorshipMessage } from '@workspace/api-client-react';
import type { SecurePayload } from './chat-crypto';
import { CHAT_IMAGE_TYPES, CHAT_VIDEO_TYPES, chatMediaKind } from './chat-media.ts';

/* Pure helpers for the mentorship pages, shared by the web app and the mobile app (no DOM, no URL parsing). */

/** File types a mentorship message may carry, and their size limits. */
export const ACCEPTED = [
  ...CHAT_IMAGE_TYPES,
  ...CHAT_VIDEO_TYPES,
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
export const MAX_FILE_MB = 10;
export const MAX_VIDEO_MB = 50;
export const BYTES_PER_MB = 1024 * 1024;
export const MAX_FILES = 5;

export const UNREADABLE = 'This earlier message was encrypted for one browser only. It becomes readable here once its sender opens this chat in that browser.';
export type Opened = { ciphertext: string; payload: SecurePayload | null };

/** A message as the server sent it, with its decrypted content filled in. */
export function present(message: MentorshipMessage, opened: Opened | undefined): MentorshipMessage {
  if (message.deletedAt || !message.ciphertext) return message;
  if (!opened || opened.ciphertext !== message.ciphertext) return { ...message, body: '', attachments: [] };
  const payload = opened.payload;
  if (!payload) return { ...message, body: UNREADABLE, attachments: [], question: null };
  const files = new Map((payload.attachments ?? []).map((file) => [file.id, file]));
  return {
    ...message,
    body: payload.body,
    meetingUrl: payload.meetingUrl ?? null,
    meetingStartsAt: payload.meetingStartsAt ?? null,
    meetingAgenda: payload.meetingAgenda ?? '',
    question: payload.question ?? null,
    attachments: message.attachments.flatMap((attachment) => {
      const file = files.get(attachment.id);
      return file ? [{ ...attachment, fileName: file.name, contentType: file.type, size: file.size, isImage: chatMediaKind(file.type) === 'image' }] : [];
    }),
  };
}

/**
 * A Google Meet link: https, meet.google.com exactly, one path segment, no port or user info.
 * The other side's app wrote this link, so it is checked again before anyone opens it.
 */
export const isMeetUrl = (value: string) => /^https:\/\/meet\.google\.com\/[a-z0-9-]+\/?(?:[?#][^\s]*)?$/i.test(value);

export function when(date: string | null) {
  if (!date) return 'No messages yet';
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return 'Recently';
  return `${value.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${value.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}

export function clock(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? '' : value.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** Time is visible for every message. Older messages include their date. */
export function shortWhen(date: string) {
  const value = new Date(date);
  return value.toDateString() === new Date().toDateString() ? clock(date) : when(date);
}

const HONORIFIC = /^(dr|prof|mr|mrs|ms|smt|shri)\.?$/i;
export function initials(name: string) {
  return name.trim().split(/\s+/).filter((part) => part && !HONORIFIC.test(part)).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}
export function firstName(name: string) {
  return name.trim().split(/\s+/).find((part) => !HONORIFIC.test(part)) ?? name;
}

export function dayHeading(date: string) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return 'Earlier';
  const today = new Date();
  const dateKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  if (dateKey(value) === dateKey(today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dateKey(value) === dateKey(yesterday)) return 'Yesterday';
  return value.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** One line describing a message, for reply quotes and the conversation list. */
export function describe(message: MentorshipMessage) {
  if (message.deletedAt) return 'This message was deleted.';
  if (message.kind === 'meeting') return `Google Meet session${message.meetingAgenda ? ` · ${message.meetingAgenda}` : ''}`;
  if (message.kind === 'question') return `Learning question · ${message.body}`;
  if (message.body) return message.body;
  const file = message.attachments[0];
  if (file) return file.contentType.startsWith('audio/') ? 'Voice note' : `Shared ${file.fileName}`;
  return 'Message';
}

export type MeetingState = 'unscheduled' | 'upcoming' | 'soon' | 'live' | 'ended';
export const SESSION_MINUTES = 60;
export function meetingState(startsAt: string | null, now = Date.now()): MeetingState {
  if (!startsAt) return 'unscheduled';
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return 'unscheduled';
  if (now < start - 30 * 60_000) return 'upcoming';
  if (now < start) return 'soon';
  if (now < start + SESSION_MINUTES * 60_000) return 'live';
  return 'ended';
}
export const MEETING_TEXT: Record<MeetingState, string> = {
  unscheduled: 'Time not set', upcoming: 'Upcoming', soon: 'Starting soon', live: 'Live now', ended: 'Ended',
};

/** Google Calendar "add event" link. It needs no API access: Calendar opens a prefilled event. */
export function calendarUrl(message: MentorshipMessage, title: string) {
  if (!message.meetingStartsAt || !message.meetingUrl || !isMeetUrl(message.meetingUrl)) return null;
  const start = new Date(message.meetingStartsAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + SESSION_MINUTES * 60_000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params: [string, string][] = [
    ['action', 'TEMPLATE'],
    ['text', title],
    ['dates', `${stamp(start)}/${stamp(end)}`],
    ['details', `${message.meetingAgenda ? `${message.meetingAgenda}\n\n` : ''}Join with Google Meet: ${message.meetingUrl}`],
    ['location', message.meetingUrl],
  ];
  return `https://calendar.google.com/calendar/render?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** Learner responses grouped under their question, oldest first. */
export function responsesByQuestion(messages: MentorshipMessage[]) {
  const map = new Map<string, MentorshipMessage[]>();
  for (const response of messages) {
    if (response.kind !== 'question_response' || !response.replyToMessageId) continue;
    const group = map.get(response.replyToMessageId) ?? [];
    group.push(response);
    map.set(response.replyToMessageId, group);
  }
  for (const group of map.values()) group.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return map;
}

/** Inserts or replaces a message, keeping the list in time order. */
export function upsertMentorshipMessage(messages: MentorshipMessage[], message: MentorshipMessage) {
  const next = messages.filter((item) => item.id !== message.id);
  next.push(message);
  next.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  return next;
}

type MessagePage = { messages: MentorshipMessage[]; hasEarlier: boolean };
const isBefore = (left: MentorshipMessage, right: MentorshipMessage) => (left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)) < 0;

/**
 * A freshly fetched newest page, keeping the earlier pages already loaded above it. They are kept only when the
 * new page overlaps what is shown; otherwise (many new messages since) the new page alone, so no gap opens.
 */
export function mergeNewestPage<T extends MessagePage>(cached: T | undefined, page: T): T {
  if (!cached || !page.hasEarlier || !page.messages.length) return page;
  const ids = new Set(page.messages.map((message) => message.id));
  if (!cached.messages.some((message) => ids.has(message.id))) return page;
  const older = cached.messages.filter((message) => !ids.has(message.id) && isBefore(message, page.messages[0]));
  return older.length ? { ...page, messages: [...older, ...page.messages], hasEarlier: cached.hasEarlier } : page;
}

/** An earlier page ("Load earlier messages") added above what is shown. */
export function prependEarlierPage<T extends MessagePage>(cached: T, page: MessagePage): T {
  const shown = new Set(cached.messages.map((message) => message.id));
  return { ...cached, messages: [...page.messages.filter((message) => !shown.has(message.id)), ...cached.messages], hasEarlier: page.hasEarlier };
}

export const formatFileSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
