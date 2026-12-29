import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Ban, CalendarDays, Check, CheckCheck, ChevronDown, Info, MessageCircle, Search, Sparkles, Video, X } from 'lucide-react-native';
import {
  getListSupportGroupMessagesQueryKey, getListSupportGroupsQueryKey, useDeleteSupportGroupMessage, useEditSupportGroupMessage,
  useListSupportGroupMessages, useToggleSupportGroupMessageReaction,
  type ChatReactionInputReaction, type SupportGroup, type SupportGroupMessage, type SupportGroupMessagesResponse,
} from '@workspace/api-client-react';
import {
  clock, firstInRun, messagePreview, messagesByDay, shelves, stamp, toneIndex, upsertMessage,
} from '../../../../adhyayaan/src/components/support/format';
import { markChatRead, subscribeChatRealtime } from '../../../../adhyayaan/src/lib/chat-realtime';
import { AttachmentView, AudioNote, GroupAvatar, MessageActions, QuestionCard, ReactionPills } from '../../../src/components/support/Bits';
import { GroupComposer } from '../../../src/components/support/Composer';
import { useAuth } from '../../../src/lib/auth';
import { errMsg } from '../../../src/shared';
import { colors, fonts, radius, space } from '../../../src/theme';
import { Button } from '../../../src/ui/Button';
import { BackLink, ErrorPanel, Skeleton } from '../../../src/ui/bits';
import { T } from '../../../src/ui/Text';

// Port of GroupChat and MessageItem (pages/support-groups.tsx). Long-press a message to react, reply, edit or delete.

const NAME_TONES = [colors.supportMoss, colors.primary, colors.ledger];

function MessageRow({ message, own, first, messages, groupId, busy, onAction, onJump, onReact, editing, onSaveEdit, onCancelEdit }: {
  message: SupportGroupMessage; own: boolean; first: boolean; messages: SupportGroupMessage[]; groupId: string; busy: boolean;
  onAction: (m: SupportGroupMessage) => void; onJump: (id: string) => void; onReact: (id: string, r: ChatReactionInputReaction) => void;
  editing: boolean; onSaveEdit: (id: string, body: string) => Promise<void>; onCancelEdit: () => void;
}) {
  const [draft, setDraft] = useState(message.body);
  useEffect(() => { if (editing) setDraft(message.body); }, [editing, message.body]);
  if (message.kind === 'question_response') return null;
  const reactions = !message.deletedAt ? <ReactionPills values={message.reactions} onToggle={(r) => onReact(message.id, r)} disabled={busy} /> : null;
  if (message.kind === 'question') return (
    <Pressable onLongPress={() => !message.deletedAt && onAction(message)} delayLongPress={300}>
      <QuestionCard question={message} messages={messages} groupId={groupId} />
      {reactions}
    </Pressable>
  );
  const reply = messages.find((m) => m.id === message.replyToMessageId);
  const bubble = own ? colors.supportWash : colors.card;
  return (
    <View style={[s.msgRow, own ? s.right : s.left, first && { marginTop: 10 }]}>
      {!own ? (first ? <GroupAvatar id={message.senderId} name={message.senderName} size={32} person /> : <View style={{ width: 32 }} />) : null}
      <Pressable onLongPress={() => !message.deletedAt && !editing && onAction(message)} delayLongPress={300}
        accessibilityHint={message.deletedAt ? undefined : 'Long press for reactions, reply and more'}
        style={[s.bubble, { backgroundColor: bubble }, first && (own ? { borderTopRightRadius: 0 } : { borderTopLeftRadius: 0 })]}>
        {!own && first ? (
          <View style={s.row}>
            <T style={[s.sender, { color: NAME_TONES[toneIndex(message.senderId, NAME_TONES.length)] }]}>{message.senderName}</T>
            {message.senderRole === 'guide' ? <View style={s.guideTag}><T style={s.guideTagText}>Guide</T></View> : null}
          </View>
        ) : null}
        {message.replyToMessageId ? (
          <Pressable onPress={() => onJump(message.replyToMessageId!)} accessibilityRole="button" accessibilityLabel="Show the message this replies to" style={s.quote}>
            <T style={s.quoteName}>{reply?.senderName ?? 'Earlier message'}</T>
            <T numberOfLines={2} style={s.tiny}>{reply?.deletedAt ? 'This message was deleted.' : reply?.body || (reply?.attachments.length ? 'Attachment' : 'Message')}</T>
          </Pressable>
        ) : null}
        {message.deletedAt ? (
          <View style={s.row}><Ban size={14} color={colors.mutedForeground} /><T style={s.deleted}>This message was deleted.</T></View>
        ) : editing ? (
          <View style={{ gap: space.sm, width: 260, maxWidth: '100%' }}>
            <TextInput value={draft} onChangeText={setDraft} maxLength={5000} multiline autoFocus accessibilityLabel="Edit message" style={s.editInput} />
            <View style={[s.row, { justifyContent: 'flex-end' }]}>
              <Button variant="ghost" size="sm" onPress={onCancelEdit} disabled={busy}>Cancel</Button>
              <Button size="sm" onPress={() => { const clean = draft.trim(); if (!clean || clean === message.body) onCancelEdit(); else void onSaveEdit(message.id, clean); }} disabled={busy || !draft.trim()}>{busy ? 'Saving…' : 'Save'}</Button>
            </View>
          </View>
        ) : message.kind === 'meeting' ? (
          <View style={s.meet}>
            <View style={s.row}>
              <View style={s.meetIcon}><Video size={20} color={colors.supportMoss} /></View>
              <View style={s.flex}>
                <T style={s.meetTitle}>Group Meet</T>
                {message.meetingStartsAt ? <View style={s.row}><CalendarDays size={14} color={colors.mutedForeground} /><T style={s.tiny}>{stamp(message.meetingStartsAt)}</T></View> : null}
              </View>
            </View>
            {message.meetingAgenda ? <T variant="small" style={{ color: colors.foreground }}>{message.meetingAgenda}</T> : null}
            {message.meetingUrl ? (
              <Pressable onPress={() => void Linking.openURL(message.meetingUrl!)} accessibilityRole="link" style={s.join}>
                <T style={s.joinText}>Join Meet</T><ArrowUpRight size={16} color={colors.white} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {!message.deletedAt && !editing && message.attachments.length ? (
          <View style={{ gap: 6 }}>{message.attachments.map((a) => a.contentType.startsWith('audio/') ? <AudioNote key={a.id} attachment={a} /> : <AttachmentView key={a.id} attachment={a} />)}</View>
        ) : null}
        {!message.deletedAt && !editing && message.kind === 'text' && message.body ? <T style={s.body} selectable>{message.body}</T> : null}
        <View style={s.meta}>
          {message.editedAt && !message.deletedAt ? <T style={s.metaText}>Edited</T> : null}
          <T style={s.metaText}>{clock(message.createdAt)}</T>
          {own && !message.deletedAt ? (message.readByCount > 0
            ? <View accessible accessibilityLabel={`Seen by ${message.readByCount}`}><CheckCheck size={14} color={colors.ledger} /></View>
            : <View accessible accessibilityLabel="Sent"><Check size={14} color={colors.mutedForeground} /></View>) : null}
        </View>
        {reactions}
      </Pressable>
    </View>
  );
}

export default function GroupChat() {
  const { groupId: raw } = useLocalSearchParams<{ groupId: string }>();
  const groupId = String(raw ?? '');
  const { user } = useAuth();
  const qc = useQueryClient();
  const messageKey = useMemo(() => getListSupportGroupMessagesQueryKey(groupId), [groupId]);
  const groupsKey = useMemo(() => getListSupportGroupsQueryKey(), []);
  const query = useListSupportGroupMessages(groupId, { query: { enabled: !!user && !!groupId, queryKey: messageKey } });
  const editMessage = useEditSupportGroupMessage();
  const deleteMessage = useDeleteSupportGroupMessage();
  const toggleReaction = useToggleSupportGroupMessageReaction();
  const data = query.data;

  const [replyingTo, setReplyingTo] = useState<SupportGroupMessage | null>(null);
  const [acting, setActing] = useState<SupportGroupMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [noteOpen, setNoteOpen] = useState(true);
  const [typingPeers, setTypingPeers] = useState<string[]>([]);
  const [showJump, setShowJump] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const typingTimeouts = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const scroller = useRef<ScrollViewInstance>(null);
  const atBottom = useRef(true);
  const seenCount = useRef(0);
  const offsets = useRef(new Map<string, number>());

  const cacheIncoming = useCallback((message: SupportGroupMessage) => {
    if (!user) return;
    let isNew = false;
    qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (c) => {
      if (!c) return c;
      isNew = !c.messages.some((m) => m.id === message.id);
      return { ...c, messages: upsertMessage(c.messages, message) };
    });
    const preview = messagePreview(message);
    qc.setQueryData<SupportGroup[]>(groupsKey, (c) => c?.map((g) => {
      if (g.id !== groupId) return g;
      const isLatest = !g.lastMessageAt || message.createdAt >= g.lastMessageAt;
      return { ...g, messageCount: g.messageCount + (isNew ? 1 : 0), unreadCount: g.unreadCount + (isNew && message.senderId !== user.id ? 1 : 0), ...(isLatest ? { lastMessagePreview: preview, lastMessageAt: message.createdAt } : {}) };
    }));
  }, [groupId, groupsKey, messageKey, qc, user]);

  useEffect(() => {
    if (!groupId || !user) return;
    const room = { kind: 'support-group' as const, id: groupId };
    const timeouts = typingTimeouts.current;
    const unsubscribe = subscribeChatRealtime(user.id, (event) => {
      if (event.type === 'resync' || (event.type === 'connection' && event.reconnected)) {
        void qc.invalidateQueries({ queryKey: messageKey }); void qc.invalidateQueries({ queryKey: groupsKey }); return;
      }
      if (event.groupId !== groupId) return;
      if (event.type === 'support-group.message' && event.message) {
        const message = event.message as SupportGroupMessage;
        cacheIncoming(message);
        if (message.senderId !== user.id && AppState.currentState === 'active') {
          markChatRead(room);
          qc.setQueryData<SupportGroup[]>(groupsKey, (c) => c?.map((g) => g.id === groupId ? { ...g, unreadCount: 0 } : g));
        }
      } else if (event.type === 'support-group.read' && typeof event.userId === 'string') {
        const reader = event.userId;
        qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (c) => c ? { ...c, messages: c.messages.map((m) => m.senderId === user.id && reader !== user.id ? { ...m, readByCount: m.readByCount + 1 } : m) } : c);
      } else if (event.type === 'support-group.typing' && typeof event.userId === 'string' && typeof event.name === 'string') {
        const who = event.userId, name = event.name;
        if (timeouts.has(who)) clearTimeout(timeouts.get(who)!);
        if (event.typing) {
          setTypingPeers((c) => c.includes(name) ? c : [...c, name]);
          timeouts.set(who, setTimeout(() => { setTypingPeers((c) => c.filter((n) => n !== name)); timeouts.delete(who); }, 4500));
        } else { setTypingPeers((c) => c.filter((n) => n !== name)); timeouts.delete(who); }
      } else if (event.type === 'support-group.access-revoked') {
        router.replace('/support-groups' as Href);
      }
    }, room);
    return () => { unsubscribe(); for (const t of timeouts.values()) clearTimeout(t); timeouts.clear(); };
  }, [cacheIncoming, groupId, groupsKey, messageKey, qc, user]);

  // Follow new messages while at the bottom or when you sent them; otherwise count them on the jump button.
  useEffect(() => {
    const messages = data?.messages ?? [];
    const first = seenCount.current === 0;
    const grew = messages.length > seenCount.current;
    seenCount.current = messages.length;
    if (!grew) return;
    if (first || atBottom.current || messages.at(-1)?.senderId === user?.id) {
      requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: !first }));
      setUnseen(0);
    } else setUnseen((n) => n + 1);
  }, [data?.messages, user?.id]);

  const run = async <R,>(fn: () => Promise<R>) => { setActionError(''); try { return await fn(); } catch (e) { setActionError(errMsg(e)); return undefined; } };
  const saveEdit = async (messageId: string, body: string) => {
    const saved = await run(() => editMessage.mutateAsync({ groupId, messageId, data: { body } }));
    if (saved) { cacheIncoming(saved); setEditingId(null); }
  };
  const remove = async (messageId: string) => { const saved = await run(() => deleteMessage.mutateAsync({ groupId, messageId })); if (saved) cacheIncoming(saved); };
  const react = async (messageId: string, reaction: ChatReactionInputReaction) => {
    const result = await run(() => toggleReaction.mutateAsync({ groupId, messageId, data: { reaction } }));
    if (result) qc.setQueryData<SupportGroupMessagesResponse>(messageKey, (c) => c ? { ...c, messages: c.messages.map((m) => m.id === messageId ? { ...m, reactions: result.reactions } : m) } : c);
  };
  const jumpTo = (id: string) => { const y = offsets.current.get(id); if (y !== undefined) scroller.current?.scrollTo({ y: Math.max(0, y - 120), animated: true }); };

  if (query.isLoading) return <SafeAreaView style={s.safe} edges={['top']}><View style={{ padding: space.lg, gap: space.md }}><Skeleton height={56} /><Skeleton height={300} /></View></SafeAreaView>;
  if (query.error || !data || !user) return <SafeAreaView style={s.safe} edges={['top']}><View style={{ padding: space.lg, gap: space.lg }}><BackLink label="All groups" fallback={'/support-groups' as Href} /><ErrorPanel error={query.error ?? new Error('This group could not be opened.')} onRetry={() => query.refetch()} /></View></SafeAreaView>;

  const group = data.group;
  const byDay = messagesByDay(data.messages, search);
  const visible = [...byDay.values()].flat();
  const held = shelves(group.insights.files);
  const busy = editMessage.isPending || deleteMessage.isPending || toggleReaction.isPending;
  const openInfo = () => router.push(`/support-groups/${encodeURIComponent(groupId)}/info` as Href);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.flex} behavior="padding">
        <View style={s.header}>
          <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/support-groups' as Href)} accessibilityRole="button" accessibilityLabel="All groups" style={s.iconBtn}><ArrowLeft size={22} color={colors.mutedForeground} /></Pressable>
          <Pressable onPress={openInfo} accessibilityRole="button" accessibilityLabel={`Open group info for ${group.name}`} style={[s.row, s.flex]}>
            <GroupAvatar id={group.id} name={group.name} size={40} />
            <View style={s.flex}>
              <T numberOfLines={1} style={s.title}>{group.name}</T>
              {typingPeers.length
                ? <T numberOfLines={1} style={[s.tiny, { color: colors.supportMoss, fontFamily: fonts.bold }]}>{typingPeers.length === 1 ? `${typingPeers[0]} is typing…` : `${typingPeers.length} people are typing…`}</T>
                : <T numberOfLines={1} style={s.tiny}>{data.members.length} members · {group.guideName} guides this space</T>}
            </View>
          </Pressable>
          <Pressable onPress={() => { setSearchOpen((o) => !o); setSearch(''); }} accessibilityRole="button" accessibilityLabel={searchOpen ? 'Close message search' : 'Search group messages'} style={s.iconBtn}><Search size={20} color={colors.mutedForeground} /></Pressable>
          <Pressable onPress={openInfo} accessibilityRole="button" accessibilityLabel="Group info and analytics" style={s.iconBtn}><Info size={20} color={colors.mutedForeground} /></Pressable>
        </View>
        {noteOpen && held.length ? (
          <View style={s.note}>
            <Sparkles size={16} color={colors.supportMoss} />
            <T style={[s.tiny, s.flex, { color: colors.foreground }]}><T style={[s.tiny, { color: colors.supportMoss, fontFamily: fonts.bold }]}>Shared space: </T>{held.join(' · ')} shared so far. Search to find any of them.</T>
            <Pressable onPress={() => setNoteOpen(false)} accessibilityRole="button" accessibilityLabel="Hide shared space note" style={s.smallBtn}><X size={14} color={colors.mutedForeground} /></Pressable>
          </View>
        ) : null}
        {searchOpen ? (
          <View style={s.searchBar}>
            <Search size={16} color={colors.mutedForeground} />
            <TextInput autoFocus value={search} onChangeText={setSearch} placeholder="Search messages, people or files" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Search messages in this group" style={s.searchInput} />
            {search ? <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear message search" style={s.smallBtn}><X size={14} color={colors.mutedForeground} /></Pressable> : null}
          </View>
        ) : null}
        {actionError ? <T style={s.actionError} accessibilityLiveRegion="polite">{actionError}</T> : null}
        <View style={s.flex}>
          {/* When the keyboard opens the list gets shorter: keep the message being edited, or the newest one, in view. */}
          <ScrollView ref={scroller} onLayout={() => { const y = editingId ? offsets.current.get(editingId) : undefined; if (y !== undefined) scroller.current?.scrollTo({ y: Math.max(0, y - space.md), animated: false }); else if (atBottom.current) scroller.current?.scrollToEnd({ animated: false }); }} style={s.wall} contentContainerStyle={s.list} keyboardShouldPersistTaps="handled" scrollEventThrottle={64}
            onScroll={(e) => {
              const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent;
              atBottom.current = c.height - o.y - l.height < 96;
              setShowJump(!atBottom.current);
              if (atBottom.current) setUnseen(0);
            }}
            onContentSizeChange={() => { if (atBottom.current) requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: false })); }}>
            {!data.messages.length ? (
              <View style={s.quiet}>
                <MessageCircle size={24} color={colors.supportMoss} />
                <T variant="label">A quiet start</T>
                <T variant="small" style={{ textAlign: 'center' }}>Share a useful question, resource or next step with the group.</T>
              </View>
            ) : !visible.length ? (
              <View style={s.quiet}><Search size={24} color={colors.mutedForeground} /><T variant="label">No messages found</T><T variant="small">Try another word or file name.</T></View>
            ) : [...byDay.entries()].map(([day, list]) => (
              <View key={day} style={{ gap: 4 }}>
                <View style={s.day}><T style={s.dayText}>{day}</T></View>
                {list.map((m, i) => (
                  <View key={m.id} onLayout={(e) => offsets.current.set(m.id, e.nativeEvent.layout.y)}>
                    <MessageRow message={m} own={m.senderId === user.id} first={firstInRun(m, list[i - 1])} messages={data.messages} groupId={groupId} busy={busy}
                      onAction={setActing} onJump={jumpTo} onReact={(id, r) => void react(id, r)} editing={editingId === m.id} onSaveEdit={saveEdit} onCancelEdit={() => setEditingId(null)} />
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
          {showJump ? (
            <Pressable onPress={() => { scroller.current?.scrollToEnd({ animated: true }); setUnseen(0); }} accessibilityRole="button"
              accessibilityLabel={unseen ? `Jump to latest, ${unseen} new` : 'Jump to latest message'} style={s.jump}>
              <ChevronDown size={20} color={colors.mutedForeground} />
              {unseen ? <View style={s.jumpBadge}><T style={s.jumpBadgeText}>{unseen}</T></View> : null}
            </Pressable>
          ) : null}
        </View>
        <GroupComposer group={group} canGuide={!!user?.isGuide && group.canManageMembers} afterSend={cacheIncoming} replyingTo={replyingTo} onClearReply={() => setReplyingTo(null)} />
      </KeyboardAvoidingView>
      <MessageActions open={!!acting} onClose={() => setActing(null)}
        canEdit={!!acting && acting.senderId === user.id && acting.kind === 'text'}
        onReply={() => acting && setReplyingTo(acting)} onEdit={() => acting && setEditingId(acting.id)}
        onDelete={() => acting && void remove(acting.id)} onReact={(r) => acting && void react(acting.id, r)} />
    </SafeAreaView>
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
  note: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 4, backgroundColor: '#e5f0ed99', borderBottomWidth: 1, borderBottomColor: '#346a5c26' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.card },
  searchInput: { flex: 1, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground },
  actionError: { fontSize: 12, color: colors.destructive, backgroundColor: '#d03b3b0d', paddingHorizontal: space.lg, paddingVertical: 6 },
  wall: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: 10, paddingBottom: space.md, paddingTop: 4, gap: 4, flexGrow: 1 },
  quiet: { margin: space.lg, marginTop: space.xxl, alignItems: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card, padding: space.xl },
  day: { alignSelf: 'center', marginVertical: 6, borderRadius: radius.sm, backgroundColor: colors.card, paddingHorizontal: space.md, paddingVertical: 3, elevation: 1 },
  dayText: { fontSize: 11, fontFamily: fonts.bold, color: colors.mutedForeground },
  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', minWidth: 90, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6, gap: 4, elevation: 1, shadowColor: '#1b2040', shadowOpacity: 0.12, shadowRadius: 1.5, shadowOffset: { width: 0, height: 1 } },
  sender: { fontSize: 12, fontFamily: fonts.bold },
  guideTag: { borderRadius: 4, backgroundColor: '#202b6f1a', paddingHorizontal: 4 },
  guideTagText: { fontSize: 10, fontFamily: fonts.bold, color: colors.primary },
  quote: { borderLeftWidth: 4, borderLeftColor: colors.supportMoss, backgroundColor: '#1b20400d', borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  quoteName: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss },
  deleted: { fontSize: 14, fontStyle: 'italic', color: colors.mutedForeground },
  body: { fontSize: 15, lineHeight: 21, color: colors.foreground },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  metaText: { fontSize: 10, color: colors.mutedForeground },
  editInput: { minHeight: 80, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, paddingHorizontal: space.md, paddingTop: space.sm, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background, textAlignVertical: 'top' },
  meet: { width: 260, maxWidth: '100%', gap: space.sm, borderRadius: radius.lg, backgroundColor: '#f8f4edbf', padding: space.md },
  meetIcon: { width: 40, height: 40, borderRadius: radius.lg, backgroundColor: colors.supportWash, alignItems: 'center', justifyContent: 'center' },
  meetTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.primary },
  join: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.md, backgroundColor: colors.supportMoss },
  joinText: { fontSize: 14, fontFamily: fonts.bold, color: colors.white },
  jump: { position: 'absolute', right: 12, bottom: 12, width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  jumpBadge: { position: 'absolute', top: -6, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.supportMoss, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  jumpBadgeText: { fontSize: 10, fontFamily: fonts.bold, color: colors.white },
});
