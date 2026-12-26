import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import { ArrowUpRight, CalendarPlus, CheckCircle2, Clock3, FileText, Image as ImageIcon, MessageCircleQuestion, Pause, Play, ShieldCheck, Video, X } from 'lucide-react-native';
import {
  getListMentorshipMessagesQueryKey, getListMentorshipThreadsQueryKey, useAnswerMentorshipQuestion,
  type MentorshipAttachment, type MentorshipMessage, type MentorshipMessagesResponse,
} from '@workspace/api-client-react';
import {
  calendarUrl, clock, formatFileSize, isMeetUrl, MEETING_TEXT, meetingState, upsertMentorshipMessage, when, type MeetingState,
} from '../../../../adhyayaan/src/lib/mentorship-format';
import type { SecureThread } from '../../../../adhyayaan/src/lib/secure-chat';
import { linkParts, useSecureChat } from './context';
import { loadMentorshipFile } from './files';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// Pieces of the mentorship chat (pages/mentorship.tsx, components/chat/*) at phone width.
// shortcut: videos open in the phone's own player through the share sheet rather than inline; add an inline
// player (the reels' expo-video) if guides share many videos.

export function LinkText({ body, style }: { body: string; style?: object }) {
  return (
    <T style={[s.body, style]} selectable>
      {linkParts(body).map((part, i) => part.url
        ? <T key={i} style={[s.body, style, s.link]} accessibilityRole="link" onPress={() => void Linking.openURL(part.url!)}>{part.text}</T>
        : part.text)}
    </T>
  );
}

const STATE_TONE: Record<MeetingState, [string, string]> = {
  unscheduled: [colors.secondary, colors.mutedForeground], upcoming: [colors.ledgerSoft, colors.ledger],
  soon: ['#e8a83040', colors.primary], live: [colors.accent, colors.accentForeground], ended: [colors.secondary, colors.mutedForeground],
};

/** viewerId: whoever scheduled the session already has it on their calendar, so only the other person gets the calendar link. */
export function MeetingDetails({ message, title, now, viewerId, compact = false }: { message: MentorshipMessage; title: string; now: number; viewerId: string; compact?: boolean }) {
  const state = meetingState(message.meetingStartsAt, now);
  const start = message.meetingStartsAt ? new Date(message.meetingStartsAt) : null;
  const valid = !!start && !Number.isNaN(start.getTime());
  const calendar = message.senderId === viewerId ? null : calendarUrl(message, title);
  const canJoin = !!message.meetingUrl && isMeetUrl(message.meetingUrl) && state !== 'ended';
  const showCalendar = !!calendar && state !== 'ended';
  const [bg, fg] = STATE_TONE[state];
  return (
    <View style={s.meeting}>
      <View style={[s.dateTile, { backgroundColor: state === 'live' ? colors.accent : state === 'ended' ? colors.secondary : colors.ledger }]}>
        {valid ? <>
          <T style={[s.dateMonth, state === 'ended' && { color: colors.mutedForeground }]}>{start!.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</T>
          <T style={[s.dateDay, state === 'ended' && { color: colors.mutedForeground }]}>{start!.getDate()}</T>
        </> : <Video size={20} color={colors.white} />}
      </View>
      <View style={s.flex}>
        <View style={s.wrapRow}>
          <T style={s.meetTitle}>Google Meet session</T>
          <View style={[s.badge, { backgroundColor: bg }]}><T style={[s.badgeText, { color: fg }]}>{MEETING_TEXT[state]}</T></View>
        </View>
        {valid ? <View style={s.row}><Clock3 size={13} color={colors.mutedForeground} /><T style={s.tiny}>{start!.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · {clock(message.meetingStartsAt!)}</T></View> : null}
        {message.meetingAgenda ? <T variant="small" numberOfLines={compact ? 1 : undefined} style={{ color: colors.foreground }}>{message.meetingAgenda}</T> : null}
        {canJoin || showCalendar ? (
          <View style={[s.wrapRow, { marginTop: 6 }]}>
            {canJoin ? <Pressable onPress={() => void Linking.openURL(message.meetingUrl!)} accessibilityRole="link" style={[s.join, (state === 'live' || state === 'soon') && { backgroundColor: colors.accent }]}>
              <Video size={16} color={colors.white} /><T style={s.joinText}>{state === 'live' ? 'Join now' : 'Join session'}</T>
            </Pressable> : null}
            {showCalendar ? <Pressable onPress={() => void Linking.openURL(calendar!)} accessibilityRole="link" accessibilityLabel="Add to Google Calendar" style={s.calendar}>
              <CalendarPlus size={16} color={colors.primary} /><T style={s.calendarText}>{compact ? 'Calendar' : 'Add to Google Calendar'}</T>
            </Pressable> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Downloads and decrypts a chat file once, when shown. */
function useLocalFile(attachment: MentorshipAttachment, enabled = true) {
  const secure = useSecureChat()?.files.get(attachment.id);
  const [state, setState] = useState<{ uri?: string; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadMentorshipFile(attachment, secure).then((uri) => alive && setState({ uri }), (e) => alive && setState({ error: errMsg(e) }));
    return () => { alive = false; };
  }, [attachment, secure, enabled]);
  return state;
}

export function InlineImage({ attachment }: { attachment: MentorshipAttachment }) {
  const { uri, error } = useLocalFile(attachment);
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  if (error) return <AttachmentRow attachment={attachment} />;
  return <>
    <Pressable onPress={() => uri && setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={`View image ${attachment.fileName}`} style={s.thumb}>
      {uri ? <Image source={{ uri }} style={s.thumbImg} resizeMode="cover" /> : <ActivityIndicator color={colors.mutedForeground} />}
    </Pressable>
    <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={[s.preview, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.previewBar}>
          <T numberOfLines={1} style={s.previewName}>{attachment.fileName}</T>
          <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close image preview" style={s.close}><X size={22} color={colors.white} /></Pressable>
        </View>
        {uri ? <Image source={{ uri }} style={s.flex} resizeMode="contain" accessibilityLabel={attachment.fileName} /> : null}
      </View>
    </Modal>
  </>;
}

/** A document, video or an image that could not show: decrypts it, then hands it to the phone (open, save, share). */
export function AttachmentRow({ attachment }: { attachment: MentorshipAttachment }) {
  const secure = useSecureChat()?.files.get(attachment.id);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const uri = await loadMentorshipFile(attachment, secure);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: attachment.contentType, dialogTitle: attachment.fileName });
    } catch (e) { Alert.alert('This file could not be opened', errMsg(e)); }
    finally { setBusy(false); }
  };
  const Icon = attachment.isImage ? ImageIcon : FileText;
  return (
    <Pressable onPress={open} disabled={busy} accessibilityRole="button" accessibilityLabel={`Open ${attachment.fileName}`} style={s.file}>
      <View style={[s.fileIcon, attachment.isImage && { backgroundColor: '#e8a83040' }]}><Icon size={16} color={attachment.isImage ? colors.primary : colors.ledger} /></View>
      <View style={s.flex}><T numberOfLines={1} style={s.fileName}>{busy ? 'Opening…' : attachment.fileName}</T><T style={s.tiny}>{formatFileSize(attachment.size)}</T></View>
      {busy ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : <ArrowUpRight size={14} color={colors.mutedForeground} />}
    </Pressable>
  );
}

function Player({ uri }: { uri: string }) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const toggle = () => {
    if (status.playing) { player.pause(); return; }
    if (status.duration && status.currentTime >= status.duration - 0.1) void player.seekTo(0);
    player.play();
  };
  const t = status.playing || status.currentTime ? status.currentTime : status.duration || 0;
  return <>
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'} style={s.play}>
      {status.playing ? <Pause size={18} color={colors.white} /> : <Play size={18} color={colors.white} />}
    </Pressable>
    <View style={s.flex}>
      <View style={s.track}><View style={[s.fill, { width: `${status.duration ? Math.min(100, (status.currentTime / status.duration) * 100) : 0}%` }]} /></View>
      <T style={s.tiny}>{Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, '0')}</T>
    </View>
  </>;
}

export function AudioNote({ attachment }: { attachment: MentorshipAttachment }) {
  const { uri, error } = useLocalFile(attachment);
  return (
    <View style={s.audio}>
      {uri ? <Player uri={uri} /> : error ? <T style={[s.tiny, { color: colors.destructive }]}>{error}</T> : <ActivityIndicator color={colors.ledger} />}
    </View>
  );
}

export function QuestionCard({ message, responses, isGuide, canAnswer, enrollmentId }: {
  message: MentorshipMessage; responses: MentorshipMessage[]; isGuide: boolean; canAnswer: boolean; enrollmentId: string;
}) {
  const qc = useQueryClient();
  const secure = useSecureChat();
  const answer = useAnswerMentorshipQuestion();
  const latest = responses.at(-1);
  const [response, setResponse] = useState(latest?.body ?? '');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const options = message.question?.options ?? [];
  const multipleChoice = message.question?.type === 'multiple_choice';
  useEffect(() => { setResponse(latest?.body ?? ''); }, [latest?.id, latest?.body]);

  const submit = async () => {
    const clean = response.trim();
    setError(''); setSaved('');
    if (!clean) { setError('Add a response before saving.'); return; }
    if (clean.length > 3000) { setError('Keep your response to 3,000 characters or fewer.'); return; }
    if (multipleChoice && !options.includes(clean)) { setError('Choose one of the options shown.'); return; }
    if (!secure) { setError('Secure chat has not loaded yet.'); return; }
    try {
      const id = globalThis.crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: secure.viewerId, kind: 'question_response' }, { v: 1, body: clean });
      const result = await answer.mutateAsync({ enrollmentId, questionId: message.id, data: { id, ciphertext } });
      qc.setQueryData<MentorshipMessagesResponse>(getListMentorshipMessagesQueryKey(enrollmentId), (c) => c ? { ...c, messages: upsertMentorshipMessage(c.messages, result) } : c);
      void qc.invalidateQueries({ queryKey: getListMentorshipThreadsQueryKey() });
      setSaved(latest ? 'Your response has been updated.' : 'Your response is saved.');
    } catch (e) { setError(errMsg(e)); }
  };
  const status = responses.length ? (responses.length > 1 ? 'Updated response' : 'Answered') : isGuide ? 'Waiting for learner' : canAnswer ? 'Waiting for your response' : 'Learner response';
  return (
    <View style={s.question}>
      <View style={s.questionHead}>
        <View style={s.between}>
          <View style={s.row}><MessageCircleQuestion size={16} color={colors.white} /><T style={s.qKicker}>A question to think through</T></View>
          <View style={s.qBadge}><T style={s.qBadgeText}>{status}</T></View>
        </View>
        <T style={s.qBody}>{message.body}</T>
        <T style={s.qMeta}>{message.senderName} · {when(message.createdAt)}</T>
      </View>
      <View style={{ padding: space.lg, gap: space.md }}>
        <T variant="small">Use this space to explain your thinking. This is for learning, not grading.</T>
        {canAnswer ? <>
          {multipleChoice ? (
            <View style={{ gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Question options">
              {options.map((option, i) => (
                <Pressable key={`${option}-${i}`} onPress={() => setResponse(option)} disabled={answer.isPending} accessibilityRole="radio" accessibilityState={{ checked: response === option }}
                  style={[s.option, response === option && s.optionOn]}>
                  <View style={[s.radio, response === option && s.radioOn]} /><T variant="small" style={[s.flex, { color: colors.foreground }]}>{option}</T>
                </Pressable>
              ))}
            </View>
          ) : <>
            <TextInput value={response} onChangeText={setResponse} maxLength={3000} multiline placeholder="Explain how you would approach it…" placeholderTextColor={colors.mutedForeground}
              accessibilityLabel="Your response" style={s.input} />
            <T style={s.tiny}>{response.length}/3,000 characters</T>
          </>}
          <Button onPress={submit} loading={answer.isPending} disabled={answer.isPending || !response.trim()} style={{ alignSelf: 'flex-end' }}>
            {answer.isPending ? 'Saving…' : latest ? 'Update response' : 'Save response'}
          </Button>
        </> : !isGuide ? <T style={s.note}>Verify your guide to respond to this question.</T> : !latest ? <T style={s.note}>The learner can respond here. Their latest response will stay with this question.</T> : null}
        {latest ? (
          <View style={s.answer}>
            <View style={s.between}><T style={s.answerName}>{latest.senderName}</T><T style={s.tiny}>{when(latest.createdAt)}</T></View>
            <T variant="small" style={{ color: colors.foreground }}>{latest.body}</T>
            {responses.length > 1 ? <View style={s.row}><CheckCircle2 size={13} color={colors.ledger} /><T style={[s.tiny, { color: colors.ledger, fontFamily: fonts.bold }]}>Updated response</T></View> : null}
          </View>
        ) : null}
        {saved ? <T style={[s.tiny, { color: colors.ledger, fontFamily: fonts.bold }]} accessibilityLiveRegion="polite">{saved}</T> : null}
        {error ? <T style={[s.tiny, { color: colors.destructive }]} accessibilityLiveRegion="polite">{error}</T> : null}
      </View>
    </View>
  );
}

/** The encryption notice, the "waiting" state, and the way to open messages sealed with an earlier PIN or recovery code. */
export function SecureNotice({ secure, hasUnreadable }: { secure: SecureThread; hasUnreadable: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unlock = async () => {
    setBusy(true); setError('');
    try { await secure.openEarlier(code); setCode(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not open earlier messages.'); }
    finally { setBusy(false); }
  };
  return <>
    <View style={s.secure}><ShieldCheck size={13} color={colors.ledger} /><T style={[s.tiny, s.flex, { color: colors.ledger }]}>Messages and files are stored encrypted. Your chat opens on any device you sign in to.</T></View>
    {secure.status === 'waiting' && secure.counterpart ? <T style={s.banner}>{secure.counterpart.name} can receive encrypted messages after their first sign-in with this update.</T> : null}
    {secure.status === 'error' ? <View style={[s.banner, s.row]}><T variant="small" style={s.flex}>{secure.error}</T><Button size="sm" variant="outline" onPress={secure.refresh}>Try again</Button></View> : null}
    {hasUnreadable ? (
      <View style={s.banner}>
        <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}><T style={s.earlierTitle}>Some earlier messages are hidden</T></Pressable>
        {open ? <View style={{ gap: space.sm, marginTop: space.sm }}>
          <T style={s.tiny}>They were encrypted for a single browser before chat moved to your account. Opening this chat once in that browser makes your own earlier messages readable everywhere.{secure.earlierProtection ? ' If you set a chat PIN or saved a recovery code then, enter it here to do the same on this phone.' : ''}</T>
          {secure.earlierProtection ? <View style={s.row}>
            <TextInput value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.mutedForeground}
              placeholder={secure.earlierProtection === 'pin' ? 'Earlier chat PIN' : 'Earlier PIN or recovery code'} accessibilityLabel={secure.earlierProtection === 'pin' ? 'Earlier chat PIN' : 'Earlier PIN or recovery code'} style={[s.input, s.flex, { minHeight: 40 }]} />
            <Button size="sm" variant="outline" loading={busy} disabled={busy || !code.trim()} onPress={unlock}>{busy ? 'Opening…' : 'Open'}</Button>
          </View> : null}
          {error ? <T style={[s.tiny, { color: colors.destructive }]}>{error}</T> : null}
        </View> : null}
      </View>
    ) : null}
  </>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  body: { fontSize: 15, lineHeight: 21, color: colors.foreground },
  link: { color: colors.ledger, textDecorationLine: 'underline' },
  meeting: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dateTile: { width: 52, height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  dateMonth: { fontSize: 10, fontFamily: fonts.bold, color: colors.white },
  dateDay: { fontSize: 19, lineHeight: 22, fontFamily: fonts.black, color: colors.white },
  meetTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.primary },
  badge: { borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 1 },
  badgeText: { fontSize: 10, fontFamily: fonts.bold },
  join: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, backgroundColor: colors.ledger, paddingHorizontal: space.lg },
  joinText: { fontSize: 13, fontFamily: fonts.bold, color: colors.white },
  calendar: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.md },
  calendarText: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
  thumb: { width: 240, maxWidth: '100%', height: 180, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  thumbImg: { width: '100%', height: '100%' },
  preview: { flex: 1, backgroundColor: '#0d1030' },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 56 },
  previewName: { flex: 1, color: colors.white, fontFamily: fonts.bold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  file: { minHeight: 48, width: 250, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 10, paddingVertical: 8 },
  fileIcon: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.ledgerSoft, alignItems: 'center', justifyContent: 'center' },
  fileName: { fontSize: 12, fontFamily: fonts.bold, color: colors.foreground },
  audio: { width: 230, maxWidth: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden', marginBottom: 4 },
  fill: { height: '100%', backgroundColor: colors.ledger },
  question: { borderRadius: radius.card, borderWidth: 1, borderColor: '#2c6d6a40', backgroundColor: colors.card, overflow: 'hidden' },
  questionHead: { backgroundColor: colors.ledger, padding: space.lg, gap: space.sm },
  qKicker: { fontSize: 12, fontFamily: fonts.bold, color: colors.white },
  qBadge: { borderRadius: radius.full, backgroundColor: '#ffffff26', paddingHorizontal: 8, paddingVertical: 2 },
  qBadgeText: { fontSize: 11, fontFamily: fonts.bold, color: colors.white },
  qBody: { fontSize: 16, lineHeight: 23, fontFamily: fonts.bold, color: colors.white },
  qMeta: { fontSize: 12, color: '#ffffffbf' },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: space.md, paddingVertical: 8 },
  optionOn: { borderColor: '#2c6d6a80', backgroundColor: colors.ledgerSoft },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.mutedForeground },
  radioOn: { borderColor: colors.ledger, borderWidth: 6 },
  input: { minHeight: 100, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, paddingHorizontal: space.md, paddingTop: space.sm, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background, textAlignVertical: 'top' },
  note: { fontSize: 12, color: colors.mutedForeground, backgroundColor: colors.background, borderRadius: radius.lg, padding: space.md },
  answer: { gap: 6, borderLeftWidth: 4, borderLeftColor: colors.ledger, backgroundColor: '#e3efed80', borderRadius: radius.lg, padding: space.md },
  answerName: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#e3efed66', paddingHorizontal: space.lg, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.border },
  banner: { fontSize: 12, color: colors.mutedForeground, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  earlierTitle: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
});
