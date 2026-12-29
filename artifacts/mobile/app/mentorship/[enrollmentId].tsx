import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, ArrowLeft, Ban, Check, CheckCheck, CheckCircle2, ChevronDown, Clock3, LockKeyhole, MessageCircle, PanelRightOpen, Paperclip,
  MessageCircleQuestion, Search, Video, X,
} from 'lucide-react-native';
import {
  getListMentorshipMessagesQueryKey, getListMentorshipThreadsQueryKey, listMentorshipMessages, markMentorshipThreadRead, useDeleteMentorshipMessage,
  useEditMentorshipMessage, useListMentorshipMessages, useToggleMentorshipMessageReaction,
  type ChatReactionInputReaction, type MentorshipMessage, type MentorshipMessagesResponse, type MentorshipThread,
} from '@workspace/api-client-react';
import type { SecureAttachment } from '../../../adhyayaan/src/lib/chat-crypto';
import { chatMediaKind } from '../../../adhyayaan/src/lib/chat-media';
import { subscribeChatRealtime } from '../../../adhyayaan/src/lib/chat-realtime';
import {
  clock, dayHeading, describe, firstName, initials, meetingState, mergeNewestPage, prependEarlierPage, present, responsesByQuestion, upsertMentorshipMessage, when,
  type MeetingState, type Opened,
} from '../../../adhyayaan/src/lib/mentorship-format';
import { useSecureThread, type SecureThread } from '../../../adhyayaan/src/lib/secure-chat';
import { AttachmentRow, AudioNote, InlineImage, LinkText, MeetingDetails, QuestionCard, SecureNotice } from '../../src/components/mentorship/Bits';
import { MentorshipComposer } from '../../src/components/mentorship/Composer';
import { SecureChat } from '../../src/components/mentorship/context';
import { MessageActions, ReactionPills } from '../../src/components/support/Bits';
import { useAuth } from '../../src/lib/auth';
import { errMsg } from '../../src/shared';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { BackLink, ErrorPanel, Skeleton } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';

// Port of MentorshipConversation (pages/mentorship.tsx). Messages are decrypted on the phone with the same
// secure-chat code as the web. Long-press a message to react, reply, edit or delete.
// shortcut: read receipts mark the newest readable incoming message while the list is at the bottom and the app is open,
// not each message as it scrolls into view (the web's IntersectionObserver); measure rows if guides ask for exact receipts.

const EMPTY_OPENED = new Map<string, Opened>();

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

function MessageRow({ message, own, first, replyPreview, editing, busy, highlighted, meetingTitle, now, viewerId, onAction, onJump, onReact, onSaveEdit, onCancelEdit }: {
  message: MentorshipMessage; own: boolean; first: boolean; replyPreview?: MentorshipMessage; editing: boolean; busy: boolean; highlighted: boolean;
  meetingTitle: string; now: number; viewerId: string;
  onAction: () => void; onJump: (id: string) => void; onReact: (r: ChatReactionInputReaction) => void; onSaveEdit: (body: string) => Promise<void>; onCancelEdit: () => void;
}) {
  const [draft, setDraft] = useState(message.body);
  useEffect(() => { if (editing) setDraft(message.body); }, [editing, message.body]);
  const meeting = message.kind === 'meeting' && !message.deletedAt && !!message.meetingUrl;
  const files = !message.deletedAt && !editing ? message.attachments : [];
  return (
    <View style={[s.msgRow, own ? s.right : s.left, first && { marginTop: 10 }]}>
      {!own ? (first ? <View style={s.avatar}><T style={s.avatarText}>{initials(message.senderName)}</T></View> : <View style={{ width: 28 }} />) : null}
      <View style={[s.column, own ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' }]}>
        {first && !own ? <T style={s.sender}>{message.senderName}</T> : null}
        <Pressable onLongPress={() => !message.deletedAt && !editing && onAction()} delayLongPress={300}
          accessibilityLabel={`${own ? 'You' : message.senderName}, ${when(message.createdAt)}`} accessibilityHint={message.deletedAt ? undefined : 'Long press for reactions, reply and more'}
          style={[meeting ? s.meetCard : [s.bubble, { backgroundColor: own ? colors.ledgerSoft : colors.card }, first && (own ? { borderTopRightRadius: 4 } : { borderTopLeftRadius: 4 })], highlighted && s.highlight]}>
          {message.replyToMessageId ? (
            <Pressable onPress={() => onJump(message.replyToMessageId!)} accessibilityRole="button" accessibilityLabel="Show the message this replies to" style={s.quote}>
              <T style={s.quoteName}>{replyPreview?.senderName ?? 'Earlier message'}</T>
              <T numberOfLines={2} style={s.tiny}>{replyPreview ? describe(replyPreview) : 'Message'}</T>
            </Pressable>
          ) : null}
          {message.deletedAt ? (
            <View style={s.row}><Ban size={14} color={colors.mutedForeground} /><T style={s.deleted}>This message was deleted.</T></View>
          ) : editing ? (
            <View style={{ gap: space.sm, width: 260, maxWidth: '100%' }}>
              <TextInput value={draft} onChangeText={setDraft} maxLength={5000} multiline autoFocus accessibilityLabel="Edit message" style={s.editInput} />
              <View style={[s.row, { justifyContent: 'flex-end' }]}>
                <Button variant="ghost" size="sm" onPress={onCancelEdit} disabled={busy}>Cancel</Button>
                <Button size="sm" onPress={() => { const clean = draft.trim(); if (!clean || clean === message.body) onCancelEdit(); else void onSaveEdit(clean); }} disabled={busy || !draft.trim()}>{busy ? 'Saving…' : 'Save'}</Button>
              </View>
            </View>
          ) : meeting ? <MeetingDetails message={message} title={meetingTitle} now={now} viewerId={own ? message.senderId : ''} />
            : message.body ? <LinkText body={message.body} /> : null}
          {files.length ? (
            <View style={{ gap: 6, marginTop: message.body ? 4 : 0 }}>
              {files.map((a) => a.contentType.startsWith('audio/') ? <AudioNote key={a.id} attachment={a} />
                : chatMediaKind(a.contentType) === 'image' ? <InlineImage key={a.id} attachment={a} /> : <AttachmentRow key={a.id} attachment={a} />)}
            </View>
          ) : null}
          <View style={s.meta}>
            {message.editedAt && !message.deletedAt ? <T style={s.metaText}>edited</T> : null}
            <T style={s.metaText}>{clock(message.createdAt)}</T>
            {own && !message.deletedAt ? (message.readByCount > 0
              ? <View accessible accessibilityLabel="Seen"><CheckCheck size={14} color={colors.ledger} /></View>
              : <View accessible accessibilityLabel="Sent"><Check size={14} color={colors.mutedForeground} /></View>) : null}
          </View>
        </Pressable>
        {!message.deletedAt ? <ReactionPills values={message.reactions} onToggle={onReact} disabled={busy} /> : null}
      </View>
    </View>
  );
}

function Details({ open, onClose, thread, isGuide, viewerId, messages, responses, onJump, now, meetingTitle }: {
  open: boolean; onClose: () => void; thread: MentorshipThread; isGuide: boolean; viewerId: string; messages: MentorshipMessage[];
  responses: Map<string, MentorshipMessage[]>; onJump: (id: string) => void; now: number; meetingTitle: string;
}) {
  const name = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const live = messages.filter((m) => !m.deletedAt);
  const rank = (st: MeetingState) => (st === 'live' ? 0 : st === 'soon' ? 1 : st === 'upcoming' ? 2 : st === 'unscheduled' ? 3 : 4);
  const meetings = live.filter((m) => m.kind === 'meeting').map((m) => ({ m, st: meetingState(m.meetingStartsAt, now) }))
    .sort((a, b) => rank(a.st) - rank(b.st) || (a.m.meetingStartsAt ?? '').localeCompare(b.m.meetingStartsAt ?? ''));
  const questions = live.filter((m) => m.kind === 'question');
  const waiting = questions.filter((q) => !responses.get(q.id)?.length).length;
  const files = live.flatMap((m) => m.attachments.filter((a) => !a.contentType.startsWith('audio/'))).reverse();
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.sheet} edges={['top', 'bottom']}>
        <View style={s.sheetBar}>
          <T style={s.sheetKicker}>YOUR GUIDE & RESOURCES</T>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close details" style={s.iconBtn}><X size={20} color={colors.mutedForeground} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <View style={s.identity}>
            <View style={s.row}>
              <View style={s.bigAvatar}><T style={s.bigAvatarText}>{initials(name)}</T></View>
              <View style={s.flex}><T style={s.identityName}>{name}</T><T style={s.identityRole}>{isGuide ? 'Learner' : 'Your Internship Guide'}</T></View>
            </View>
            <View style={s.identityRule}>
              <T style={s.identityKicker}>YOUR PATHWAY</T>
              <T style={s.identityPath}>{thread.courseTitle}</T>
              <View style={s.row}><Clock3 size={13} color={colors.turmeric} /><T style={s.identityHours}>{thread.hours}-hour pathway</T></View>
            </View>
          </View>
          <View style={s.card}>
            <View style={s.row}><View style={[s.cardIcon, { backgroundColor: '#f7e4d8' }]}><Video size={18} color="#b75937" /></View><T style={[s.cardTitle, s.flex]}>Sessions</T><T style={s.cardCount}>{meetings.length}</T></View>
            {meetings.length ? meetings.slice(0, 4).map(({ m }) => <View key={m.id} style={s.item}><MeetingDetails message={m} title={meetingTitle} now={now} viewerId={viewerId} compact /></View>)
              : <T variant="small" style={{ textAlign: 'center' }}>No sessions scheduled yet.</T>}
          </View>
          <View style={s.card}>
            <View style={s.row}>
              <View style={[s.cardIcon, { backgroundColor: '#e5eee8' }]}><MessageCircleQuestion size={18} color="#34796a" /></View>
              <View style={s.flex}><T style={s.cardTitle}>Learning questions</T><T style={[s.tiny, waiting ? { color: '#b75937', fontFamily: fonts.bold } : null]}>{!questions.length ? 'No questions yet.' : waiting ? `${waiting} waiting for ${isGuide ? 'the learner' : 'your response'}` : 'All answered'}</T></View>
              <T style={s.cardCount}>{questions.length}</T>
            </View>
            {questions.slice(-4).reverse().map((q) => (
              <Pressable key={q.id} onPress={() => { onClose(); onJump(q.id); }} accessibilityRole="button" style={[s.row, s.qRow]}>
                {responses.get(q.id)?.length ? <CheckCircle2 size={16} color="#34796a" accessibilityLabel="Answered" /> : <Clock3 size={16} color="#b75937" accessibilityLabel="Waiting" />}
                <T numberOfLines={2} variant="small" style={[s.flex, { color: colors.primary }]}>{q.body}</T>
              </Pressable>
            ))}
          </View>
          <View style={s.card}>
            <View style={s.row}>
              <View style={[s.cardIcon, { backgroundColor: '#e1e5f6' }]}><Paperclip size={18} color="#505d9d" /></View>
              <View style={s.flex}><T style={s.cardTitle}>Shared files</T><T style={s.tiny}>{!files.length ? 'No files shared yet.' : files.length > 5 ? 'Latest 5 shown' : 'Newest first'}</T></View>
              <T style={s.cardCount}>{files.length}</T>
            </View>
            {files.slice(0, 5).map((a) => <AttachmentRow key={a.id} attachment={a} />)}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Gate({ secure, contactName, courseTitle }: { secure: SecureThread; contactName: string; courseTitle: string }) {
  const failed = secure.status === 'error';
  return (
    <View style={s.gate}>
      <View style={s.gateIcon}>{failed ? <AlertTriangle size={24} color={colors.white} /> : <ActivityIndicator color={colors.white} />}</View>
      <T variant="small">{courseTitle} · {contactName}</T>
      <T variant="h2">{failed ? 'Chat could not open' : 'Opening chat…'}</T>
      {failed ? <>
        <T variant="small" style={{ color: colors.destructive }} accessibilityLiveRegion="polite">{secure.error}</T>
        <Button variant="outline" onPress={secure.refresh} style={{ alignSelf: 'flex-start' }}>Try again</Button>
      </> : null}
    </View>
  );
}

export default function MentorshipThreadScreen() {
  const { enrollmentId: raw } = useLocalSearchParams<{ enrollmentId: string }>();
  const enrollmentId = String(raw ?? '');
  return <Conversation key={enrollmentId} enrollmentId={enrollmentId} />;
}

function Conversation({ enrollmentId }: { enrollmentId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = useMemo(() => getListMentorshipMessagesQueryKey(enrollmentId), [enrollmentId]);
  const threadKey = useMemo(() => getListMentorshipThreadsQueryKey(), []);
  // Each refresh fetches the newest page and keeps the earlier pages already loaded above it.
  const q = useListMentorshipMessages(enrollmentId, undefined, { query: { queryKey: key, enabled: !!user && !!enrollmentId,
    queryFn: ({ signal }) => listMentorshipMessages(enrollmentId, undefined, { signal })
      .then((page) => mergeNewestPage(qc.getQueryData<MentorshipMessagesResponse>(key), page)) } });
  const editMessage = useEditMentorshipMessage();
  const deleteMessage = useDeleteMentorshipMessage();
  const toggleReaction = useToggleMentorshipMessageReaction();
  const secure = useSecureThread(enrollmentId, user?.id);
  const [decrypted, setDecrypted] = useState<{ decrypt: SecureThread['decrypt']; entries: Map<string, Opened> } | null>(null);
  const opened = decrypted?.decrypt === secure.decrypt ? decrypted.entries : EMPTY_OPENED;
  const now = useNow();
  const data = q.data;
  const thread = data?.thread;

  const [replyingTo, setReplyingTo] = useState<MentorshipMessage | null>(null);
  const [acting, setActing] = useState<MentorshipMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [typingPeer, setTypingPeer] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [atBottomState, setAtBottomState] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const peerTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const atBottom = useRef(true);
  const newestSeen = useRef<string | undefined>(undefined);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const keepScroll = useRef<number | null>(null);
  const [earlier, setEarlier] = useState<{ loading: boolean; error: string }>({ loading: false, error: '' });
  async function loadEarlier() {
    const oldest = data?.messages[0];
    if (!oldest || earlier.loading) return;
    setEarlier({ loading: true, error: '' });
    try {
      const page = await listMentorshipMessages(enrollmentId, { before: oldest.id });
      keepScroll.current = contentHeight.current;
      qc.setQueryData<MentorshipMessagesResponse>(key, (c) => c ? prependEarlierPage(c, page) : c);
      setEarlier({ loading: false, error: '' });
    } catch (e) {
      setEarlier({ loading: false, error: e instanceof Error ? e.message : 'Could not load earlier messages.' });
    }
  }
  const offsets = useRef(new Map<string, number>());
  const lastReceipt = useRef<{ createdAt: string; id: string } | null>(null);

  const cacheIncoming = useCallback((message: MentorshipMessage, refreshList = false) => {
    qc.setQueryData<MentorshipMessagesResponse>(key, (c) => c ? { ...c, messages: upsertMentorshipMessage(c.messages, message) } : c);
    if (refreshList) void qc.invalidateQueries({ queryKey: threadKey });
  }, [key, qc, threadKey]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub.remove();
  }, []);

  // Decrypt every message this phone has not opened yet (same rules as the web page).
  useEffect(() => {
    if (!secure.unlocked || !data) return;
    const decrypt = secure.decrypt;
    const pending = data.messages.filter((m) => m.ciphertext && !m.deletedAt && opened.get(m.id)?.ciphertext !== m.ciphertext);
    if (!pending.length) return;
    let cancelled = false;
    void Promise.all(pending.map(async (m) => {
      const ciphertext = m.ciphertext!;
      try { return [m.id, { ciphertext, payload: await decrypt({ messageId: m.id, senderId: m.senderId, kind: m.kind }, ciphertext) }] as const; }
      catch { return [m.id, { ciphertext, payload: null }] as const; }
    })).then((entries) => {
      if (cancelled) return;
      const next = new Map(opened);
      for (const [id, value] of entries) next.set(id, value);
      setDecrypted({ decrypt, entries: next });
    });
    return () => { cancelled = true; };
  }, [data, opened, secure.decrypt, secure.unlocked]);

  const canSend = secure.status === 'ready' && !!thread?.canSend && !!thread.guideId && !!user;

  // Own messages that only an earlier key opens move to the account key, once per visit (as on the web).
  const moving = useRef(new Set<string>());
  const { isEarlier, moveToAccountKey } = secure;
  useEffect(() => {
    if (!data || !user || !canSend) return;
    for (const m of data.messages) {
      const entry = opened.get(m.id);
      if (m.senderId !== user.id || m.deletedAt || !m.ciphertext || moving.current.has(m.id)
        || entry?.ciphertext !== m.ciphertext || !entry.payload || !isEarlier(m.ciphertext)) continue;
      moving.current.add(m.id);
      void moveToAccountKey({ messageId: m.id, senderId: user.id, kind: m.kind }, entry.payload)
        .then(() => qc.invalidateQueries({ queryKey: key }))
        .catch(() => { /* It stays readable here and is tried again on the next visit. */ });
    }
  }, [canSend, data, isEarlier, key, moveToAccountKey, opened, qc, user]);

  useEffect(() => {
    if (!enrollmentId || !user) return;
    const room = { kind: 'mentorship' as const, id: enrollmentId };
    const unsubscribe = subscribeChatRealtime(user.id, (event) => {
      if (event.type === 'resync' || (event.type === 'connection' && event.reconnected)) {
        void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: threadKey }); return;
      }
      if (event.enrollmentId !== enrollmentId) return;
      if (event.type === 'mentorship.message' && event.message) cacheIncoming(event.message as MentorshipMessage);
      else if (event.type === 'mentorship.keys') { secure.refresh(); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: threadKey }); }
      else if (event.type === 'mentorship.read') void qc.invalidateQueries({ queryKey: key });
      else if (event.type === 'mentorship.typing' && typeof event.name === 'string') {
        if (peerTimeout.current) clearTimeout(peerTimeout.current);
        peerTimeout.current = null;
        if (event.typing) { setTypingPeer(event.name); peerTimeout.current = setTimeout(() => setTypingPeer(''), 4500); }
        else setTypingPeer('');
      }
    }, room);
    return () => { unsubscribe(); if (peerTimeout.current) clearTimeout(peerTimeout.current); };
  }, [cacheIncoming, enrollmentId, key, qc, secure.refresh, threadKey, user]);

  // Read receipt: the newest incoming message that opened here, once the person is looking at the latest messages.
  useEffect(() => {
    if (!secure.unlocked || !data || !user || !active || !atBottomState || search.trim()) return;
    const latest = [...data.messages].reverse().find((m) => m.senderId !== user.id && !m.deletedAt
      && (!m.ciphertext || (opened.get(m.id)?.ciphertext === m.ciphertext && opened.get(m.id)?.payload)));
    const last = lastReceipt.current;
    if (!latest || (last && (latest.createdAt < last.createdAt || (latest.createdAt === last.createdAt && latest.id <= last.id)))) return;
    const receipt = { createdAt: latest.createdAt, id: latest.id };
    lastReceipt.current = receipt;
    void markMentorshipThreadRead(enrollmentId, { messageId: receipt.id })
      .then(() => qc.invalidateQueries({ queryKey: threadKey }))
      .catch(() => { if (lastReceipt.current === receipt) lastReceipt.current = null; });
  }, [active, atBottomState, data, enrollmentId, opened, qc, search, secure.unlocked, threadKey, user]);

  useEffect(() => {
    // A new newest message, not a longer list: loading earlier messages adds above and must not count as new.
    const messages = data?.messages ?? [];
    const newest = messages.at(-1)?.id;
    const first = newestSeen.current === undefined;
    const grew = !!newest && newest !== newestSeen.current;
    newestSeen.current = newest;
    if (!grew) return;
    if (first || atBottom.current || messages.at(-1)?.senderId === user?.id) {
      requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: !first }));
      setUnseen(0);
    } else setUnseen((n) => n + 1);
  }, [data?.messages, user?.id]);
  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => setHighlightId(null), 2200);
    return () => clearTimeout(t);
  }, [highlightId]);

  const shown = useMemo(() => (data?.messages ?? []).map((m) => present(m, opened.get(m.id))), [data, opened]);
  const secureFiles = useMemo(() => {
    const files = new Map<string, SecureAttachment>();
    for (const value of opened.values()) for (const file of value.payload?.attachments ?? []) files.set(file.id, file);
    return files;
  }, [opened]);
  const secureContext = useMemo(() => user ? { encrypt: secure.encrypt, files: secureFiles, viewerId: user.id } : null, [secure.encrypt, secureFiles, user]);

  const run = async <R,>(fn: () => Promise<R>) => { setActionError(''); try { return await fn(); } catch (e) { setActionError(errMsg(e)); return undefined; } };
  const saveEdit = async (messageId: string, body: string) => {
    const saved = await run(async () => {
      const original = opened.get(messageId)?.payload;
      if (!original || !user) throw new Error('This message cannot be edited on this device.');
      const ciphertext = await secure.encrypt({ messageId, senderId: user.id, kind: 'text' }, { ...original, body });
      return editMessage.mutateAsync({ enrollmentId, messageId, data: { ciphertext } });
    });
    if (saved) { cacheIncoming(saved, true); setEditingId(null); }
  };
  const remove = async (messageId: string) => { const saved = await run(() => deleteMessage.mutateAsync({ enrollmentId, messageId })); if (saved) cacheIncoming(saved, true); };
  const react = async (messageId: string, reaction: ChatReactionInputReaction) => {
    const result = await run(() => toggleReaction.mutateAsync({ enrollmentId, messageId, data: { reaction } }));
    if (result) qc.setQueryData<MentorshipMessagesResponse>(key, (c) => c ? { ...c, messages: c.messages.map((m) => m.id === messageId ? { ...m, reactions: result.reactions } : m) } : c);
  };
  const jumpTo = (id: string) => {
    setSearch('');
    requestAnimationFrame(() => {
      const y = offsets.current.get(id);
      if (y !== undefined) scroller.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
      setHighlightId(id);
    });
  };
  const back = () => router.canGoBack() ? router.back() : router.replace('/(tabs)/mentorship' as Href);

  if (q.isLoading) return <SafeAreaView style={s.safe} edges={['top']}><View style={{ padding: space.lg, gap: space.md }}><Skeleton height={56} /><Skeleton height={300} /></View></SafeAreaView>;
  if (q.error || !data || !thread || !user) return <SafeAreaView style={s.safe} edges={['top']}><View style={{ padding: space.lg, gap: space.lg }}><BackLink label="All conversations" fallback={'/(tabs)/mentorship' as Href} /><ErrorPanel error={q.error ?? new Error('We could not open this conversation.')} onRetry={() => q.refetch()} /></View></SafeAreaView>;

  const isGuide = !!user.isGuide;
  const contactName = isGuide ? thread.studentName : thread.guideName || 'Guide assignment pending';
  const meetingTitle = `Mentorship session · ${thread.courseTitle}`;
  if (!secure.unlocked || !secureContext) return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={{ padding: space.lg, gap: space.lg }}>
        <BackLink label="All conversations" fallback={'/(tabs)/mentorship' as Href} />
        <Gate secure={secure} contactName={contactName} courseTitle={thread.courseTitle} />
      </View>
    </SafeAreaView>
  );

  const responses = responsesByQuestion(shown);
  const term = search.trim().toLocaleLowerCase();
  const visible = shown.filter((m) => m.kind !== 'question_response').filter((m) => !term
    || [m.body, m.senderName, ...m.attachments.map((a) => a.fileName), ...(responses.get(m.id) ?? []).map((r) => r.body)].join(' ').toLocaleLowerCase().includes(term));
  const byDay = new Map<string, MentorshipMessage[]>();
  for (const m of visible) { const day = dayHeading(m.createdAt); byDay.set(day, [...(byDay.get(day) ?? []), m]); }
  const byId = new Map(shown.map((m) => [m.id, m]));
  const nextMeeting = shown.filter((m) => m.kind === 'meeting' && !m.deletedAt)
    .map((m) => ({ m, st: meetingState(m.meetingStartsAt, now) })).filter(({ st }) => st === 'upcoming' || st === 'soon' || st === 'live')
    .sort((a, b) => (a.m.meetingStartsAt ?? '').localeCompare(b.m.meetingStartsAt ?? ''))[0]?.m;
  const hasUnreadable = shown.some((m) => !!m.ciphertext && !m.deletedAt && opened.get(m.id)?.ciphertext === m.ciphertext && !opened.get(m.id)?.payload);
  const busy = editMessage.isPending || deleteMessage.isPending || toggleReaction.isPending;
  const canReplyTo = (m: MentorshipMessage) => canSend && (!thread.guideAssignedAt || m.createdAt >= thread.guideAssignedAt);
  const joins = (a: MentorshipMessage, b: MentorshipMessage) => a.senderId === b.senderId && a.kind === 'text' && b.kind === 'text'
    && Date.parse(b.createdAt) - Date.parse(a.createdAt) <= 5 * 60_000;
  const actingOwnText = !!acting && acting.senderId === user.id && acting.kind === 'text';
  const actingEditable = actingOwnText && canReplyTo(acting!) && !!acting!.ciphertext && secure.isCurrent(acting!.ciphertext) && !!opened.get(acting!.id)?.payload;

  return (
    <SecureChat.Provider value={secureContext}>
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={s.flex} behavior="padding">
          <View style={s.header}>
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="All conversations" style={s.iconBtn}><ArrowLeft size={22} color={colors.mutedForeground} /></Pressable>
            <Pressable onPress={() => setDetailsOpen(true)} accessibilityRole="button" accessibilityLabel={`Conversation details for ${contactName}`} style={[s.row, s.flex]}>
              <View>
                <View style={s.headAvatar}><T style={s.avatarText}>{initials(contactName)}</T></View>
                {thread.canSend ? <View style={s.onlineDot} /> : null}
              </View>
              <View style={s.flex}>
                <T numberOfLines={1} style={s.title}>{contactName}</T>
                {typingPeer ? <T style={[s.tiny, { color: colors.ledger, fontFamily: fonts.bold }]}>typing…</T>
                  : <T numberOfLines={1} style={s.tiny}>{thread.courseTitle} · {thread.hours}-hour pathway</T>}
              </View>
            </Pressable>
            <Pressable onPress={() => { setSearchOpen((o) => !o); setSearch(''); }} accessibilityRole="button" accessibilityLabel={searchOpen ? 'Close message search' : 'Search this conversation'} style={s.iconBtn}><Search size={20} color={colors.mutedForeground} /></Pressable>
            <Pressable onPress={() => setDetailsOpen(true)} accessibilityRole="button" accessibilityLabel="Sessions, questions and files" style={s.iconBtn}><PanelRightOpen size={20} color={colors.mutedForeground} /></Pressable>
          </View>
          <SecureNotice secure={secure} hasUnreadable={hasUnreadable} />
          {!thread.guideId ? (
            <View style={s.pending} accessibilityLiveRegion="polite">
              <LockKeyhole size={16} color={colors.accent} />
              <T variant="small" style={[s.flex, { color: colors.foreground }]}><T variant="small" style={{ fontFamily: fonts.bold, color: colors.foreground }}>Guide assignment pending. </T>The programme team will match a guide. You can read this space, but cannot send messages yet.</T>
            </View>
          ) : null}
          {nextMeeting ? <View style={s.nextMeeting}><MeetingDetails message={nextMeeting} title={meetingTitle} now={now} viewerId={user.id} compact /></View> : null}
          {searchOpen ? (
            <View style={s.searchBar}>
              <Search size={16} color={colors.mutedForeground} />
              <TextInput autoFocus value={search} onChangeText={setSearch} placeholder="Search messages, people or files" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Search messages in this conversation" style={s.searchInput} />
              {search ? <T style={s.tiny}>{visible.length} found</T> : null}
              {search ? <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear message search" style={s.smallBtn}><X size={14} color={colors.mutedForeground} /></Pressable> : null}
            </View>
          ) : null}
          {actionError ? <T style={s.actionError} accessibilityLiveRegion="polite">{actionError}</T> : null}
          <View style={s.flex}>
            {/* When the keyboard opens the list gets shorter: keep the message being edited, or the newest one, in view. */}
            <ScrollView ref={scroller} onLayout={() => { const y = editingId ? offsets.current.get(editingId) : undefined; if (y !== undefined) scroller.current?.scrollTo({ y: Math.max(0, y - space.md), animated: false }); else if (atBottom.current) scroller.current?.scrollToEnd({ animated: false }); }} style={s.wall} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" scrollEventThrottle={64}
              onScroll={(e) => {
                const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent;
                scrollY.current = o.y;
                atBottom.current = c.height - o.y - l.height < 96;
                setShowJump(!atBottom.current);
                setAtBottomState(atBottom.current);
                if (atBottom.current) setUnseen(0);
              }}
              onContentSizeChange={(_w, h) => {
                // Earlier messages were added above: move down by their height so the reader stays where they were.
                if (keepScroll.current !== null) { scroller.current?.scrollTo({ y: scrollY.current + h - keepScroll.current, animated: false }); keepScroll.current = null; }
                else if (atBottom.current) requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: false }));
                contentHeight.current = h;
              }}>
              {data?.hasEarlier && shown.length ? (
                <View style={s.earlier}>
                  <Button variant="outline" size="sm" onPress={() => void loadEarlier()} disabled={earlier.loading} loading={earlier.loading}>Load earlier messages</Button>
                  {search.trim() ? <T style={s.tiny}>Search covers the messages loaded so far.</T> : null}
                  {earlier.error ? <T style={s.actionError} accessibilityLiveRegion="polite">{earlier.error}</T> : null}
                </View>
              ) : null}
              {!shown.length ? (
                <View style={s.quiet}>
                  <View style={s.quietIcon}><MessageCircle size={24} color={colors.white} /></View>
                  <T variant="h3">Start the conversation</T>
                  <T variant="small" style={{ textAlign: 'center' }}>{isGuide ? `Say hello to ${firstName(contactName)}, ask how the project is going, or schedule a first Google Meet session.` : 'Ask about your project, share an update, or attach a file that will help your guide.'}</T>
                </View>
              ) : !visible.length && !data?.hasEarlier ? (
                <View style={s.quiet}><Search size={24} color={colors.mutedForeground} /><T variant="label">No messages found</T><T variant="small">Try another word or file name.</T></View>
              ) : [...byDay.entries()].map(([day, list]) => (
                <View key={day} style={{ gap: 4 }}>
                  <View style={s.day}><T style={s.dayText}>{day}</T></View>
                  {list.map((m, i) => (
                    <View key={m.id} onLayout={(e) => offsets.current.set(m.id, e.nativeEvent.layout.y)}>
                      {m.kind === 'question' && m.question ? (
                        <Pressable onLongPress={() => !m.deletedAt && setActing(m)} delayLongPress={300} style={[{ marginTop: 10 }, highlightId === m.id && s.highlight]}>
                          <QuestionCard message={m} responses={responses.get(m.id) ?? []} isGuide={isGuide} canAnswer={user.id === thread.studentId && canReplyTo(m)} enrollmentId={enrollmentId} />
                          {!m.deletedAt ? <ReactionPills values={m.reactions} onToggle={(r) => void react(m.id, r)} disabled={busy} /> : null}
                        </Pressable>
                      ) : (
                        <MessageRow message={m} own={m.senderId === user.id} first={!list[i - 1] || !joins(list[i - 1]!, m)} viewerId={user.id}
                          replyPreview={m.replyToMessageId ? byId.get(m.replyToMessageId) : undefined} editing={editingId === m.id} busy={busy}
                          highlighted={highlightId === m.id} meetingTitle={meetingTitle} now={now}
                          onAction={() => setActing(m)} onJump={jumpTo} onReact={(r) => void react(m.id, r)}
                          onSaveEdit={(body) => saveEdit(m.id, body)} onCancelEdit={() => setEditingId(null)} />
                      )}
                    </View>
                  ))}
                </View>
              ))}
              {typingPeer ? (
                <View style={[s.msgRow, s.left, { marginTop: 10 }]} accessibilityLabel={`${typingPeer} is typing`}>
                  <View style={s.avatar}><T style={s.avatarText}>{initials(typingPeer)}</T></View>
                  <View style={[s.bubble, { backgroundColor: colors.card }]}><T style={s.tiny}>typing…</T></View>
                </View>
              ) : null}
            </ScrollView>
            {showJump ? (
              <Pressable onPress={() => { scroller.current?.scrollToEnd({ animated: true }); setUnseen(0); }} accessibilityRole="button"
                accessibilityLabel={unseen ? `Latest messages, ${unseen} new` : 'Latest messages'} style={s.jump}>
                <ChevronDown size={20} color={colors.mutedForeground} />
                {unseen ? <View style={s.jumpBadge}><T style={s.jumpBadgeText}>{unseen}</T></View> : null}
              </Pressable>
            ) : null}
          </View>
          {canSend ? <MentorshipComposer enrollmentId={enrollmentId} viewerId={user.id} isGuide={!!user.isGuide} secure={secure} afterSend={(m) => cacheIncoming(m, true)}
            replyingTo={replyingTo} onClearReply={() => setReplyingTo(null)} /> : null}
        </KeyboardAvoidingView>
        <MessageActions open={!!acting} onClose={() => setActing(null)} canEdit={actingEditable}
          onReply={() => acting && canReplyTo(acting) && acting.kind !== 'question_response' && setReplyingTo(acting)}
          onEdit={() => acting && setEditingId(acting.id)}
          onDelete={() => acting && actingOwnText && void remove(acting.id)} onReact={(r) => acting && void react(acting.id, r)} />
        <Details open={detailsOpen} onClose={() => setDetailsOpen(false)} thread={thread} isGuide={isGuide} viewerId={user.id} messages={shown}
          responses={responses} onJump={jumpTo} now={now} meetingTitle={meetingTitle} />
      </SafeAreaView>
    </SecureChat.Provider>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.card },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  header: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 60, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.card },
  title: { fontSize: 16, fontFamily: fonts.bold, color: colors.primary },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  smallBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.turmeric, alignItems: 'center', justifyContent: 'center' },
  onlineDot: { position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.ledger },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.turmeric, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 11, fontFamily: fonts.bold, color: colors.primary },
  pending: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: '#e9604a0d', borderBottomWidth: 1, borderBottomColor: '#e9604a33' },
  nextMeeting: { paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: '#e3efed99', borderBottomWidth: 1, borderBottomColor: colors.border },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.card },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground },
  actionError: { fontSize: 12, color: colors.destructive, backgroundColor: '#d03b3b0d', paddingHorizontal: space.lg, paddingVertical: 6 },
  wall: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: 10, paddingBottom: space.md, paddingTop: 4, gap: 4, flexGrow: 1 },
  earlier: { alignItems: 'center', gap: 6, paddingVertical: space.md },
  quiet: { margin: space.lg, marginTop: space.xxl, alignItems: 'center', gap: 6, padding: space.xl },
  quietIcon: { width: 56, height: 56, borderRadius: radius.card, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  day: { alignSelf: 'center', marginVertical: 6, borderRadius: radius.sm, backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: 3, elevation: 1 },
  dayText: { fontSize: 11, fontFamily: fonts.bold, color: colors.mutedForeground },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  column: { maxWidth: '86%', minWidth: 0 },
  sender: { fontSize: 12, fontFamily: fonts.bold, color: colors.ledger, marginBottom: 2, paddingHorizontal: 2 },
  bubble: { minWidth: 80, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, gap: 4, elevation: 1, shadowColor: '#1b2040', shadowOpacity: 0.12, shadowRadius: 1.5, shadowOffset: { width: 0, height: 1 } },
  meetCard: { width: 300, maxWidth: '100%', borderRadius: radius.card, borderWidth: 1, borderColor: '#2c6d6a40', backgroundColor: colors.card, padding: space.md, gap: 6 },
  highlight: { borderWidth: 3, borderColor: colors.turmeric },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.ledger, backgroundColor: '#1b20400d', borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  quoteName: { fontSize: 12, fontFamily: fonts.bold, color: colors.ledger },
  deleted: { fontSize: 14, fontStyle: 'italic', color: colors.mutedForeground },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  metaText: { fontSize: 10, color: colors.mutedForeground },
  editInput: { minHeight: 80, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, paddingHorizontal: space.md, paddingTop: space.sm, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background, textAlignVertical: 'top' },
  jump: { position: 'absolute', right: 12, bottom: 12, width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  jumpBadge: { position: 'absolute', top: -6, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  jumpBadgeText: { fontSize: 10, fontFamily: fonts.bold, color: colors.accentForeground },
  gate: { gap: space.sm, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: space.xl },
  gateIcon: { width: 56, height: 56, borderRadius: radius.card, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  sheet: { flex: 1, backgroundColor: '#f5f1e8' },
  sheetBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.lg, paddingRight: 4, minHeight: 52 },
  sheetKicker: { fontSize: 11, fontFamily: fonts.bold, letterSpacing: 1.5, color: '#8d7957' },
  identity: { borderRadius: radius.card, backgroundColor: colors.primary, padding: space.lg, gap: space.md },
  bigAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#ffce70', alignItems: 'center', justifyContent: 'center' },
  bigAvatarText: { fontSize: 22, fontFamily: fonts.bold, color: '#20245e' },
  identityName: { fontSize: 21, lineHeight: 26, fontFamily: fonts.bold, color: colors.white },
  identityRole: { fontSize: 12, color: '#cbd0e6' },
  identityRule: { borderTopWidth: 1, borderTopColor: '#ffffff26', paddingTop: space.md, gap: 4 },
  identityKicker: { fontSize: 10, fontFamily: fonts.bold, letterSpacing: 1.5, color: '#ffce70' },
  identityPath: { fontSize: 14, lineHeight: 21, color: colors.white },
  identityHours: { fontSize: 12, color: '#ffce70' },
  card: { borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: space.md },
  cardIcon: { width: 36, height: 36, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontFamily: fonts.bold, color: '#20245e' },
  cardCount: { fontSize: 22, fontFamily: fonts.black, color: '#20245e' },
  item: { borderRadius: radius.lg, backgroundColor: colors.background, padding: space.md },
  qRow: { alignItems: 'flex-start', minHeight: 40, paddingVertical: 6 },
});
