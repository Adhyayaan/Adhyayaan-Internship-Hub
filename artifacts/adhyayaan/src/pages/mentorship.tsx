import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Bell, CalendarDays, CalendarPlus, Check, CheckCheck, CheckCircle2, ClipboardPaste, Clock3,
  Download, FileText, Image as ImageIcon, LockKeyhole, MessageCircle, MessageCircleQuestion, MessagesSquare, Paperclip, Search,
  Link2, Loader2, PanelRightOpen, ShieldCheck, Sparkles, Users, Video, X,
} from 'lucide-react';
import {
  downloadMentorshipAttachment, getGetMentorshipNotificationPreferenceQueryKey,
  getGetGoogleAccountQueryKey, getListMentorshipMessagesQueryKey, getListMentorshipThreadsQueryKey,
  useCreateMentorshipMeetEvent, useGetGoogleAccount,
  useAnswerMentorshipQuestion, useListMentorshipMessages, useListMentorshipThreads,
  useDeleteMentorshipMessage, useEditMentorshipMessage, useToggleMentorshipMessageReaction,
  useGetMentorshipNotificationPreference, useRequestMentorshipUpload, useSendMentorshipMessage,
  useUpdateMentorshipNotificationPreference, markMentorshipThreadRead,
  type ChatReactionInputReaction,
  type MentorshipAttachment, type MentorshipMessage, type MentorshipMessagesResponse, type MentorshipThread,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useAuth, errMsg, useTitle } from '@/lib/app';
import { EmptyPanel, ErrorPanel, PageSkeleton } from '@/components/assessment/parts';
import { MessageToolbar, ReactionPills } from '@/components/chat/message-controls';
import { ChatMessageText } from '@/components/chat/message-text';
import { InlineChatMedia } from '@/components/chat/inline-media';
import { SessionTimePicker } from '@/components/chat/session-time-picker';
import { AudioNotePlayer, VoiceNoteRecorder } from '@/components/chat/voice-note';
import { sendChatTyping, subscribeChatRealtime } from '@/lib/chat-realtime';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { CalendarArt, OrbitArt } from '@/components/mentorship/lounge-art';
import { SecureChatGate, SecureChatNotice } from '@/components/chat/secure-chat-gate';
import { decryptFile, encryptFile, type SecureAttachment, type SecurePayload } from '@/lib/chat-crypto';
import { CHAT_IMAGE_TYPES, CHAT_VIDEO_TYPES, chatAttachmentType, chatMediaKind, uploadChatCiphertext } from '@/lib/chat-media';
import { useSecureThread, type SecureThread } from '@/lib/secure-chat';
import { useMentorshipPreviews } from '@/lib/mentorship-previews';

const ACCEPTED = [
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
const MAX_FILE_MB = 10;
const MAX_VIDEO_MB = 50;
const BYTES_PER_MB = 1024 * 1024;
const MAX_FILES = 5;
const messageSchema = z.object({ body: z.string().max(5000, 'Use no more than 5,000 characters.') });
const questionResponseSchema = z.object({
  response: z.string().trim().min(1, 'Add a response before saving.').max(3000, 'Keep your response to 3,000 characters or fewer.'),
});
const guideQuestionSchema = z.object({
  prompt: z.string().trim().min(1, 'Write a question prompt first.').max(1200, 'Use no more than 1,200 characters.'),
  type: z.enum(['multiple_choice', 'open_response']),
  optionsText: z.string(),
}).superRefine((question, context) => {
  if (question.type !== 'multiple_choice') return;
  const options = question.optionsText.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
  const distinct = new Set(options.map((option) => option.toLowerCase()));
  if (options.length < 2 || options.length > 6 || distinct.size !== options.length || options.some((option) => option.length > 200)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Add 2–6 distinct options of 200 characters or fewer, one per line.',
      path: ['optionsText'],
    });
  }
});
const isMeetUrl = (value: string) => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname === 'meet.google.com' && /^\/[a-z0-9-]+\/?$/i.test(parsed.pathname) && !parsed.port && !parsed.username && !parsed.password;
  } catch { return false; }
};
const MEET_DURATIONS = ['30', '45', '60', '90'] as const;

/* ------------------------------------------------------------------ */
/* End-to-end encryption                                               */
/* ------------------------------------------------------------------ */

const UNREADABLE = 'This earlier message was encrypted for one browser only. It becomes readable here once its sender opens this chat in that browser.';

/** What the page needs from secure chat below the page component. */
const SecureChatContext = createContext<{ encrypt: SecureThread['encrypt']; files: Map<string, SecureAttachment>; viewerId: string } | null>(null);

type Opened = { ciphertext: string; payload: SecurePayload | null };
const EMPTY_OPENED = new Map<string, Opened>();

/** A message as the server sent it, with its decrypted content filled in. */
function present(message: MentorshipMessage, opened: Opened | undefined): MentorshipMessage {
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

/** Files shared before secure chat can be opened directly. Decrypted files stay in the browser. */
async function loadMentorshipFile(
  id: string, contentType: string, encrypted: boolean | undefined, key?: string, iv?: string, signal?: AbortSignal,
): Promise<Blob> {
  if (encrypted && (!key || !iv)) throw new Error('This file cannot be opened on this device.');
  const blob = await downloadMentorshipAttachment(id, { responseType: 'blob', signal });
  if (!encrypted) return blob;
  return new Blob([await decryptFile(await blob.arrayBuffer(), key!, iv!)], { type: contentType });
}
/** "create" makes the event and Meet link on the guide's Google Calendar; "link" shares a pasted Meet link. */
const meetingSchema = z.object({
  mode: z.enum(['create', 'link']),
  url: z.string(),
  startsAt: z.string(),
  duration: z.enum(MEET_DURATIONS),
  agenda: z.string().max(1000, 'Use no more than 1,000 characters.'),
}).superRefine((values, context) => {
  const issue = (path: 'url' | 'startsAt', message: string) => context.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  const start = Date.parse(values.startsAt);
  if (values.startsAt && !Number.isFinite(start)) issue('startsAt', 'Enter a valid session date and time.');
  if (values.mode === 'link') {
    if (!isMeetUrl(values.url.trim())) issue('url', 'Paste a link from meet.google.com, like https://meet.google.com/abc-defg-hij.');
  } else if (!values.startsAt) {
    issue('startsAt', 'Choose when the session starts.');
  } else if (start < Date.now() - 5 * 60_000) {
    issue('startsAt', 'Choose a time from now onwards.');
  }
});
const MEETING_DEFAULTS = { url: '', startsAt: '', duration: '45', agenda: '' } as const;
/** Sends the guide to Google to grant Calendar access, then back to this conversation. */
function calendarConnectHref() {
  return `${import.meta.env.BASE_URL}api/auth/google/start?${new URLSearchParams({ intent: 'calendar', next: window.location.pathname }).toString()}`;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function when(date: string | null) {
  if (!date) return 'No messages yet';
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return 'Recently';
  return `${value.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${value.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}

function clock(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? '' : value.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

/** Time is visible for every message. Older messages include their date. */
function shortWhen(date: string) {
  const value = new Date(date);
  return value.toDateString() === new Date().toDateString() ? clock(date) : when(date);
}

function initials(name: string) {
  return name.trim().split(/\s+/).filter((part) => part && !/^(dr|prof|mr|mrs|ms|smt|shri)\.?$/i.test(part)).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

function firstName(name: string) {
  return name.trim().split(/\s+/).find((part) => !/^(dr|prof|mr|mrs|ms|smt|shri)\.?$/i.test(part)) ?? name;
}

function dayHeading(date: string) {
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

/* A stable brand colour per person, so the same learner always has the same avatar colour. */
const AVATAR_TONES = [
  'bg-[hsl(var(--ledger))] text-primary-foreground',
  'bg-accent text-accent-foreground',
  'bg-primary text-primary-foreground',
  'bg-[hsl(var(--turmeric))] text-primary',
];
function avatarTone(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

function Avatar({ name, seed, size = 'md', className = '' }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const sizes = { sm: 'h-8 w-8 text-[10px]', md: 'h-11 w-11 text-sm', lg: 'h-12 w-12 text-base', xl: 'h-20 w-20 text-2xl' };
  return <span className={`grid shrink-0 place-items-center rounded-full font-black ${sizes[size]} ${avatarTone(seed ?? name)} ${className}`} aria-hidden="true">{initials(name)}</span>;
}

/** One line describing a message, for reply quotes and the conversation list. */
function describe(message: MentorshipMessage) {
  if (message.deletedAt) return 'This message was deleted.';
  if (message.kind === 'meeting') return `Google Meet session${message.meetingAgenda ? ` · ${message.meetingAgenda}` : ''}`;
  if (message.kind === 'question') return `Learning question · ${message.body}`;
  if (message.body) return message.body;
  const file = message.attachments[0];
  if (file) return file.contentType.startsWith('audio/') ? 'Voice note' : `Shared ${file.fileName}`;
  return 'Message';
}

type MeetingState = 'unscheduled' | 'upcoming' | 'soon' | 'live' | 'ended';
const SESSION_MINUTES = 60;
function meetingState(startsAt: string | null, now = Date.now()): MeetingState {
  if (!startsAt) return 'unscheduled';
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return 'unscheduled';
  if (now < start - 30 * 60_000) return 'upcoming';
  if (now < start) return 'soon';
  if (now < start + SESSION_MINUTES * 60_000) return 'live';
  return 'ended';
}
const MEETING_LABEL: Record<MeetingState, { text: string; className: string }> = {
  unscheduled: { text: 'Time not set', className: 'bg-secondary text-muted-foreground' },
  upcoming: { text: 'Upcoming', className: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' },
  soon: { text: 'Starting soon', className: 'bg-[hsl(var(--turmeric)/.25)] text-primary' },
  live: { text: 'Live now', className: 'bg-accent text-accent-foreground' },
  ended: { text: 'Ended', className: 'bg-secondary text-muted-foreground' },
};

/** Google Calendar "add event" link. It needs no API access: Calendar opens a prefilled event. */
function calendarUrl(message: MentorshipMessage, title: string) {
  if (!message.meetingStartsAt || !message.meetingUrl || !isMeetUrl(message.meetingUrl)) return null;
  const start = new Date(message.meetingStartsAt);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + SESSION_MINUTES * 60_000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: `${message.meetingAgenda ? `${message.meetingAgenda}\n\n` : ''}Join with Google Meet: ${message.meetingUrl}`,
    location: message.meetingUrl,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/* Re-render on a timer so "Starting soon" and "Live now" stay correct while the page is open. */
function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/* ------------------------------------------------------------------ */
/* Conversation list                                                   */
/* ------------------------------------------------------------------ */

function ThreadRow({ thread, messagePreview, selected = false, isGuide = false }: { thread: MentorshipThread; messagePreview: string; selected?: boolean; isGuide?: boolean }) {
  const name = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const unread = thread.unreadCount > 0;
  return <Link aria-current={selected ? 'page' : undefined} href={`/mentorship/${thread.enrollmentId}`}
    className={`group relative flex min-w-0 gap-3 rounded-2xl px-3 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'bg-primary text-primary-foreground shadow-[0_10px_24px_-14px_hsl(var(--primary)/.8)]' : 'hover:bg-secondary/70'}`}
    data-testid={`link-mentorship-thread-${thread.enrollmentId}`}>
    <span className="relative">
      <Avatar name={name} seed={isGuide ? thread.studentId : thread.guideId ?? name} className={selected ? 'ring-2 ring-primary-foreground/70' : ''} />
      {thread.canSend && <span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 bg-[hsl(var(--ledger))] ${selected ? 'border-primary' : 'border-card'}`} aria-label="Guide assigned" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-baseline justify-between gap-2">
        <span className={`min-w-0 truncate text-sm ${unread || selected ? 'font-black' : 'font-bold'} ${selected ? '' : 'text-primary'}`}>{name}</span>
        {thread.lastMessageAt && <time dateTime={thread.lastMessageAt} title={when(thread.lastMessageAt)}
          className={`shrink-0 text-[11px] tabular-nums ${selected ? 'text-primary-foreground/70' : unread ? 'font-bold text-[hsl(var(--ledger))]' : 'text-muted-foreground'}`}
          data-testid={`time-mentorship-thread-${thread.enrollmentId}`}>{shortWhen(thread.lastMessageAt)}</time>}
      </span>
      <span className={`mt-0.5 block truncate text-xs ${selected ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>{thread.courseTitle} · {thread.hours} h</span>
      <span className="mt-1 flex min-w-0 items-center justify-between gap-2">
        <span className={`min-w-0 flex-1 truncate text-xs ${selected ? 'text-primary-foreground/85' : unread ? 'font-semibold text-foreground' : 'text-foreground/65'}`}>{messagePreview}</span>
        {unread && <span className={`grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[10px] font-bold ${selected ? 'bg-primary-foreground text-primary' : 'bg-accent text-accent-foreground'}`} data-testid={`status-unread-${thread.enrollmentId}`}>{thread.unreadCount}</span>}
      </span>
    </span>
  </Link>;
}

function ThreadList({ threads, userId, selectedId, loading, error, onRetry, isGuide = false, className = '' }: {
  threads?: MentorshipThread[]; userId?: string; selectedId?: string; loading?: boolean; error?: string; onRetry?: () => void; isGuide?: boolean; className?: string;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const messagePreview = useMentorshipPreviews(userId, threads);
  const unreadTotal = (threads ?? []).filter((thread) => thread.unreadCount > 0).length;
  const term = search.trim().toLowerCase();
  const filtered = (threads ?? []).map((thread) => ({ thread, preview: messagePreview(thread) })).filter(({ thread, preview }) => {
    if (filter === 'unread' && thread.unreadCount === 0) return false;
    return !term || [thread.studentName, thread.guideName, thread.courseTitle, preview].join(' ').toLowerCase().includes(term);
  });
  return <section className={`flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-card ${className}`} aria-label="Mentorship conversations">
    <header className="space-y-3 border-b border-border px-4 pb-3 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl font-black text-primary">{isGuide ? 'Learners' : 'Your guide'}</h2>
        {threads && <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground">{threads.length}</span>}
      </div>
      <label className="flex min-h-10 items-center gap-2 rounded-full border border-border bg-background px-3.5 focus-within:border-[hsl(var(--ledger))]/50 focus-within:ring-2 focus-within:ring-[hsl(var(--ledger))]/15">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="sr-only">Search conversations</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isGuide ? 'Search learners or pathways' : 'Search pathways'} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" data-testid="input-search-mentorship-threads" />
        {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear conversation search" className="grid h-7 w-7 place-items-center rounded-full hover:bg-secondary" data-testid="button-clear-mentorship-search"><X className="h-3.5 w-3.5" /></button>}
      </label>
      {(threads?.length ?? 0) > 0 && <div className="flex gap-1.5" role="group" aria-label="Filter conversations">
        {(['all', 'unread'] as const).map((value) => <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value}
          className={`min-h-8 rounded-full px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${filter === value ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:text-primary'}`}
          data-testid={`button-filter-threads-${value}`}>{value === 'all' ? 'All' : `Unread${unreadTotal ? ` · ${unreadTotal}` : ''}`}</button>)}
      </div>}
    </header>
    <div className="max-h-[calc(100dvh-19rem)] min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-2 lg:max-h-none">
      {loading ? <div className="space-y-2 p-1" aria-busy="true" aria-label="Loading conversations">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-secondary/60" />)}</div>
        : error ? <div className="rounded-xl bg-destructive/5 p-4"><p className="text-sm font-semibold text-foreground">Conversations did not load</p><p className="mt-1 text-xs text-muted-foreground">{error}</p><button type="button" onClick={onRetry} className="mt-3 min-h-10 text-sm font-bold text-primary underline underline-offset-4" data-testid="button-retry-mentorship-threads">Try again</button></div>
          : !threads?.length ? <div className="px-3 py-9 text-center"><MessageCircle className="mx-auto h-6 w-6 text-[hsl(var(--ledger))]" /><p className="mt-3 text-sm font-semibold text-primary">No conversations yet</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{isGuide ? 'Learner pathways assigned to you will appear here.' : 'Your guide space appears here when you join an internship pathway.'}</p></div>
            : !filtered.length ? <p className="px-3 py-8 text-center text-sm text-muted-foreground">{search ? <>No conversations match “{search}”.</> : 'No unread conversations.'}</p>
              : filtered.map(({ thread, preview }) => <ThreadRow key={thread.enrollmentId} thread={thread} messagePreview={preview} selected={selectedId === thread.enrollmentId} isGuide={isGuide} />)}
    </div>
  </section>;
}

export function MentorshipListPage() {
  useTitle('Mentorship');
  const { user, isLoading: authLoading } = useAuth();
  const q = useListMentorshipThreads({ query: { enabled: !!user, queryKey: getListMentorshipThreadsQueryKey() } });
  const queryClient = useQueryClient();
  const notificationPreference = useGetMentorshipNotificationPreference({
    query: { enabled: !!user, queryKey: getGetMentorshipNotificationPreferenceQueryKey() },
  });
  const updateNotificationPreference = useUpdateMentorshipNotificationPreference();
  const [notificationError, setNotificationError] = useState('');

  async function toggleBrowserNotifications() {
    const enabled = !notificationPreference.data?.browserNotificationsEnabled;
    setNotificationError('');
    try {
      if (enabled) {
        if (!('Notification' in window)) {
          setNotificationError('This browser does not support browser notifications.');
          return;
        }
        let permission = Notification.permission;
        if (permission === 'default') permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setNotificationError(permission === 'denied'
            ? 'Notifications are blocked in this browser. Allow them in browser settings, then try again.'
            : 'Allow browser notifications to turn this on.');
          return;
        }
      }
      const saved = await updateNotificationPreference.mutateAsync({
        data: { browserNotificationsEnabled: enabled },
      });
      queryClient.setQueryData(getGetMentorshipNotificationPreferenceQueryKey(), saved);
    } catch (error) {
      setNotificationError(errMsg(error));
    }
  }

  if (authLoading) return <main className="mx-auto max-w-5xl p-4 sm:p-8"><PageSkeleton /></main>;
  if (!user) return <main className="mx-auto max-w-5xl p-4 sm:p-8"><EmptyPanel title="Sign in to view your conversations" icon={<LockKeyhole className="h-6 w-6" />}><p>Your private guide conversations are available after you sign in.</p><Button asChild variant="outline" className="mt-4"><Link href="/login">Sign in</Link></Button></EmptyPanel></main>;
  const isGuide = !!user.isGuide;
  const threads = q.data ?? [];
  const unread = threads.reduce((sum, thread) => sum + thread.unreadCount, 0);
  const quiet = threads.filter((thread) => !thread.lastMessageAt).length;
  const stats: { label: string; value: number; icon: ReactNode }[] = [
    { label: isGuide ? 'Learners' : 'Conversations', value: threads.length, icon: <Users className="h-4 w-4" /> },
    { label: 'Unread messages', value: unread, icon: <MessagesSquare className="h-4 w-4" /> },
    { label: isGuide ? 'Not started yet' : 'Waiting to start', value: quiet, icon: <Sparkles className="h-4 w-4" /> },
  ];
  const browserOn = !!notificationPreference.data?.browserNotificationsEnabled;
  return <main className="flex min-w-0 flex-col gap-4 sm:gap-5">
    <header className="relative overflow-hidden rounded-3xl bg-primary px-5 py-6 text-primary-foreground sm:px-8 sm:py-7">
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(hsl(var(--turmeric)/.6)_1.2px,transparent_1.3px)] [background-size:18px_18px]" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 flex h-1" aria-hidden><span className="flex-[3] bg-accent" /><span className="flex-[2] bg-[hsl(var(--turmeric))]" /><span className="flex-[2] bg-[hsl(var(--ledger))]" /></div>
      <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-primary-foreground/10 px-3 py-1 text-xs font-semibold"><LockKeyhole className="h-3.5 w-3.5" />Private one-to-one guidance</p>
          <h1 className="mt-3 font-display text-3xl font-black sm:text-4xl">Mentorship</h1>
          <p className="mt-2 text-sm leading-relaxed text-primary-foreground/80">{isGuide
            ? 'Guide each learner through their project. Share feedback and files, ask questions, and run Google Meet sessions.'
            : 'Talk through your project with your guide, share files, and work through questions together.'}</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:gap-3">
          {stats.map((stat) => <div key={stat.label} className="min-w-0 rounded-2xl bg-primary-foreground/10 px-3 py-3 sm:px-4">
            <dt className="flex items-center gap-1.5 text-[11px] text-primary-foreground/75">{stat.icon}<span className="truncate">{stat.label}</span></dt>
            <dd className="mt-1 font-display text-2xl font-black">{q.isLoading ? '–' : stat.value}</dd>
          </div>)}
        </dl>
      </div>
    </header>
    <div className="grid min-w-0 gap-4 lg:h-[calc(100dvh-22rem)] lg:min-h-[30rem] lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <ThreadList threads={q.data} userId={user?.id} loading={q.isLoading} error={q.isError ? errMsg(q.error) : undefined} onRetry={() => void q.refetch()} isGuide={isGuide} className="lg:h-full" />
      <section className="relative hidden min-w-0 overflow-hidden rounded-3xl border border-border bg-card lg:flex lg:flex-col" aria-label="Conversation selection">
        <div className="alpona-dots absolute inset-0 opacity-30" aria-hidden />
        <div className="relative grid flex-1 place-items-center p-8">
          <div className="max-w-lg text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-[hsl(var(--ledger))] text-primary-foreground shadow-lg"><MessageCircle className="h-7 w-7" /></span>
            <h2 className="mt-5 font-display text-2xl font-black text-primary">Choose a conversation</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Messages, files, learning questions and meeting details stay together in one private place.</p>
            <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
              {[
                { icon: <Paperclip className="h-4 w-4" />, tone: 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]', title: 'Share work', body: 'Send project files, images and voice notes.' },
                { icon: <Video className="h-4 w-4" />, tone: 'bg-accent/10 text-accent', title: 'Meet together', body: isGuide ? 'Schedule Google Meet sessions.' : 'Join Google Meet sessions.' },
                { icon: <MessageCircleQuestion className="h-4 w-4" />, tone: 'bg-[hsl(var(--turmeric)/.25)] text-primary', title: 'Learn by doing', body: isGuide ? 'Ask questions that build reasoning.' : 'Answer questions from your guide.' },
              ].map((tile) => <div key={tile.title} className="rounded-2xl border border-border bg-background/80 p-3.5">
                <span className={`grid h-8 w-8 place-items-center rounded-xl ${tile.tone}`}>{tile.icon}</span>
                <p className="mt-2.5 text-sm font-bold text-primary">{tile.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{tile.body}</p>
              </div>)}
            </div>
          </div>
        </div>
        <p className="relative border-t border-border px-5 py-3 text-xs text-muted-foreground"><ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-[hsl(var(--ledger))]" />Only the learner and the currently assigned guide can read a one-to-one conversation.</p>
      </section>
    </div>
    <section className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5" aria-label="Notification settings">
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${browserOn ? 'bg-[hsl(var(--ledger))] text-primary-foreground' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`}><Bell className="h-5 w-5" /></span>
        <div>
          <h2 className="font-display font-bold text-primary">Browser notifications {browserOn && <span className="ml-1 rounded-full bg-[hsl(var(--ledger-soft))] px-2 py-0.5 align-middle text-[11px] font-bold text-[hsl(var(--ledger))]">On</span>}</h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">Get an alert when a message arrives while Adhyayaan is open. Alerts do not show message text.</p>
          {notificationError && <p className="mt-2 text-xs text-destructive" role="alert" data-testid="status-notification-error">{notificationError}</p>}
          {typeof window !== 'undefined' && !('Notification' in window) && <p className="mt-2 text-xs text-muted-foreground">This browser does not support browser notifications.</p>}
        </div>
      </div>
      <Button type="button" variant={browserOn ? 'outline' : 'default'} onClick={() => void toggleBrowserNotifications()} disabled={notificationPreference.isLoading || updateNotificationPreference.isPending || (!('Notification' in window) && !browserOn)} className="min-h-11" data-testid="button-toggle-browser-notifications">
        {updateNotificationPreference.isPending ? 'Saving…' : browserOn ? 'Turn off' : 'Turn on'}
      </Button>
    </section>
  </main>;
}

/* ------------------------------------------------------------------ */
/* Attachments                                                         */
/* ------------------------------------------------------------------ */

function AttachmentAction({ attachment, onPreview }: { attachment: MentorshipAttachment; onPreview: (url: string, name: string) => void }) {
  const file = useContext(SecureChatContext)?.files.get(attachment.id);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const Icon = attachment.isImage ? ImageIcon : FileText;
  async function openAttachment() {
    setActive(true);
    setError('');
    try {
      const blob = await loadMentorshipFile(attachment.id, attachment.contentType, attachment.encrypted, file?.key, file?.iv);
      const url = URL.createObjectURL(blob);
      if (attachment.isImage) onPreview(url, attachment.fileName);
      else {
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.rel = 'noopener';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setActive(false);
    }
  }
  const size = formatFileSize(attachment.size);
  return <div className="min-w-0">
    <button type="button" onClick={() => void openAttachment()} disabled={active} data-testid={`button-download-attachment-${attachment.id}`} className="flex min-h-12 w-full min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-2 text-left text-xs text-foreground hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${attachment.isImage ? 'bg-[hsl(var(--turmeric)/.25)] text-primary' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`}><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{active ? 'Opening…' : attachment.fileName}</span><span className="block text-[10px] text-muted-foreground">{size}</span></span>
      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </button>
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
  </div>;
}

function MentorshipAudioNote({ attachment }: { attachment: MentorshipAttachment }) {
  const file = useContext(SecureChatContext)?.files.get(attachment.id);
  const loadAudio = () => loadMentorshipFile(attachment.id, attachment.contentType, attachment.encrypted, file?.key, file?.iv);
  return <AudioNotePlayer id={attachment.id} label={attachment.fileName} load={loadAudio} />;
}

function MentorshipMedia({ attachment, kind, onPreview }: {
  attachment: MentorshipAttachment;
  kind: 'image' | 'video';
  onPreview: (url: string, name: string) => void;
}) {
  const { id, contentType, encrypted, fileName } = attachment;
  const file = useContext(SecureChatContext)?.files.get(id);
  const key = file?.key;
  const iv = file?.iv;
  const load = useCallback(
    (signal: AbortSignal) => loadMentorshipFile(id, contentType, encrypted, key, iv, signal),
    [id, contentType, encrypted, key, iv],
  );
  return <InlineChatMedia kind={kind} name={fileName} load={load} onPreview={onPreview} />;
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

function QuestionCard({ message, responses, isGuide, canAnswer, enrollmentId }: {
  message: MentorshipMessage; responses: MentorshipMessage[]; isGuide: boolean; canAnswer: boolean; enrollmentId: string;
}) {
  const qc = useQueryClient();
  const secure = useContext(SecureChatContext);
  const answer = useAnswerMentorshipQuestion();
  const latest = responses.at(-1);
  const responseForm = useForm<z.infer<typeof questionResponseSchema>>({
    resolver: zodResolver(questionResponseSchema),
    defaultValues: { response: latest?.body ?? '' },
  });
  const resetResponse = responseForm.reset;
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const options = message.question?.options ?? [];
  const multipleChoice = message.question?.type === 'multiple_choice';
  const changedExisting = responses.length > 1;

  useEffect(() => { resetResponse({ response: latest?.body ?? '' }); }, [latest?.id, latest?.body, resetResponse]);

  async function submitResponse(values: z.infer<typeof questionResponseSchema>) {
    const clean = values.response.trim();
    setError('');
    setSavedNotice('');
    if (multipleChoice && !options.includes(clean)) { setError('Choose one of the options shown.'); return; }
    if (!secure) { setError('Unlock secure chat before answering.'); return; }
    try {
      const id = crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: secure.viewerId, kind: 'question_response' }, { v: 1, body: clean });
      const saved = await answer.mutateAsync({ enrollmentId, questionId: message.id, data: { id, ciphertext } });
      const key = getListMentorshipMessagesQueryKey(enrollmentId);
      qc.setQueryData<MentorshipMessagesResponse>(key, (current) => {
        if (!current) return current;
        const messages = current.messages.filter((item) => item.id !== saved.id);
        messages.push(saved);
        messages.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
        return { ...current, messages };
      });
      void qc.invalidateQueries({ queryKey: getListMentorshipThreadsQueryKey() });
      responseForm.reset({ response: clean });
      setSavedNotice(latest ? 'Your response has been updated.' : 'Your response is saved.');
    } catch (cause) { setError(errMsg(cause)); }
  }

  const status = responses.length ? (changedExisting ? 'Updated response' : 'Answered') : isGuide ? 'Waiting for learner' : canAnswer ? 'Waiting for your response' : 'Learner response';
  return <article className="w-full overflow-hidden rounded-3xl border border-[hsl(var(--ledger))]/25 bg-card shadow-sm" data-testid={`question-card-${message.id}`}>
    <div className="bg-[hsl(var(--ledger))] px-4 py-4 text-primary-foreground sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-bold"><MessageCircleQuestion className="h-4 w-4" />A question to think through</span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${responses.length ? 'bg-primary-foreground text-[hsl(var(--ledger))]' : 'bg-primary-foreground/15'}`}>{status}</span>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words font-display text-base font-semibold leading-relaxed">{message.body}</p>
      <p className="mt-2 text-xs text-primary-foreground/75">{message.senderName} · {when(message.createdAt)}</p>
    </div>
    <div className="p-4 sm:p-5">
      <p className="text-xs leading-relaxed text-muted-foreground">Use this space to explain your thinking. This is for learning, not grading.</p>
      {canAnswer && <Form {...responseForm}><form onSubmit={responseForm.handleSubmit(submitResponse)} className="mt-4" data-testid={`form-answer-question-${message.id}`}>
        {multipleChoice
          ? <FormField control={responseForm.control} name="response" render={({ field }) => <FormItem>
            <FormLabel className="mb-2 block text-xs font-semibold text-foreground">Choose an option, then save your response</FormLabel>
            <FormControl><div className="grid gap-2" role="radiogroup" aria-label="Question options">
              {options.map((option, index) => <label key={`${option}-${index}`} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm leading-relaxed transition-colors ${field.value === option ? 'border-[hsl(var(--ledger))]/50 bg-[hsl(var(--ledger-soft))]/70' : 'border-border bg-background hover:border-[hsl(var(--ledger))]/35'}`}>
                <input type="radio" name={field.name} value={option} checked={field.value === option} onChange={() => field.onChange(option)} disabled={answer.isPending} className="mt-1 accent-[hsl(var(--ledger))]" />
                <span className="min-w-0 break-words">{option}</span>
              </label>)}
            </div></FormControl>
            <FormMessage />
          </FormItem>} />
          : <FormField control={responseForm.control} name="response" render={({ field }) => <FormItem>
            <FormLabel className="text-xs font-semibold text-foreground">Your response</FormLabel>
            <FormControl><textarea {...field} id={`answer-text-${message.id}`} maxLength={3000} rows={4} className="mt-2 min-h-28 w-full resize-y rounded-xl border border-input bg-background px-3 py-3 text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="Explain how you would approach it…" data-testid={`input-answer-question-${message.id}`} /></FormControl>
            <FormDescription className="text-[11px]">{field.value.length}/3,000 characters</FormDescription>
            <FormMessage />
          </FormItem>} />}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {multipleChoice && <span className="mr-auto text-[11px] text-muted-foreground">You can change your choice later.</span>}
          <Button type="submit" disabled={answer.isPending || !responseForm.watch('response').trim()} className="min-h-11" data-testid={`button-submit-answer-${message.id}`}>{answer.isPending ? 'Saving…' : latest ? 'Update response' : 'Save response'}</Button>
        </div>
      </form></Form>}
      {isGuide && !latest && <p className="mt-3 rounded-xl bg-background px-3 py-2.5 text-xs text-muted-foreground">The learner can respond here. Their latest response will stay with this question.</p>}
      {!canAnswer && !isGuide && <p className="mt-3 rounded-xl bg-background px-3 py-2.5 text-xs text-muted-foreground">Verify your guide to respond to this question.</p>}
      {latest && <div id={`message-${latest.id}`} className="mt-4 rounded-2xl border-l-4 border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft))]/50 p-3.5" data-testid={`question-response-${message.id}`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-primary">{latest.senderName}{latest.senderId === message.senderId ? '' : ' · Learner response'}</p><time className="text-[11px] text-muted-foreground" dateTime={latest.createdAt}>{when(latest.createdAt)}</time></div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{latest.body}</p>
        {changedExisting && <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[hsl(var(--ledger))]"><CheckCircle2 className="h-3.5 w-3.5" />Updated response</p>}
      </div>}
      {savedNotice && <p className="mt-3 text-xs font-semibold text-[hsl(var(--ledger))]" role="status" data-testid={`status-answer-saved-${message.id}`}>{savedNotice}</p>}
      {error && <p className="mt-3 text-xs text-destructive" role="alert" data-testid={`status-answer-error-${message.id}`}>{error}</p>}
    </div>
  </article>;
}

/** viewerId: the person reading. Whoever scheduled the session already has it on their calendar, so only the other person gets "Add to Google Calendar". */
function MeetingDetails({ message, title, now, viewerId, compact = false }: { message: MentorshipMessage; title: string; now: number; viewerId: string; compact?: boolean }) {
  const state = meetingState(message.meetingStartsAt, now);
  const start = message.meetingStartsAt ? new Date(message.meetingStartsAt) : null;
  const calendar = message.senderId === viewerId ? null : calendarUrl(message, title);
  // The link was checked by the sender's app; check it again here, because the server cannot.
  const canJoin = !!message.meetingUrl && isMeetUrl(message.meetingUrl) && state !== 'ended';
  return <div className="flex min-w-0 items-start gap-3">
    <span className={`grid shrink-0 place-items-center rounded-2xl text-center ${compact ? 'h-12 w-12' : 'h-14 w-14'} ${state === 'live' ? 'bg-accent text-accent-foreground' : state === 'ended' ? 'bg-secondary text-muted-foreground' : 'bg-[hsl(var(--ledger))] text-primary-foreground'}`} aria-hidden>
      {start && !Number.isNaN(start.getTime())
        ? <span className="leading-none"><span className="block text-[10px] font-bold uppercase">{start.toLocaleDateString('en-IN', { month: 'short' })}</span><span className={`block font-display font-black ${compact ? 'text-lg' : 'text-xl'}`}>{start.getDate()}</span></span>
        : <Video className="h-5 w-5" />}
    </span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="font-display font-bold text-primary">Google Meet session</p>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${MEETING_LABEL[state].className}`}>{MEETING_LABEL[state].text}</span>
      </div>
      {start && !Number.isNaN(start.getTime()) && <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{start.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · {clock(message.meetingStartsAt!)}</p>}
      {message.meetingAgenda && !compact && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{message.meetingAgenda}</p>}
      {message.meetingAgenda && compact && <p className="mt-1 truncate text-xs text-foreground/75">{message.meetingAgenda}</p>}
      {(canJoin || calendar) && <div className={`flex flex-wrap gap-2 ${compact ? 'mt-2' : 'mt-3'}`}>
        {canJoin && <a href={message.meetingUrl!} target="_blank" rel="noreferrer" data-testid={`link-join-meeting-${message.id}`} className={`inline-flex items-center justify-center gap-2 rounded-full font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${compact ? 'min-h-9 px-3.5 text-xs' : 'min-h-10 px-4 text-sm'} ${state === 'live' || state === 'soon' ? 'bg-accent text-accent-foreground hover:bg-accent/90' : 'bg-[hsl(var(--ledger))] text-primary-foreground hover:brightness-95'}`}><Video className="h-4 w-4" />{state === 'live' ? 'Join now' : compact ? 'Join' : 'Join session'}</a>}
        {calendar && state !== 'ended' && <a href={calendar} target="_blank" rel="noreferrer" data-testid={`link-calendar-meeting-${message.id}`} aria-label="Add to Google Calendar" className={`inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card font-semibold text-primary hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${compact ? 'min-h-9 px-3.5 text-xs' : 'min-h-10 px-4 text-sm'}`}><CalendarPlus className="h-4 w-4" />{compact ? 'Calendar' : 'Add to Google Calendar'}</a>}
      </div>}
    </div>
  </div>;
}

/** Sent → Seen are the only receipt states the API reports (readByCount). The swap fades only when it happens while on screen. */
function DeliveryIndicator({ message }: { message: MentorshipMessage }) {
  const seen = message.readByCount > 0;
  const initial = useRef(seen);
  const label = seen ? 'Seen' : 'Sent';
  return <span className={`mc-status inline-flex items-center ${seen && !initial.current ? 'mc-status-change' : ''}`} title={label} data-testid={`status-read-${message.id}`}>
    {seen ? <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden /> : <Check className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden />}
    <span className="sr-only">{label}</span>
  </span>;
}

function MessageCard({ message, own, canReply, canEdit, startsGroup, endsGroup, entering, replyPreview, onPreview, onReply, onSaveEdit, onDelete, onReact, busy, meetingTitle, now, highlighted }: {
  message: MentorshipMessage;
  own: boolean;
  canReply: boolean;
  canEdit: boolean;
  startsGroup: boolean;
  /** Last bubble of a same-sender run: it carries the directional corner. */
  endsGroup: boolean;
  /** Arrived after the conversation was opened: animate in once. */
  entering: boolean;
  replyPreview?: MentorshipMessage;
  onPreview: (url: string, name: string) => void;
  onReply: () => void;
  onSaveEdit: (body: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onReact: (reaction: ChatReactionInputReaction) => void;
  busy: boolean;
  meetingTitle: string;
  now: number;
  highlighted: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  useEffect(() => { if (!editing) setDraft(message.body); }, [editing, message.body]);
  async function saveEdit() {
    if (!draft.trim() || draft.trim() === message.body) { setEditing(false); return; }
    try { await onSaveEdit(draft.trim()); setEditing(false); } catch { /* The thread shows the save error; keep the draft open. */ }
  }
  const meeting = message.kind === 'meeting' && !message.deletedAt && !!message.meetingUrl;
  const bubble = !meeting;
  const hasFiles = !message.deletedAt && message.attachments.length > 0;
  const isEditing = editing && canEdit;
  // Time and receipt ride on the last text line; they get their own row only after files or the edit box.
  const inlineMeta = bubble && !hasFiles && !isEditing;
  // min-h-3.5 = the receipt icon's height, so incoming times (no icon) sit on the same line position as outgoing ones.
  const meta = <span className={`mc-meta inline-flex min-h-3.5 items-center gap-1 whitespace-nowrap text-[10.5px] leading-none tabular-nums ${inlineMeta ? 'float-right ml-2.5 mt-[0.45em]' : ''}`}>
    {message.editedAt && !message.deletedAt && <span>edited</span>}
    <time dateTime={message.createdAt} title={when(message.createdAt)}>{clock(message.createdAt)}</time>
    {own && !message.deletedAt && <DeliveryIndicator message={message} />}
  </span>;
  const shape = !bubble ? '' : own ? `mc-bubble mc-out ${endsGroup ? 'mc-tail' : ''}` : `mc-bubble mc-in ${endsGroup ? 'mc-tail' : ''}`;
  return <div id={`message-${message.id}`} className={`flex w-full scroll-mt-24 items-start gap-2 ${own ? 'justify-end' : 'justify-start'} ${startsGroup ? 'mt-4' : 'mt-1'} ${entering ? (own ? 'mc-enter-out' : 'mc-enter-in') : ''}`} data-testid={`message-row-${message.id}`}>
    {!own && (startsGroup ? <span className="mc-avatar grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-bold" aria-hidden="true">{initials(message.senderName)}</span> : <span className="w-7 shrink-0" aria-hidden />)}
    <div className={`flex min-w-0 max-w-[min(38rem,88%)] flex-col sm:max-w-[min(38rem,75%)] ${own ? 'items-end' : 'items-start'} ${meeting ? 'w-full sm:w-[30rem]' : ''}`}>
      {startsGroup && !own && <span className="mc-name mb-0.5 px-0.5 text-[11.5px] font-semibold">{message.senderName}</span>}
      <div className="group relative max-w-full">
        <article className={`min-w-0 max-w-full ${highlighted ? 'ring-4 ring-[hsl(var(--turmeric))]/70' : ''} ${meeting ? 'rounded-3xl border border-[hsl(var(--ledger))]/25 bg-card p-4 shadow-sm' : shape}`}
          aria-label={`${own ? 'You' : message.senderName}, ${when(message.createdAt)}`} data-testid={`message-${message.id}`}>
          {message.replyToMessageId && <div className="mc-quote mb-1.5 rounded-md border-l-[3px] px-2.5 py-1 text-xs" data-testid={`quote-message-${message.id}`}>
            <span className="font-semibold">{replyPreview?.senderName ?? 'Earlier message'}</span>
            <p className="mt-0.5 max-w-full truncate opacity-80">{replyPreview ? describe(replyPreview) : 'Message'}</p>
          </div>}
          {message.deletedAt ? <p className="mc-text flow-root italic opacity-75" data-testid={`text-deleted-message-${message.id}`}>This message was deleted.{inlineMeta && meta}</p>
            : isEditing ? <div className="min-w-[min(20rem,70vw)] space-y-2">
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={5000} rows={3} autoFocus
                className="min-h-20 w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Edit message" data-testid={`input-edit-message-${message.id}`} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => { setEditing(false); setDraft(message.body); }} disabled={busy} data-testid={`button-cancel-edit-${message.id}`}>Cancel</Button>
                <Button type="button" size="sm" onClick={() => void saveEdit()} disabled={busy || !draft.trim()} data-testid={`button-save-edit-${message.id}`}>{busy ? 'Saving…' : 'Save'}</Button>
              </div>
            </div>
              : meeting ? <div data-testid={`meeting-card-${message.id}`}><MeetingDetails message={message} title={meetingTitle} now={now} viewerId={own ? message.senderId : ''} /></div>
                : message.body ? <ChatMessageText body={message.body} className="mc-text" trailing={inlineMeta && meta} />
                  : inlineMeta && <p className="mc-text flow-root">{meta}</p>}
          {hasFiles && <div className={`${message.body ? 'mt-2' : ''} grid gap-2 sm:min-w-[16rem] sm:grid-cols-1`}>{message.attachments.map((attachment) => {
            if (attachment.contentType.startsWith('audio/')) return <MentorshipAudioNote key={attachment.id} attachment={attachment} />;
            const kind = chatMediaKind(attachment.contentType);
            return kind ? <MentorshipMedia key={attachment.id} attachment={attachment} kind={kind} onPreview={onPreview} />
              : <AttachmentAction key={attachment.id} attachment={attachment} onPreview={onPreview} />;
          })}</div>}
          {!inlineMeta && <p className={`mt-1 flex justify-end ${meeting ? 'text-muted-foreground' : ''}`}>{meta}</p>}
        </article>
        {!message.deletedAt && (!editing || !canEdit) && <MessageToolbar
          floating
          className={own ? 'right-3' : 'left-3'}
          messageId={message.id}
          canReply={canReply && message.kind !== 'question_response'}
          canEdit={canEdit && own && message.kind === 'text'}
          canDelete={own && message.kind === 'text'}
          onReply={onReply}
          onEdit={() => { setDraft(message.body); setEditing(true); }}
          onDelete={onDelete}
          onReact={onReact}
          busy={busy}
        />}
      </div>
      {!message.deletedAt && <ReactionPills messageId={message.id} values={message.reactions} onToggle={onReact} disabled={busy} />}
    </div>
  </div>;
}

/* ------------------------------------------------------------------ */
/* Context panel                                                       */
/* ------------------------------------------------------------------ */

function ContextPanel({ thread, isGuide, viewerId, messages, responsesByQuestion, onJump, onPreview, onSchedule, now, meetingTitle, className = '' }: {
  thread: MentorshipThread; isGuide: boolean; viewerId: string; messages: MentorshipMessage[]; responsesByQuestion: Map<string, MentorshipMessage[]>;
  onJump: (id: string) => void; onPreview: (url: string, name: string) => void; onSchedule?: () => void; now: number; meetingTitle: string; className?: string;
}) {
  const name = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const live = messages.filter((message) => !message.deletedAt);
  const meetings = live.filter((message) => message.kind === 'meeting')
    .map((message) => ({ message, state: meetingState(message.meetingStartsAt, now) }))
    .sort((a, b) => {
      const rank = (s: MeetingState) => (s === 'live' ? 0 : s === 'soon' ? 1 : s === 'upcoming' ? 2 : s === 'unscheduled' ? 3 : 4);
      return rank(a.state) - rank(b.state) || (a.message.meetingStartsAt ?? '').localeCompare(b.message.meetingStartsAt ?? '');
    });
  const questions = live.filter((message) => message.kind === 'question');
  const waiting = questions.filter((question) => !(responsesByQuestion.get(question.id)?.length)).length;
  const files = live.flatMap((message) => message.attachments.filter((a) => !a.contentType.startsWith('audio/')).map((attachment) => ({ attachment, message }))).reverse();
  const role = isGuide ? 'Learner' : 'Your Internship Guide';
  return <aside className={`ml-panel flex min-h-0 flex-col overflow-hidden ${className}`} aria-labelledby="ml-heading">
    <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3">
      <h2 id="ml-heading" className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#8D7957]">Your guide &amp; resources</h2>
      <SheetClose className="ml-close" aria-label="Close details" data-testid="button-close-conversation-details"><X className="h-4 w-4" aria-hidden /></SheetClose>
    </div>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pb-3 sm:px-4">
      <section className="ml-identity ml-rise" aria-label={`${isGuide ? 'Learner' : 'Guide'} and pathway`}>
        <OrbitArt className="ml-orbit-art" />
        <div className="relative flex items-center gap-3.5">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#FFCE70] text-[22px] font-bold text-[#20245E]" aria-hidden="true">{initials(name)}</span>
          <div className="min-w-0">
            <p className="break-words font-display text-[21px] font-bold leading-tight tracking-[-0.01em] text-white" data-testid="text-panel-contact-name">{name}</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#CBD0E6]">{role}</p>
          </div>
        </div>
        <div className="relative mt-4 border-t border-white/15 pt-3.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#FFCE70]">Your pathway</p>
          <p className="mt-1 break-words text-[13.5px] font-medium leading-[1.55] text-white" data-testid="text-panel-pathway">{thread.courseTitle}</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px] text-[#FFCE70]"><Clock3 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />{thread.hours}-hour pathway</p>
        </div>
      </section>

      <section className="ml-card ml-rise [animation-delay:50ms]" aria-labelledby="ml-sessions">
        <div className="flex items-center gap-3">
          <span className="ml-icon bg-[#F7E4D8] text-[#B75937]"><Video className="h-5 w-5" strokeWidth={1.75} aria-hidden /></span>
          <h3 id="ml-sessions" className="min-w-0 flex-1 text-[13.5px] font-semibold text-[#20245E]">Sessions</h3>
          {isGuide && onSchedule && <button type="button" onClick={onSchedule} className="ml-link" data-testid="button-panel-schedule">Schedule</button>}
          <span className="ml-count text-[24px]" aria-label={`${meetings.length} session${meetings.length === 1 ? '' : 's'}`}>{meetings.length}</span>
        </div>
        {meetings.length ? <ul className="mt-3 space-y-2">{meetings.slice(0, 4).map(({ message }) => <li key={message.id} className="ml-item p-3">
          <MeetingDetails message={message} title={meetingTitle} now={now} viewerId={viewerId} compact />
        </li>)}</ul>
          : <div className="mt-3 rounded-[10px] bg-[#F5F1E8] px-3 pb-3 pt-1 text-center">
            <CalendarArt className="mx-auto h-[104px] w-auto" />
            <p className="text-[12px] text-[#747487]">No sessions scheduled yet.</p>
          </div>}
      </section>

      <section className="ml-card ml-rise [animation-delay:100ms]" aria-labelledby="ml-questions">
        <div className="flex items-center gap-3">
          <span className="ml-icon bg-[#E5EEE8] text-[#34796A]"><MessageCircleQuestion className="h-5 w-5" strokeWidth={1.75} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h3 id="ml-questions" className="text-[13.5px] font-semibold text-[#20245E]">Learning questions</h3>
            <p className={`text-[11.5px] ${waiting ? 'font-medium text-[#B75937]' : 'text-[#747487]'}`}>{!questions.length ? 'No questions yet.' : waiting ? `${waiting} waiting for ${isGuide ? 'the learner' : 'your response'}` : 'All answered'}</p>
          </div>
          <span className="ml-count text-[22px]" aria-label={`${questions.length} question${questions.length === 1 ? '' : 's'}`}>{questions.length}</span>
        </div>
        {questions.length > 0 && <ul className="mt-2.5 space-y-1">{questions.slice(-4).reverse().map((question) => {
          const answered = !!responsesByQuestion.get(question.id)?.length;
          return <li key={question.id}><button type="button" onClick={() => onJump(question.id)} className="ml-row flex w-full items-start gap-2 px-2 py-2 text-left text-xs">
            {answered ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34796A]" aria-label="Answered" /> : <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-[#B75937]" aria-label="Waiting" />}
            <span className="line-clamp-2 min-w-0 break-words text-[#20245E]">{question.body}</span>
          </button></li>;
        })}</ul>}
      </section>

      <section className="ml-card ml-rise [animation-delay:150ms]" aria-labelledby="ml-files">
        <div className="flex items-center gap-3">
          <span className="ml-icon bg-[#E1E5F6] text-[#505D9D]"><Paperclip className="h-5 w-5" strokeWidth={1.75} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h3 id="ml-files" className="text-[13.5px] font-semibold text-[#20245E]">Shared files</h3>
            <p className="text-[11.5px] text-[#747487]">{!files.length ? 'No files shared yet.' : files.length > 5 ? 'Latest 5 shown' : 'Newest first'}</p>
          </div>
          <span className="ml-count text-[22px]" aria-label={`${files.length} file${files.length === 1 ? '' : 's'}`}>{files.length}</span>
        </div>
        {files.length > 0 && <ul className="mt-2.5 min-w-0 space-y-2">{files.slice(0, 5).map(({ attachment }) => <li key={attachment.id} className="min-w-0"><AttachmentAction attachment={attachment} onPreview={onPreview} /></li>)}</ul>}
      </section>
    </div>
  </aside>;
}

/* ------------------------------------------------------------------ */
/* Thread page                                                         */
/* ------------------------------------------------------------------ */

export default function MentorshipThreadPage() {
  const { enrollmentId = '' } = useParams<{ enrollmentId: string }>();
  return <MentorshipConversation key={enrollmentId} enrollmentId={enrollmentId} />;
}

const formatFileSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Five rounded strokes, short–medium–tall–medium–short: the idle voice-note mark. */
function WaveformIcon() {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
    <path d="M4 10.5v3M8 8v8M12 5v14M16 8v8M20 10.5v3" />
  </svg>;
}

function MentorshipConversation({ enrollmentId }: { enrollmentId: string }) {
  const { user, isLoading: authLoading } = useAuth();
  const qc = useQueryClient();
  const key = useMemo(() => getListMentorshipMessagesQueryKey(enrollmentId), [enrollmentId]);
  const threadKey = useMemo(() => getListMentorshipThreadsQueryKey(), []);
  const q = useListMentorshipMessages(enrollmentId, { query: { queryKey: key, enabled: !!user && !!enrollmentId } });
  const threadsQuery = useListMentorshipThreads({ query: { queryKey: threadKey, enabled: !!user } });
  const send = useSendMentorshipMessage();
  const uploadRequest = useRequestMentorshipUpload();
  const editMessage = useEditMentorshipMessage();
  const deleteMessage = useDeleteMentorshipMessage();
  const toggleReaction = useToggleMentorshipMessageReaction();
  const createMeet = useCreateMentorshipMeetEvent();
  const secure = useSecureThread(enrollmentId, user?.id);
  const [decrypted, setDecrypted] = useState<{ decrypt: SecureThread['decrypt']; entries: Map<string, Opened> } | null>(null);
  const opened = decrypted?.decrypt === secure.decrypt ? decrypted.entries : EMPTY_OPENED;
  const lastReceipt = useRef<{ createdAt: string; id: string } | null>(null);
  const calendarStatus = useGetGoogleAccount({ query: { queryKey: getGetGoogleAccountQueryKey(), enabled: !!user?.isGuide, staleTime: 60_000 } });
  const calendarConnected = !!calendarStatus.data?.calendarConnected;
  const now = useNow();
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [questionError, setQuestionError] = useState('');
  const [meetingError, setMeetingError] = useState('');
  const [pendingFiles, setPendingFiles] = useState<{ token: string; file: SecureAttachment }[]>([]);
  const pendingTokens = pendingFiles.map((item) => item.token);
  const pendingFileNames = pendingFiles.map((item) => item.file.name);
  const [replyingTo, setReplyingTo] = useState<MentorshipMessage | null>(null);
  const [typingPeer, setTypingPeer] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadFailed, setUploadFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [voiceNote, setVoiceNote] = useState<{ file: File; duration: number } | null>(null);
  const [sendError, setSendError] = useState('');
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const previewTrigger = useRef<HTMLElement | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [pasteError, setPasteError] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerTypingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActive = useRef(false);
  const lastTypingSent = useRef(0);
  const messageForm = useForm<z.infer<typeof messageSchema>>({ resolver: zodResolver(messageSchema), defaultValues: { body: '' } });
  const draftBody = messageForm.watch('body');
  const [multiline, setMultiline] = useState(false);
  const [recording, setRecording] = useState(false);
  const [sendFly, setSendFly] = useState(0);
  useLayoutEffect(() => {
    const el = messageInput.current;
    if (!el) return;
    // field-sizing grows the textarea natively; size it by hand where that isn't supported yet.
    if (!CSS.supports('field-sizing', 'content')) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
    setMultiline(el.scrollHeight > 48);
  }, [draftBody]);
  const questionForm = useForm<z.infer<typeof guideQuestionSchema>>({
    resolver: zodResolver(guideQuestionSchema),
    defaultValues: { prompt: '', type: 'open_response', optionsText: '' },
  });
  const meetingForm = useForm<z.infer<typeof meetingSchema>>({ resolver: zodResolver(meetingSchema), defaultValues: { mode: 'link', ...MEETING_DEFAULTS } });
  const meetingMode = meetingForm.watch('mode');
  const data = q.data;
  // Messages present when a conversation opens are history (0); later arrivals record when they first rendered,
  // so only they animate, once, and a re-render mid-animation does not restart or cut it.
  const firstSeen = useRef<{ thread: string; at: Map<string, number> } | null>(null);
  if (data && firstSeen.current?.thread !== enrollmentId) firstSeen.current = { thread: enrollmentId, at: new Map(data.messages.map((m) => [m.id, 0])) };
  const isEntering = (id: string) => {
    const seen = firstSeen.current?.at;
    if (!seen) return false;
    if (!seen.has(id)) seen.set(id, Date.now());
    const at = seen.get(id)!;
    return at > 0 && Date.now() - at < 400;
  };
  const thread = data?.thread;
  const canSend = secure.status === 'ready' && !!thread?.canSend && !!thread.guideId && !!user;
  const messageActionsBusy = editMessage.isPending || deleteMessage.isPending || toggleReaction.isPending;

  useTitle(thread ? `${thread.courseTitle} conversation` : 'Mentorship conversation');

  const cacheIncomingMessage = useCallback((message: MentorshipMessage, refreshList = false) => {
    qc.setQueryData<MentorshipMessagesResponse>(key, (current) => {
      if (!current) return current;
      const messages = current.messages.filter((item) => item.id !== message.id);
      messages.push(message);
      messages.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
      return { ...current, messages };
    });
    if (refreshList) void qc.invalidateQueries({ queryKey: threadKey });
  }, [key, qc, threadKey]);

  const refreshKeys = secure.refresh;

  useEffect(() => {
    if (!secure.unlocked || !data) return;
    const decrypt = secure.decrypt;
    const pending = data.messages.filter((message) => message.ciphertext && !message.deletedAt && opened.get(message.id)?.ciphertext !== message.ciphertext);
    if (!pending.length) return;
    let cancelled = false;
    void Promise.all(pending.map(async (message) => {
      const ciphertext = message.ciphertext!;
      try {
        const payload = await decrypt({ messageId: message.id, senderId: message.senderId, kind: message.kind }, ciphertext);
        return [message.id, { ciphertext, payload }] as const;
      } catch { return [message.id, { ciphertext, payload: null }] as const; }
    })).then((entries) => {
      if (cancelled) return;
      const next = new Map(opened);
      for (const [id, value] of entries) next.set(id, value);
      setDecrypted({ decrypt, entries: next });
    });
    return () => { cancelled = true; };
  }, [data, opened, secure.decrypt, secure.unlocked]);

  // Messages this person wrote that only a key kept in this browser opens move to the account key,
  // so they open in every browser. Each message is tried once per page visit.
  const moving = useRef(new Set<string>());
  const { isEarlier, moveToAccountKey } = secure;
  useEffect(() => {
    if (!data || !user || !canSend) return;
    for (const message of data.messages) {
      const entry = opened.get(message.id);
      if (message.senderId !== user.id || message.deletedAt || !message.ciphertext || moving.current.has(message.id)
        || entry?.ciphertext !== message.ciphertext || !entry.payload || !isEarlier(message.ciphertext)) continue;
      moving.current.add(message.id);
      void moveToAccountKey({ messageId: message.id, senderId: user.id, kind: message.kind }, entry.payload)
        .then(() => qc.invalidateQueries({ queryKey: key }))
        .catch(() => { /* It stays readable here and is tried again on the next visit. */ });
    }
  }, [canSend, data, isEarlier, key, moveToAccountKey, opened, qc, user]);

  const shownMessages = useMemo(() => (data?.messages ?? []).map((message) => present(message, opened.get(message.id))), [data, opened]);
  const secureFiles = useMemo(() => {
    const files = new Map<string, SecureAttachment>();
    for (const value of opened.values()) for (const file of value.payload?.attachments ?? []) files.set(file.id, file);
    return files;
  }, [opened]);
  const secureContext = useMemo(() => user ? { encrypt: secure.encrypt, files: secureFiles, viewerId: user.id } : null, [secure.encrypt, secureFiles, user]);

  /** Encrypts a file in the browser and uploads only the encrypted bytes. */
  async function uploadSecureFile(file: File, contentType = file.type): Promise<{ token: string; file: SecureAttachment }> {
    const sealed = await encryptFile(await file.arrayBuffer());
    const signed = await uploadRequest.mutateAsync({ enrollmentId, data: { size: sealed.bytes.byteLength } });
    await uploadChatCiphertext(signed.uploadUrl, sealed.bytes, signed.chunkSize,
      (percent) => setUploadStatus(`Uploading ${file.name}… ${percent}%`));
    return { token: signed.uploadToken, file: { id: signed.attachmentId, name: file.name, type: contentType, size: file.size, key: sealed.key, iv: sealed.iv } };
  }

  function setTyping(typing: boolean) {
    if (!enrollmentId || !canSend) return;
    if (typing) {
      const now = Date.now();
      if (!typingActive.current || now - lastTypingSent.current > 1200) {
        sendChatTyping({ kind: 'mentorship', id: enrollmentId }, true);
        lastTypingSent.current = now;
      }
      typingActive.current = true;
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      typingTimeout.current = setTimeout(() => setTyping(false), 2200);
    } else {
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      typingTimeout.current = null;
      if (typingActive.current) sendChatTyping({ kind: 'mentorship', id: enrollmentId }, false);
      typingActive.current = false;
    }
  }

  useEffect(() => {
    if (!enrollmentId || !user) return;
    const room = { kind: 'mentorship' as const, id: enrollmentId };
    const unsubscribe = subscribeChatRealtime(user.id, (event) => {
      if (event.type === 'resync' || (event.type === 'connection' && event.reconnected)) {
        void qc.invalidateQueries({ queryKey: key });
        void qc.invalidateQueries({ queryKey: threadKey });
        return;
      }
      if (event.type === 'mentorship.message' && event.enrollmentId === enrollmentId && event.message) {
        const message = event.message as MentorshipMessage;
        cacheIncomingMessage(message);
        return;
      }
      if (event.type === 'mentorship.keys' && event.enrollmentId === enrollmentId) {
        refreshKeys();
        void qc.invalidateQueries({ queryKey: key });
        void qc.invalidateQueries({ queryKey: threadKey });
        return;
      }
      if (event.type === 'mentorship.read' && event.enrollmentId === enrollmentId) {
        void qc.invalidateQueries({ queryKey: key });
        return;
      }
      if (event.type === 'mentorship.typing' && event.enrollmentId === enrollmentId && typeof event.name === 'string') {
        if (event.typing) {
          setTypingPeer(event.name);
          if (peerTypingTimeout.current) clearTimeout(peerTypingTimeout.current);
          peerTypingTimeout.current = setTimeout(() => setTypingPeer(''), 4500);
        } else {
          setTypingPeer('');
          if (peerTypingTimeout.current) clearTimeout(peerTypingTimeout.current);
          peerTypingTimeout.current = null;
        }
      }
    }, room);
    return () => {
      unsubscribe();
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      if (peerTypingTimeout.current) clearTimeout(peerTypingTimeout.current);
    };
  }, [cacheIncomingMessage, enrollmentId, key, qc, refreshKeys, threadKey, user]);

  useEffect(() => {
    const list = listRef.current;
    if (!secure.unlocked || !data || !user || !list || messageSearch.trim()) return;
    const readable = new Map(data.messages.filter((message) =>
      message.senderId !== user.id && !message.deletedAt
      && (!message.ciphertext || (opened.get(message.id)?.ciphertext === message.ciphertext && opened.get(message.id)?.payload)),
    ).map((message) => [`message-${message.id}`, message]));
    if (!readable.size) return;
    const observer = new IntersectionObserver((entries) => {
      if (document.visibilityState !== 'visible') return;
      let latest = lastReceipt.current;
      for (const entry of entries) {
        const message = entry.isIntersecting ? readable.get(entry.target.id) : undefined;
        if (message && (!latest || message.createdAt > latest.createdAt
          || (message.createdAt === latest.createdAt && message.id > latest.id))) latest = message;
      }
      if (!latest || latest === lastReceipt.current) return;
      const receipt = latest;
      lastReceipt.current = receipt;
      void markMentorshipThreadRead(enrollmentId, { messageId: receipt.id })
        .then(() => qc.invalidateQueries({ queryKey: threadKey }))
        .catch(() => { if (lastReceipt.current === receipt) lastReceipt.current = null; });
    }, { root: list });
    const observe = () => {
      observer.disconnect();
      for (const element of list.querySelectorAll('[id^="message-"]')) {
        if (readable.has(element.id)) observer.observe(element);
      }
    };
    observe();
    document.addEventListener('visibilitychange', observe);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [data, enrollmentId, messageSearch, opened, qc, secure.unlocked, threadKey, user]);

  // Keep the newest message in view. Scroll only the message list, so the page itself does not jump.
  const scrollToLatest = useCallback((smooth = true) => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  useEffect(() => { scrollToLatest(); }, [data?.messages.length, scrollToLatest]);
  useEffect(() => { if (data) scrollToLatest(false); }, [enrollmentId, !!data, scrollToLatest]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2200);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  function jumpTo(messageId: string) {
    setMessageSearch('');
    window.requestAnimationFrame(() => {
      document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightId(messageId);
    });
  }
  function startReply(message: MentorshipMessage) {
    setReplyingTo(message);
    window.setTimeout(() => messageInput.current?.focus(), 0);
  }
  function openMeeting() {
    // Keep a half-filled form, but prefer creating the event whenever Calendar is connected.
    if (!meetingForm.formState.isDirty) meetingForm.reset({ mode: calendarConnected ? 'create' : 'link', ...MEETING_DEFAULTS });
    else if (!calendarConnected) meetingForm.setValue('mode', 'link');
    setMeetingOpen(true); setMeetingError(''); setPasteError(''); setQuestionOpen(false);
  }
  function openQuestion() { setQuestionOpen(true); setQuestionError(''); setMeetingOpen(false); }
  async function pasteMeetLink() {
    setPasteError('');
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!isMeetUrl(text)) { setPasteError('The copied text is not a Google Meet link. Copy the link from Google Meet, then try again.'); return; }
      meetingForm.setValue('url', text, { shouldValidate: true });
    } catch {
      setPasteError('The browser did not allow pasting. Paste the link into the field instead.');
    }
  }
  async function saveMessage(messageId: string, body: string) {
    setSendError('');
    try {
      const original = opened.get(messageId)?.payload;
      if (!original || !user) throw new Error('This message cannot be edited on this device.');
      const ciphertext = await secure.encrypt({ messageId, senderId: user.id, kind: 'text' }, { ...original, body: body.trim() });
      const message = await editMessage.mutateAsync({ enrollmentId, messageId, data: { ciphertext } });
      cacheIncomingMessage(message, true);
    } catch (error) { setSendError(errMsg(error)); throw error; }
  }
  async function removeMessage(messageId: string) {
    setSendError('');
    try {
      const message = await deleteMessage.mutateAsync({ enrollmentId, messageId });
      cacheIncomingMessage(message, true);
    } catch (error) { setSendError(errMsg(error)); throw error; }
  }
  async function reactToMessage(messageId: string, reaction: ChatReactionInputReaction) {
    setSendError('');
    try {
      const result = await toggleReaction.mutateAsync({ enrollmentId, messageId, data: { reaction } });
      qc.setQueryData<MentorshipMessagesResponse>(key, (current) => current ? ({
        ...current,
        messages: current.messages.map((message) => message.id === messageId ? { ...message, reactions: result.reactions } : message),
      }) : current);
    } catch (error) { setSendError(errMsg(error)); }
  }
  async function submitText(values: z.infer<typeof messageSchema>) {
    const clean = values.body.trim();
    if (!clean && pendingTokens.length === 0 && !voiceNote) {
      messageForm.setError('body', { message: 'Write a message, attach a file or record a voice note.' });
      return;
    }
    if (!canSend || send.isPending || uploading || !user) return;
    setSendError('');
    setSendFly((n) => n + 1); // purely visual; not a delivery signal
    try {
      setTyping(false);
      const files = [...pendingFiles];
      if (voiceNote) {
        setUploading(true);
        setUploadStatus('Encrypting and uploading voice note…');
        files.push(await uploadSecureFile(voiceNote.file));
      }
      const id = crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: user.id, kind: 'text' }, { v: 1, body: clean, attachments: files.map((item) => item.file) });
      const uploadTokens = files.map((item) => item.token);
      const saved = await send.mutateAsync({ enrollmentId, data: { id, kind: 'text', ciphertext, ...(uploadTokens.length ? { uploadTokens } : {}), ...(replyingTo ? { replyToMessageId: replyingTo.id } : {}) } });
      cacheIncomingMessage(saved, true);
      messageForm.reset({ body: '' }); setReplyingTo(null); setPendingFiles([]); setVoiceNote(null); setUploadStatus(''); setUploadFailed(false);
    } catch (error) { setSendError(errMsg(error)); }
    finally { setUploading(false); }
  }
  async function submitMeeting(values: z.infer<typeof meetingSchema>) {
    if (!canSend) return;
    setMeetingError('');
    const agenda = values.agenda.trim();
    let meetingUrl = values.url.trim();
    let meetingStartsAt = values.startsAt ? new Date(values.startsAt).toISOString() : undefined;
    if (values.mode === 'create') {
      try {
        const event = await createMeet.mutateAsync({ enrollmentId, data: { startsAt: meetingStartsAt!, durationMinutes: Number(values.duration), ...(agenda ? { agenda } : {}) } });
        meetingUrl = event.meetingUrl;
        meetingStartsAt = event.startsAt;
      } catch (error) {
        if ((error as { status?: number }).status === 409) void calendarStatus.refetch();
        setMeetingError(errMsg(error));
        return;
      }
    }
    try {
      if (!isMeetUrl(meetingUrl)) throw new Error('Paste a valid Google Meet link.');
      if (!user) throw new Error('Sign in first.');
      const id = crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: user.id, kind: 'meeting' }, { v: 1, body: '', meetingUrl, meetingStartsAt: meetingStartsAt ?? null, meetingAgenda: agenda });
      const saved = await send.mutateAsync({ enrollmentId, data: { id, kind: 'meeting', ciphertext } });
      cacheIncomingMessage(saved, true);
      meetingForm.reset({ mode: calendarConnected ? 'create' : 'link', ...MEETING_DEFAULTS }); setMeetingOpen(false); setSendError('');
    } catch (error) {
      if (values.mode === 'create') {
        // The calendar event already exists; share its link without creating a second event.
        meetingForm.setValue('mode', 'link');
        meetingForm.setValue('url', meetingUrl);
        setMeetingError(`The session is on your Google Calendar and ${firstName(thread?.studentName ?? "the learner")} was invited, but it could not be posted here: ${errMsg(error)} Select “Share session” to try again.`);
      } else setMeetingError(errMsg(error));
    }
  }
  async function submitQuestion(values: z.infer<typeof guideQuestionSchema>) {
    const options = values.optionsText.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
    setQuestionError('');
    setSendError('');
    try {
      if (!user) throw new Error('Sign in first.');
      const id = crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: user.id, kind: 'question' }, {
        v: 1,
        body: values.prompt.trim(),
        question: { type: values.type, options: values.type === 'multiple_choice' ? options : [] },
      });
      const saved = await send.mutateAsync({ enrollmentId, data: { id, kind: 'question', ciphertext } });
      cacheIncomingMessage(saved, true);
      questionForm.reset({ prompt: '', type: 'open_response', optionsText: '' });
      setQuestionOpen(false);
    } catch (error) { setQuestionError(errMsg(error)); }
  }
  async function onFiles(files: FileList | null) {
    if (!files || !canSend) return;
    const selected = Array.from(files);
    if (selected.length + pendingTokens.length + (voiceNote ? 1 : 0) > MAX_FILES) { setUploadStatus(`You can add up to ${MAX_FILES} files to one message.`); return; }
    setUploading(true); setUploadStatus(''); setUploadFailed(false);
    let uploadedCount = 0;
    try {
      for (const file of selected) {
        const contentType = chatAttachmentType(file);
        if (!ACCEPTED.includes(contentType)) throw new Error(`${file.name} has an unsupported file type. Video formats include MP4, WebM, and MOV.`);
        if (!file.size) throw new Error(`${file.name} is empty.`);
        const maxMB = chatMediaKind(contentType) === 'video' ? MAX_VIDEO_MB : MAX_FILE_MB;
        if (file.size > maxMB * BYTES_PER_MB) {
          const size = (file.size / BYTES_PER_MB).toFixed(1);
          throw new Error(`${file.name} is ${size} MB. The limit for this file type is ${maxMB} MB.`);
        }
        setUploadStatus(`Encrypting and uploading ${file.name}…`);
        const uploaded = await uploadSecureFile(file, contentType);
        setPendingFiles((current) => [...current, uploaded]);
        messageForm.clearErrors('body');
        uploadedCount += 1;
        setUploadStatus(`${uploadedCount} ${uploadedCount === 1 ? 'file is' : 'files are'} ready. Uploading remaining files…`);
      }
      setUploadStatus(`${uploadedCount} ${uploadedCount === 1 ? 'file is' : 'files are'} ready to send.`);
    } catch (error) {
      const detail = errMsg(error);
      setUploadFailed(true);
      setUploadStatus(uploadedCount ? `${uploadedCount} file${uploadedCount === 1 ? '' : 's'} uploaded and ready. ${detail}` : detail);
    }
    finally { setUploading(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  function openPreview(url: string, name: string) {
    previewTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPreview({ url, name });
  }

  if (authLoading || q.isLoading) return <main className="mx-auto max-w-5xl p-4 sm:p-8"><PageSkeleton /></main>;
  if (!user) return <main className="mx-auto max-w-4xl p-4 sm:p-8"><EmptyPanel title="Sign in to open this conversation" icon={<LockKeyhole className="h-6 w-6" />}><p>Your guide messages and shared files are private. Sign in to continue.</p><Button asChild variant="outline" className="mt-4"><Link href="/login">Sign in</Link></Button></EmptyPanel></main>;
  if (q.isError || !data || !thread) return <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-8"><Link href="/mentorship" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground"><ArrowLeft className="h-4 w-4" />All conversations</Link><ErrorPanel title="We could not open this conversation" message={errMsg(q.error)} onRetry={() => q.refetch()} /></main>;
  const isGuide = !!user.isGuide;
  const messages = shownMessages;
  const responsesByQuestion = new Map<string, MentorshipMessage[]>();
  messages.filter((message) => message.kind === 'question_response' && message.replyToMessageId).forEach((response) => {
    const group = responsesByQuestion.get(response.replyToMessageId!) ?? [];
    group.push(response);
    group.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    responsesByQuestion.set(response.replyToMessageId!, group);
  });
  const visibleMessages = messages.filter((message) => message.kind !== 'question_response').filter((message) => {
    const term = messageSearch.trim().toLocaleLowerCase();
    if (!term) return true;
    const answers = responsesByQuestion.get(message.id) ?? [];
    const attachmentNames = message.attachments.map((attachment) => attachment.fileName);
    return [message.body, message.senderName, ...attachmentNames, ...answers.map((answer) => answer.body)]
      .join(' ').toLocaleLowerCase().includes(term);
  });
  const messageDays = new Map<string, MentorshipMessage[]>();
  for (const message of visibleMessages) {
    const day = dayHeading(message.createdAt);
    const dayMessages = messageDays.get(day) ?? [];
    dayMessages.push(message);
    messageDays.set(day, dayMessages);
  }
  const messagesById = new Map(messages.map((message) => [message.id, message]));
  const contactName = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const meetingTitle = `Mentorship session · ${thread.courseTitle}`;
  const nextMeeting = messages
    .filter((message) => message.kind === 'meeting' && !message.deletedAt)
    .map((message) => ({ message, state: meetingState(message.meetingStartsAt, now) }))
    .filter(({ state }) => state === 'upcoming' || state === 'soon' || state === 'live')
    .sort((a, b) => (a.message.meetingStartsAt ?? '').localeCompare(b.message.meetingStartsAt ?? ''))[0]?.message;

  const threadAside = <aside className="hidden min-h-0 min-w-0 lg:block"><ThreadList threads={threadsQuery.data} userId={user?.id} selectedId={enrollmentId} loading={threadsQuery.isLoading} error={threadsQuery.isError ? errMsg(threadsQuery.error) : undefined} onRetry={() => void threadsQuery.refetch()} isGuide={isGuide} className="h-full" /></aside>;
  if (!secure.unlocked || !secureContext) return <main className="flex min-w-0 flex-col gap-3">
    <Link href="/mentorship" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary lg:hidden" data-testid="link-back-mentorship"><ArrowLeft className="h-4 w-4" />All conversations</Link>
    <div className="grid min-w-0 gap-4 lg:h-[calc(100dvh-10rem)] lg:min-h-[34rem] lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)]">
      {threadAside}
      <SecureChatGate secure={secure} contactName={contactName} courseTitle={thread.courseTitle} />
    </div>
  </main>;

  return <SecureChatContext.Provider value={secureContext}><main className="flex min-w-0 flex-col gap-3">
    <Link href="/mentorship" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary lg:hidden" data-testid="link-back-mentorship"><ArrowLeft className="h-4 w-4" />All conversations</Link>
    <div className="grid min-w-0 gap-4 lg:h-[calc(100dvh-10rem)] lg:min-h-[34rem] lg:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)]">
      {threadAside}

      <section className="flex h-[calc(100dvh-15rem)] min-h-[28rem] min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[0_18px_40px_-28px_hsl(var(--primary)/.45)] lg:h-full lg:min-h-0" aria-label={`Conversation about ${thread.courseTitle}`}>
        <header className="flex min-w-0 shrink-0 items-center gap-3 border-b border-border px-3 py-3 sm:px-5">
          <span className="relative">
            <Avatar name={contactName} seed={isGuide ? thread.studentId : thread.guideId ?? contactName} size="lg" />
            {thread.canSend && <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-[hsl(var(--ledger))]" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-lg font-black text-primary sm:text-xl" data-testid="text-thread-course-title">{contactName}</h1>
            <p className="truncate text-xs text-muted-foreground">{typingPeer
              ? <span className="font-semibold text-[hsl(var(--ledger))]">typing…</span>
              : <>{thread.courseTitle} · {thread.hours}-hour pathway</>}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isGuide && canSend && <Button type="button" onClick={openMeeting} className="hidden min-h-10 rounded-full bg-[hsl(var(--ledger))] px-4 text-primary-foreground hover:bg-[hsl(var(--ledger))]/90 md:inline-flex" data-testid="button-header-meeting"><Video className="mr-2 h-4 w-4" />Schedule Meet</Button>}
            <button ref={detailsTrigger} type="button" onClick={() => setDetailsOpen(true)} aria-label="Conversation details" title="Sessions, questions and files" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-open-details"><PanelRightOpen className="h-4 w-4" /></button>
            <button type="button" onClick={() => { setMessageSearchOpen((open) => !open); setMessageSearch(''); }} aria-label={messageSearchOpen ? 'Close message search' : 'Search this conversation'} aria-expanded={messageSearchOpen} className={`grid h-10 w-10 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${messageSearchOpen ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-secondary hover:text-primary'}`} data-testid="button-toggle-message-search"><Search className="h-4 w-4" /></button>
          </div>
        </header>
        <SecureChatNotice secure={secure} hasUnreadable={messages.some((message) => !!message.ciphertext && !message.deletedAt
          && opened.get(message.id)?.ciphertext === message.ciphertext && !opened.get(message.id)?.payload)} />
        {!thread.guideId && <div role="status" data-testid="status-guide-pending" className="flex shrink-0 gap-3 border-b border-accent/20 bg-accent/5 px-4 py-3 text-sm"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><p><strong>Guide assignment pending.</strong> The programme team will match a guide. You can read this space, but cannot send messages yet.</p></div>}
        {nextMeeting && <div className="shrink-0 border-b border-border bg-[hsl(var(--ledger-soft))]/60 px-3 py-3 sm:px-5" data-testid="banner-next-meeting">
          <MeetingDetails message={nextMeeting} title={meetingTitle} now={now} viewerId={user.id} compact />
        </div>}
        {messageSearchOpen && <label className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border bg-background px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="sr-only">Search messages in this conversation</span>
          <input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Search messages, people or files" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" data-testid="input-search-mentorship-messages" />
          {messageSearch && <span className="text-xs text-muted-foreground">{visibleMessages.length} found</span>}
          {messageSearch && <button type="button" onClick={() => setMessageSearch('')} aria-label="Clear message search" className="grid h-8 w-8 place-items-center rounded-full hover:bg-secondary" data-testid="button-clear-message-search"><X className="h-4 w-4" /></button>}
        </label>}

        <div className="relative min-h-0 flex-1">
          <div ref={listRef} onScroll={(event) => { const el = event.currentTarget; setAwayFromLatest(el.scrollHeight - el.scrollTop - el.clientHeight > 240); }}
            className="h-full overflow-y-auto overscroll-contain bg-background/70 px-3 pb-4 pt-2 sm:px-6 [background-image:radial-gradient(hsl(var(--primary)/.06)_1px,transparent_1.1px)] [background-size:20px_20px]" data-testid="list-mentorship-messages" aria-live="polite">
            {messages.length === 0 ? <div className="grid h-full place-items-center py-10"><div className="max-w-sm text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-3xl bg-[hsl(var(--ledger))] text-primary-foreground shadow-lg"><MessageCircle className="h-6 w-6" /></span>
              <p className="mt-4 font-display text-xl font-black text-primary">Start the conversation</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{isGuide ? `Say hello to ${firstName(contactName)}, ask how the project is going, or schedule a first Google Meet session.` : 'Ask about your project, share an update, or attach a file that will help your guide.'}</p>
              {isGuide && canSend && <Button type="button" variant="outline" onClick={openMeeting} className="mt-4 min-h-11 rounded-full"><Video className="mr-2 h-4 w-4" />Schedule a first session</Button>}
            </div></div>
              : !visibleMessages.length ? <div className="grid h-full place-items-center py-12 text-center"><div><Search className="mx-auto h-6 w-6 text-muted-foreground" /><p className="mt-3 text-sm font-semibold text-primary">No messages found</p><p className="mt-1 text-xs text-muted-foreground">Try another word or file name.</p></div></div>
                : Array.from(messageDays.entries()).map(([day, dayMessages]) => <div key={day} data-testid={`message-day-${day.toLowerCase().replace(/\s+/g, '-')}`}>
                  <div className="mt-5 flex items-center gap-3" role="separator" aria-label={day}><span className="h-px flex-1 bg-border/80" /><span className="text-[11px] font-medium tabular-nums text-muted-foreground">{day}</span><span className="h-px flex-1 bg-border/80" /></div>
                  {dayMessages.map((message, index) => {
                    const previous = dayMessages[index - 1];
                    const next = dayMessages[index + 1];
                    const joins = (a: MentorshipMessage, b: MentorshipMessage) => a.senderId === b.senderId && a.kind === 'text' && b.kind === 'text'
                      && Date.parse(b.createdAt) - Date.parse(a.createdAt) <= 5 * 60_000;
                    const startsGroup = !previous || !joins(previous, message);
                    const endsGroup = !next || !joins(message, next);
                    const canReply = canSend && (!thread.guideAssignedAt || message.createdAt >= thread.guideAssignedAt);
                    if (message.kind === 'question' && message.question) {
                      return <div key={message.id} id={`message-${message.id}`} className={`mt-4 w-full scroll-mt-24 sm:max-w-[min(44rem,92%)] ${highlightId === message.id ? 'rounded-3xl ring-4 ring-[hsl(var(--turmeric))]/70' : ''}`}>
                        <div className="group relative">
                          <QuestionCard message={message} responses={responsesByQuestion.get(message.id) ?? []} isGuide={isGuide} canAnswer={user.id === thread.studentId && canReply} enrollmentId={enrollmentId} />
                          {!message.deletedAt && <MessageToolbar floating className="right-4" messageId={message.id} canReply={canReply} onReply={() => startReply(message)} canEdit={false} canDelete={false} onEdit={() => {}} onDelete={async () => {}} onReact={(reaction) => void reactToMessage(message.id, reaction)} busy={messageActionsBusy} />}
                        </div>
                        {!message.deletedAt && <ReactionPills messageId={message.id} values={message.reactions} onToggle={(reaction) => void reactToMessage(message.id, reaction)} disabled={messageActionsBusy} />}
                      </div>;
                    }
                    return <MessageCard key={message.id} message={message} own={message.senderId === user.id} startsGroup={startsGroup} endsGroup={endsGroup} entering={isEntering(message.id)}
                      canReply={canReply} canEdit={canReply && !!message.ciphertext && secure.isCurrent(message.ciphertext) && !!opened.get(message.id)?.payload}
                      replyPreview={message.replyToMessageId ? messagesById.get(message.replyToMessageId) : undefined} onPreview={openPreview}
                      onReply={() => startReply(message)} onSaveEdit={(body) => saveMessage(message.id, body)} onDelete={() => removeMessage(message.id)}
                      onReact={(reaction) => void reactToMessage(message.id, reaction)} busy={messageActionsBusy} meetingTitle={meetingTitle} now={now} highlighted={highlightId === message.id} />;
                  })}
                </div>)}
            {typingPeer && <div className="mc-enter-in mt-4 flex items-end gap-2" role="status" data-testid="status-mentorship-typing">
              <span className="mc-avatar grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-bold" aria-hidden="true">{initials(typingPeer)}</span>
              <span className="mc-bubble mc-in mc-tail flex items-center gap-1 px-3 py-2.5" aria-label={`${typingPeer} is typing`}>
                <span className="mc-dot" /><span className="mc-dot [animation-delay:160ms]" /><span className="mc-dot [animation-delay:320ms]" />
              </span>
            </div>}
          </div>
          {awayFromLatest && <button type="button" onClick={() => scrollToLatest()} className="absolute bottom-3 left-1/2 inline-flex min-h-10 -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-jump-latest"><ArrowDown className="h-4 w-4" />Latest messages</button>}
        </div>

        {sendError && <p className="mx-3 mt-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert" data-testid="status-send-error">{sendError}</p>}
        {canSend && <div className="max-h-[55%] shrink-0 overflow-y-auto overscroll-contain border-t border-border bg-card px-3 pb-3 pt-2.5 sm:px-5">
          <Form {...messageForm}><form onSubmit={messageForm.handleSubmit(submitText)} className="space-y-2" data-testid="form-send-message">
            {replyingTo && <div className="flex items-center gap-3 rounded-2xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger-soft))]/50 px-3 py-2" data-testid="banner-reply-to-mentorship-message">
              <span className="h-8 w-1 rounded-full bg-[hsl(var(--ledger))]" />
              <div className="min-w-0 flex-1"><p className="text-xs font-bold text-[hsl(var(--ledger))]">Replying to {replyingTo.senderId === user.id ? 'yourself' : replyingTo.senderName}</p><p className="truncate text-xs text-muted-foreground">{describe(replyingTo)}</p></div>
              <button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply" className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid="button-cancel-mentorship-reply"><X className="h-4 w-4" /></button>
            </div>}
            {pendingFiles.length > 0 && <ul className="flex flex-wrap gap-1.5" aria-label={`${pendingFiles.length} attachment${pendingFiles.length === 1 ? '' : 's'} ready to send`} data-testid="list-pending-mentorship-attachments">
              {pendingFiles.map((item) => <li key={item.token} className="fc-file">
                {item.file.type.startsWith('image/') ? <ImageIcon className="h-4 w-4 shrink-0" aria-hidden /> : <FileText className="h-4 w-4 shrink-0" aria-hidden />}
                <span className="min-w-0 max-w-[14rem] truncate font-medium">{item.file.name}</span>
                <small className="shrink-0 tabular-nums">{formatFileSize(item.file.size)}</small>
                <button type="button" onClick={() => setPendingFiles((current) => current.filter((pending) => pending.token !== item.token))} disabled={send.isPending || uploading} aria-label={`Remove ${item.file.name}`} data-testid="button-remove-pending-attachment"><X className="h-3.5 w-3.5" /></button>
              </li>)}
            </ul>}
            {uploadStatus && <p className={`px-3 text-xs ${uploadFailed ? 'text-destructive' : 'text-muted-foreground'}`} role={uploadFailed ? 'alert' : 'status'} data-testid={uploadFailed ? 'status-upload-error' : 'status-upload'}>{uploadStatus}</p>}
            <div className={`fc ${multiline || voiceNote ? 'fc-multi' : ''} ${recording ? 'fc-recording' : ''}`} data-testid="composer-surface">
              {!recording && <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading || pendingTokens.length + (voiceNote ? 1 : 0) >= MAX_FILES} className="fc-tool fc-attach" aria-label="Attach files" title="Attach files" data-testid="button-attach-file"><Paperclip className="h-[21px] w-[21px]" strokeWidth={1.75} aria-hidden /></button>}
              {!recording && isGuide && <button type="button" onClick={openMeeting} disabled={send.isPending} aria-haspopup="dialog" aria-expanded={meetingOpen} aria-label="Schedule a Google Meet session" title="Schedule a Google Meet session" className="fc-tool" data-testid="button-open-meeting"><Video className="h-5 w-5" strokeWidth={1.75} aria-hidden /></button>}
              {!recording && isGuide && <button type="button" onClick={openQuestion} disabled={send.isPending} aria-haspopup="dialog" aria-expanded={questionOpen} aria-label="Ask a learning question" title="Ask a learning question" className="fc-tool" data-testid="button-open-question"><MessageCircleQuestion className="h-5 w-5" strokeWidth={1.75} aria-hidden /></button>}
              <FormField control={messageForm.control} name="body" render={({ field }) => <FormItem className={`fc-field space-y-0 ${recording ? 'hidden' : ''}`}><FormLabel className="sr-only">{isGuide ? `Message ${firstName(contactName)}` : 'Message your guide'}</FormLabel><FormControl><textarea {...field} ref={(element) => { field.ref(element); messageInput.current = element; }} onChange={(event) => { field.onChange(event); setTyping(true); }} onBlur={() => { field.onBlur(); setTyping(false); }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void messageForm.handleSubmit(submitText)(); } }} maxLength={5000} rows={1} placeholder={isGuide ? `Message ${firstName(contactName)}…` : 'Message your guide…'} disabled={!canSend || uploading} aria-describedby="composer-hint" className="fc-input disabled:opacity-60" data-testid="input-message-body" /></FormControl><FormMessage className="px-0.5 pb-1 text-xs" /></FormItem>} />
              <VoiceNoteRecorder compact idleIcon={<WaveformIcon />} idleClassName="fc-tool fc-voice" onRecordingChange={setRecording} file={voiceNote?.file ?? null} duration={voiceNote?.duration ?? 0} onChange={(file, duration) => setVoiceNote(file ? { file, duration } : null)} disabled={!canSend || uploading || send.isPending || pendingTokens.length >= MAX_FILES} testId="mentorship" />
              {!recording && <button type="submit" aria-label={uploading ? 'Uploading attachments' : send.isPending ? 'Sending message' : 'Send message'} aria-busy={uploading || send.isPending} disabled={send.isPending || uploading || (!draftBody.trim() && pendingTokens.length === 0 && !voiceNote)} className="fc-send" data-testid="button-send-message">
                {uploading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ArrowRight key={sendFly} className={`h-[22px] w-[22px] ${sendFly ? 'fc-fly' : ''}`} strokeWidth={2} aria-hidden />}
              </button>}
              <span id="composer-hint" className="sr-only">Enter to send, Shift + Enter for a new line. Up to {MAX_FILES} files: videos up to {MAX_VIDEO_MB} MB each, other files up to {MAX_FILE_MB} MB each.</span>
              <input ref={fileInput} type="file" multiple accept={[...ACCEPTED, '.mp4', '.webm', '.mov'].join(',')} onChange={(e) => void onFiles(e.target.files)} className="sr-only" tabIndex={-1} aria-label="Choose images, videos, or documents" data-testid="input-attachment-file" />
            </div>
          </form></Form>
        </div>}
      </section>

      <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
        <SheetContent side="right" hideClose overlayClassName="ml-overlay" onCloseAutoFocus={(event) => { event.preventDefault(); if (!document.activeElement || document.activeElement === document.body) detailsTrigger.current?.focus(); }} className="ml-sheet w-[min(24rem,100vw)] overflow-hidden border-l-0 bg-transparent p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-none sm:max-w-none sm:p-2.5" data-testid="sheet-conversation-details">
          <SheetTitle className="sr-only">Conversation details</SheetTitle>
          <SheetDescription className="sr-only">Sessions, learning questions and shared files in this conversation.</SheetDescription>
          <ContextPanel thread={thread} isGuide={isGuide} viewerId={user.id} messages={messages} responsesByQuestion={responsesByQuestion}
            onJump={(id) => { setDetailsOpen(false); jumpTo(id); }} onPreview={openPreview}
            onSchedule={isGuide && canSend ? () => { setDetailsOpen(false); openMeeting(); } : undefined} now={now} meetingTitle={meetingTitle} className="h-full" />
        </SheetContent>
      </Sheet>

      {isGuide && <Dialog open={meetingOpen} onOpenChange={(open) => { setMeetingOpen(open); if (!open) { setMeetingError(''); setPasteError(''); } }}>
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-h-[calc(100dvh-3rem)]" data-testid="dialog-create-meeting">
          <DialogHeader className="shrink-0 border-b border-border bg-background px-4 py-4 pr-12 sm:px-6 sm:py-5">
            <DialogTitle className="flex items-center gap-2.5 font-display text-xl font-bold text-primary"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[hsl(var(--ledger))] text-primary-foreground"><Video className="h-5 w-5" /></span>Schedule a Google Meet session</DialogTitle>
            <DialogDescription className="leading-relaxed">{meetingMode === 'create'
              ? <>The session goes on your Google Calendar with a Meet link, and {firstName(contactName)} gets an email invite.</>
              : <>Share a Meet link with {firstName(contactName)}. They can join from the chat and add it to Google Calendar.</>}</DialogDescription>
          </DialogHeader>
          <Form {...meetingForm}><form onSubmit={meetingForm.handleSubmit(submitMeeting)} noValidate className="flex min-h-0 flex-1 flex-col" data-testid="form-meeting">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              {calendarStatus.data?.available && <div role="radiogroup" aria-label="How to add the Meet link" className="grid gap-2 sm:grid-cols-2">
                {calendarConnected
                  ? <button type="button" role="radio" aria-checked={meetingMode === 'create'} onClick={() => { meetingForm.setValue('mode', 'create'); meetingForm.clearErrors(); }} className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${meetingMode === 'create' ? 'border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft))]/70 ring-1 ring-[hsl(var(--ledger))]' : 'border-border bg-background hover:border-primary/30'}`} data-testid="option-meet-create">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${meetingMode === 'create' ? 'bg-[hsl(var(--ledger))] text-primary-foreground' : 'bg-muted text-primary'}`}><CalendarPlus className="h-4 w-4" /></span>
                      <span className="min-w-0"><span className="block text-sm font-bold text-primary">Create with Google Calendar</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">Meet link and invite from {calendarStatus.data.email}</span></span>
                    </button>
                  : <a href={calendarConnectHref()} className="flex items-start gap-3 rounded-2xl border border-dashed border-[hsl(var(--ledger))]/50 bg-[hsl(var(--ledger-soft))]/40 p-3 text-left hover:border-[hsl(var(--ledger))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-connect-calendar">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-card text-[hsl(var(--ledger))] shadow-sm"><CalendarPlus className="h-4 w-4" /></span>
                      <span className="min-w-0"><span className="flex items-center gap-1 text-sm font-bold text-primary">Connect Google Calendar <ArrowUpRight className="h-3.5 w-3.5" /></span><span className="mt-0.5 block text-xs text-muted-foreground">Create Meet links and email invites in one step.</span></span>
                    </a>}
                <button type="button" role="radio" aria-checked={meetingMode === 'link'} onClick={() => { meetingForm.setValue('mode', 'link'); meetingForm.clearErrors(); }} className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${meetingMode === 'link' ? 'border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft))]/70 ring-1 ring-[hsl(var(--ledger))]' : 'border-border bg-background hover:border-primary/30'}`} data-testid="option-meet-link">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${meetingMode === 'link' ? 'bg-[hsl(var(--ledger))] text-primary-foreground' : 'bg-muted text-primary'}`}><Link2 className="h-4 w-4" /></span>
                  <span className="min-w-0"><span className="block text-sm font-bold text-primary">Paste a Meet link</span><span className="mt-0.5 block text-xs text-muted-foreground">Use a meeting you made in Google Meet.</span></span>
                </button>
              </div>}
              {meetingMode === 'link' && <>
                <ol className="grid gap-2 sm:grid-cols-2">
                  <li className="rounded-2xl border border-border bg-background p-3">
                    <p className="text-xs font-bold text-primary">1. Create a meeting</p>
                    <p className="mt-1 text-xs text-muted-foreground">Opens Google Meet in a new tab with a new meeting.</p>
                    <a href="https://meet.google.com/new" target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-full bg-[hsl(var(--ledger))] px-4 text-sm font-bold text-primary-foreground hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="link-create-meet">Create a Meet link <ArrowUpRight className="h-4 w-4" /></a>
                  </li>
                  <li className="rounded-2xl border border-border bg-background p-3">
                    <p className="text-xs font-bold text-primary">2. Copy the link, then paste it here</p>
                    <p className="mt-1 text-xs text-muted-foreground">In Meet, choose <strong>Copy joining info</strong> or copy the address bar.</p>
                    <button type="button" onClick={() => void pasteMeetLink()} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-primary hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-paste-meet"><ClipboardPaste className="h-4 w-4" />Paste link</button>
                  </li>
                </ol>
                {pasteError && <p className="text-xs text-destructive" role="alert">{pasteError}</p>}
                <FormField control={meetingForm.control} name="url" render={({ field }) => <FormItem>
                  <FormLabel className="text-sm font-semibold">Google Meet link</FormLabel>
                  <FormControl><input {...field} type="url" placeholder="https://meet.google.com/abc-defg-hij" className="mt-1 h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" data-testid="input-meeting-url" /></FormControl>
                  <FormMessage />
                </FormItem>} />
              </>}
              <FormField control={meetingForm.control} name="startsAt" render={({ field, fieldState }) => <FormItem>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <FormLabel className="text-sm font-semibold">When {meetingMode === 'link' && <span className="font-normal text-muted-foreground">(optional)</span>}</FormLabel>
                  <FormDescription className="text-[11px]">{meetingMode === 'create' ? `Times in ${Intl.DateTimeFormat().resolvedOptions().timeZone.replace('Calcutta', 'Kolkata')}` : 'With a time, the learner can add it to Google Calendar.'}</FormDescription>
                </div>
                <FormControl><SessionTimePicker value={field.value} onChange={(next) => field.onChange(next)} optional={meetingMode === 'link'} invalid={!!fieldState.error}
                  durationMinutes={meetingMode === 'create' ? Number(meetingForm.watch('duration')) : undefined} /></FormControl>
                <FormMessage />
              </FormItem>} />
              {meetingMode === 'create' && <FormField control={meetingForm.control} name="duration" render={({ field }) => <FormItem>
                <FormLabel className="text-sm font-semibold">Length</FormLabel>
                <FormControl><div role="radiogroup" aria-label="Session length" className="mt-1 grid grid-cols-4 gap-1 rounded-2xl border border-border bg-background/60 p-1" data-testid="select-meeting-duration">
                  {MEET_DURATIONS.map((minutes) => <button key={minutes} type="button" role="radio" aria-checked={field.value === minutes} onClick={() => field.onChange(minutes)}
                    className={`min-h-10 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${field.value === minutes ? 'bg-primary text-primary-foreground shadow-sm' : 'text-foreground hover:bg-card'}`}
                    data-testid={`duration-${minutes}`}>{minutes} min</button>)}
                </div></FormControl>
                <FormMessage />
              </FormItem>} />}
              <FormField control={meetingForm.control} name="agenda" render={({ field }) => <FormItem>
                <FormLabel className="text-sm font-semibold">Agenda <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                <FormControl><textarea {...field} maxLength={1000} rows={3} placeholder="What will you discuss?" className="mt-1 w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-sm" data-testid="input-meeting-agenda" /></FormControl>
                <FormMessage />
              </FormItem>} />
              {meetingError && <p className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="status-meeting-error">{meetingError}</p>}
            </div>
            <DialogFooter className="shrink-0 gap-2 border-t border-border bg-background px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" onClick={() => setMeetingOpen(false)} className="min-h-11 rounded-full" data-testid="button-cancel-meeting">Cancel</Button>
              <Button type="submit" disabled={send.isPending || createMeet.isPending} className="min-h-11 rounded-full" data-testid="button-post-meeting">
                {meetingMode === 'create'
                  ? <><Video className="mr-2 h-4 w-4" />{createMeet.isPending ? 'Creating…' : send.isPending ? 'Posting…' : 'Create Meet & invite'}</>
                  : <><CalendarDays className="mr-2 h-4 w-4" />{send.isPending ? 'Posting…' : 'Share session'}</>}
              </Button>
            </DialogFooter>
          </form></Form>
        </DialogContent>
      </Dialog>}
      {isGuide && <Dialog open={questionOpen} onOpenChange={(open) => { setQuestionOpen(open); if (!open) setQuestionError(''); }}>
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-h-[calc(100dvh-3rem)]" data-testid="dialog-create-question">
          <DialogHeader className="shrink-0 border-b border-border bg-background px-4 py-4 pr-12 sm:px-6 sm:py-5">
            <DialogTitle className="flex items-center gap-2.5 font-display text-xl font-bold text-primary"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[hsl(var(--turmeric))] text-primary"><MessageCircleQuestion className="h-5 w-5" /></span>Ask a learning question</DialogTitle>
            <DialogDescription className="leading-relaxed">Invite the learner to explain, apply or reason through an idea.</DialogDescription>
          </DialogHeader>
          <Form {...questionForm}><form onSubmit={questionForm.handleSubmit(submitQuestion)} className="flex min-h-0 flex-1 flex-col" data-testid="form-create-question">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              <FormField control={questionForm.control} name="prompt" render={({ field }) => <FormItem>
                <FormLabel className="text-sm font-semibold">Question prompt</FormLabel>
                <FormControl><textarea {...field} maxLength={1200} rows={4} className="mt-1 min-h-28 w-full resize-y rounded-xl border border-input bg-card px-3 py-2.5 text-sm leading-relaxed" placeholder="How would you apply this idea to your project?" data-testid="input-question-prompt" /></FormControl>
                <FormDescription>Use a short prompt. Maximum 1,200 characters.</FormDescription>
                <FormMessage />
              </FormItem>} />
              <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr] sm:items-start">
                <FormField control={questionForm.control} name="type" render={({ field }) => <FormItem>
                  <FormLabel className="text-sm font-semibold">Response format</FormLabel>
                  <FormControl><select {...field} className="block h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" data-testid="select-question-type"><option value="open_response">Written response</option><option value="multiple_choice">Choose an option</option></select></FormControl>
                  <FormMessage />
                </FormItem>} />
                {questionForm.watch('type') === 'multiple_choice' && <FormField control={questionForm.control} name="optionsText" render={({ field }) => <FormItem>
                  <FormLabel className="text-sm font-semibold">Options <span className="font-normal text-muted-foreground">(2–6, one per line)</span></FormLabel>
                  <FormControl><textarea {...field} rows={4} className="block w-full resize-y rounded-xl border border-input bg-card px-3 py-2.5 text-sm" placeholder={'Explain the evidence\nTest a different approach'} data-testid="input-question-options" /></FormControl>
                  <FormDescription>Keep each choice within 200 characters. There is no correct answer or score.</FormDescription>
                  <FormMessage />
                </FormItem>} />}
              </div>
              {questionError && <p className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="status-question-error">{questionError}</p>}
            </div>
            <DialogFooter className="shrink-0 gap-2 border-t border-border bg-background px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" onClick={() => setQuestionOpen(false)} className="min-h-11 rounded-full" data-testid="button-cancel-question">Cancel</Button>
              <Button type="submit" disabled={send.isPending} className="min-h-11 rounded-full" data-testid="button-post-question">{send.isPending ? 'Posting…' : 'Post question'}</Button>
            </DialogFooter>
          </form></Form>
        </DialogContent>
      </Dialog>}
    </div>
    <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      {preview && <DialogContent className="max-w-5xl gap-3 rounded-2xl" aria-describedby={undefined} data-testid="dialog-image-preview"
        onCloseAutoFocus={(event) => { event.preventDefault(); previewTrigger.current?.focus(); }}>
        <DialogTitle className="truncate pr-10">{preview.name}</DialogTitle>
        <img src={preview.url} alt={preview.name} className="mx-auto max-h-[75dvh] max-w-full rounded-lg object-contain" />
        <Button asChild variant="outline" size="sm" className="justify-self-end"><a href={preview.url} download={preview.name}><Download className="mr-2 size-4" />Download image</a></Button>
      </DialogContent>}
    </Dialog>
  </main></SecureChatContext.Provider>;
}
