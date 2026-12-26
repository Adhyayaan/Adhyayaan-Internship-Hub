import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Download, FileText, MessageCircle, Pause, Pencil, Play, Reply, Trash2, X } from 'lucide-react-native';
import {
  getDownloadSupportGroupAttachmentUrl, getListSupportGroupMessagesQueryKey, useAnswerSupportGroupQuestion,
  type ChatReaction, type ChatReactionInputReaction, type SupportGroup, type SupportGroupMessage, type SupportGroupMessagesResponse,
} from '@workspace/api-client-react';
import { formatBytes, initials, stamp, toneIndex, upsertMessage } from '../../../../adhyayaan/src/components/support/format';
import { FilterSelect } from '../explore/Filters';
import { apiUrl, authHeaders } from '../../lib/api';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// Pieces of the Course groups chat (pages/support-groups.tsx, components/chat/*) at phone width.

type Attachment = SupportGroupMessage['attachments'][number];
const GROUP_TONES: [string, string][] = [[colors.supportMoss, colors.white], [colors.primary, colors.primaryForeground], [colors.turmeric, colors.primary], [colors.ledger, colors.white]];
const AVATAR_TONES: [string, string][] = [[colors.turmeric, colors.primary], [colors.supportMoss, colors.white], [colors.accent, colors.accentForeground]];
const REACTIONS: { value: ChatReactionInputReaction; label: string; mark: string }[] = [
  { value: 'like', label: 'Like', mark: '👍' }, { value: 'heart', label: 'Heart', mark: '❤️' }, { value: 'laugh', label: 'Laugh', mark: '😂' },
  { value: 'surprise', label: 'Surprise', mark: '😮' }, { value: 'celebrate', label: 'Celebrate', mark: '🎉' },
];
const source = (a: Attachment) => ({ uri: apiUrl(getDownloadSupportGroupAttachmentUrl(a.id)), headers: authHeaders() });

export function GroupAvatar({ id, name, size = 48, person = false }: { id: string; name: string; size?: number; person?: boolean }) {
  const tones = person ? AVATAR_TONES : GROUP_TONES;
  const [bg, fg] = tones[toneIndex(id, tones.length)]!;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <T style={{ color: fg, fontFamily: fonts.black, fontSize: size * 0.3 }}>{initials(name)}</T>
    </View>
  );
}

/** "Active discussion" when the group has had messages in the last 14 days. */
export function ThreadStatus({ group }: { group: SupportGroup }) {
  const recent = group.insights.activity.reduce((sum, n) => sum + n, 0);
  return (
    <View style={[s.status, { backgroundColor: recent ? colors.supportWash : colors.secondary }]}>
      {recent ? <View style={s.statusDot} /> : null}
      <T style={[s.statusText, { color: recent ? colors.supportMoss : colors.mutedForeground }]}>{recent ? 'Active discussion' : 'Quiet lately'}</T>
    </View>
  );
}

export function ReactionPills({ values, onToggle, disabled }: { values: ChatReaction[]; onToggle: (r: ChatReactionInputReaction) => void; disabled?: boolean }) {
  if (!values.length) return null;
  return (
    <View style={s.pills}>
      {values.map((item) => {
        const meta = REACTIONS.find((r) => r.value === item.reaction);
        if (!meta) return null;
        return (
          <Pressable key={item.reaction} disabled={disabled} onPress={() => onToggle(item.reaction)} accessibilityRole="button"
            accessibilityState={{ selected: item.selected }} accessibilityLabel={`${meta.label}, ${item.count}${item.selected ? ', selected' : ''}`}
            style={[s.pill, item.selected && s.pillOn]}>
            <T style={s.pillText}>{meta.mark} {item.count}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What a long press on a message offers: react, reply, and edit or delete your own text. */
export function MessageActions({ open, onClose, canEdit, onReply, onEdit, onDelete, onReact }: {
  open: boolean; onClose: () => void; canEdit: boolean; onReply: () => void; onEdit: () => void; onDelete: () => void; onReact: (r: ChatReactionInputReaction) => void;
}) {
  const insets = useSafeAreaInsets();
  const run = (fn: () => void) => () => { onClose(); fn(); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[s.sheet, { paddingBottom: space.xl + insets.bottom }]} onPress={() => {}}>
          <View style={s.reactRow} accessibilityRole="radiogroup" accessibilityLabel="Choose a reaction">
            {REACTIONS.map((r) => <Pressable key={r.value} onPress={run(() => onReact(r.value))} accessibilityRole="button" accessibilityLabel={r.label} style={s.reactBtn}><T style={s.reactMark}>{r.mark}</T></Pressable>)}
          </View>
          <Action icon={Reply} label="Reply" onPress={run(onReply)} />
          {canEdit ? <Action icon={Pencil} label="Edit message" onPress={run(onEdit)} /> : null}
          {canEdit ? <Action icon={Trash2} label="Delete message" danger onPress={run(() => Alert.alert('Delete this message?', 'This hides the message and its attachments for everyone in this conversation. This cannot be undone here.', [
            { text: 'Keep message', style: 'cancel' }, { text: 'Delete for everyone', style: 'destructive', onPress: onDelete },
          ]))} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Action({ icon: Icon, label, onPress, danger }: { icon: typeof Reply; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={s.action}>
      <Icon size={20} color={danger ? colors.destructive : colors.foreground} />
      <T style={[s.actionText, danger && { color: colors.destructive }]}>{label}</T>
    </Pressable>
  );
}

/** An image shows as a thumbnail that opens full screen; a document saves to the phone and opens the share sheet. */
export function AttachmentView({ attachment }: { attachment: Attachment }) {
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  if (attachment.isImage && !failed) return <>
    <Pressable onPress={() => setPreview(true)} accessibilityRole="imagebutton" accessibilityLabel={`View image ${attachment.fileName}`} style={s.thumb}>
      <Image source={source(attachment)} style={s.thumbImg} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
    </Pressable>
    <Modal visible={preview} animationType="fade" onRequestClose={() => setPreview(false)}>
      <View style={[s.preview, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.previewBar}>
          <T numberOfLines={1} style={s.previewName}>{attachment.fileName}</T>
          <Pressable onPress={() => setPreview(false)} accessibilityRole="button" accessibilityLabel="Close image preview" style={s.close}><X size={22} color={colors.white} /></Pressable>
        </View>
        <Image source={source(attachment)} style={s.previewImg} resizeMode="contain" accessibilityLabel={attachment.fileName} />
      </View>
    </Modal>
  </>;
  const ext = (attachment.fileName.split('.').pop() ?? '').slice(0, 4).toUpperCase();
  const open = async () => {
    setBusy(true);
    try {
      const file = new File(Paths.cache, `${attachment.id}-${attachment.fileName.replace(/[^\w.-]+/g, '_')}`);
      if (file.exists) file.delete();
      const saved = await File.downloadFileAsync(source(attachment).uri, file, { headers: authHeaders() });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(saved.uri, { mimeType: attachment.contentType, dialogTitle: attachment.fileName });
    } catch (e) { Alert.alert('This file could not be opened', errMsg(e)); }
    finally { setBusy(false); }
  };
  return (
    <Pressable onPress={open} disabled={busy} accessibilityRole="button" accessibilityLabel={`Open ${attachment.fileName}`} style={s.doc}>
      <View style={s.docIcon}>{ext ? <T style={s.docExt}>{ext}</T> : <FileText size={16} color={colors.white} />}</View>
      <View style={s.flex}><T numberOfLines={1} style={s.docName}>{attachment.fileName}</T><T style={s.tiny}>{formatBytes(attachment.size)}{ext ? ` · ${ext}` : ''}</T></View>
      <View style={s.docBtn}>{busy ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : <Download size={16} color={colors.mutedForeground} />}</View>
    </Pressable>
  );
}

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A voice note: play or pause, with its time. */
export function AudioNote({ attachment }: { attachment: Attachment }) {
  const player = useAudioPlayer(source(attachment));
  const status = useAudioPlayerStatus(player);
  const toggle = () => {
    if (status.playing) { player.pause(); return; }
    if (status.didJustFinish || (status.duration && status.currentTime >= status.duration - 0.1)) void player.seekTo(0);
    player.play();
  };
  const progress = status.duration ? Math.min(1, status.currentTime / status.duration) : 0;
  return (
    <View style={s.audio}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'} style={s.play}>
        {!status.isLoaded ? <ActivityIndicator size="small" color={colors.white} /> : status.playing ? <Pause size={18} color={colors.white} /> : <Play size={18} color={colors.white} />}
      </Pressable>
      <View style={s.flex}>
        <View style={s.track}><View style={[s.fill, { width: `${progress * 100}%` }]} /></View>
        <T style={s.tiny}>{mmss(status.playing || status.currentTime ? status.currentTime : status.duration || 0)}</T>
      </View>
    </View>
  );
}

/** A guide's question to the group: everyone's responses, then your own. Formative, never graded. */
export function QuestionCard({ question, messages, groupId }: { question: SupportGroupMessage; messages: SupportGroupMessage[]; groupId: string }) {
  const answer = useAnswerSupportGroupQuestion();
  const qc = useQueryClient();
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const responses = messages.filter((m) => m.replyToMessageId === question.id);
  const choices = question.question?.type === 'multiple_choice' ? question.question.options ?? [] : null;
  const submit = async () => {
    const clean = response.trim();
    if (!clean) return;
    setError(''); setSaved(false);
    try {
      const savedMessage = await answer.mutateAsync({ groupId, questionId: question.id, data: { response: clean } });
      qc.setQueryData<SupportGroupMessagesResponse>(getListSupportGroupMessagesQueryKey(groupId), (c) => c ? { ...c, messages: upsertMessage(c.messages, savedMessage) } : c);
      setResponse(''); setSaved(true);
    } catch (e) { setError(errMsg(e)); }
  };
  return (
    <View style={s.question}>
      <View style={s.questionHead}>
        <View style={s.row}><MessageCircle size={16} color={colors.supportMoss} /><T style={s.questionKicker}>A question to think through · not graded</T></View>
        <T variant="label">{question.body}</T>
        <T style={s.tiny}>{question.senderName} · {stamp(question.createdAt)}</T>
      </View>
      <View style={s.questionBody}>
        {responses.map((item) => (
          <View key={item.id} style={s.response}>
            <View style={s.between}><T style={s.responseName}>{item.senderName}</T><T style={s.tiny}>{stamp(item.createdAt)}</T></View>
            <T variant="small" style={{ color: colors.foreground }}>{item.body}</T>
          </View>
        ))}
        <T style={s.label}>Your thinking</T>
        {choices ? <FilterSelect value={response} onChange={setResponse} options={[{ k: '', l: 'Choose an option' }, ...choices.map((o) => ({ k: o, l: o }))]} label="Your thinking" prefix="" />
          : <TextInput value={response} onChangeText={setResponse} maxLength={3000} multiline placeholder="Share your response with the group" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Your thinking" style={s.input} />}
        <T style={s.tiny}>Responses are for learning, not grading.</T>
        <Button onPress={submit} loading={answer.isPending} disabled={answer.isPending || !response.trim()} style={s.start}>{answer.isPending ? 'Sending…' : 'Share response'}</Button>
        {saved ? <T style={[s.tiny, { color: colors.supportMoss, fontFamily: fonts.bold }]} accessibilityLiveRegion="polite">Your response is shared with the group.</T> : null}
        {error ? <T style={[s.tiny, { color: colors.destructive }]} accessibilityLiveRegion="polite">{error}</T> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  start: { alignSelf: 'flex-start' },
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  label: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.supportMoss },
  statusText: { fontSize: 11, fontFamily: fonts.bold },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  pill: { minHeight: 30, justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 10 },
  pillOn: { borderColor: '#2c6d6a66', backgroundColor: colors.ledgerSoft },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
  backdrop: { flex: 1, backgroundColor: 'rgba(22,27,59,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space.xl, gap: 4 },
  reactRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.sm },
  reactBtn: { width: 52, height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  reactMark: { fontSize: 26 },
  action: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.rule },
  actionText: { fontSize: 16 },
  thumb: { width: 240, maxWidth: '100%', height: 180, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.secondary },
  thumbImg: { width: '100%', height: '100%' },
  preview: { flex: 1, backgroundColor: '#0d1030' },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 56 },
  previewName: { flex: 1, color: colors.white, fontFamily: fonts.bold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  previewImg: { flex: 1, width: '100%' },
  doc: { width: 260, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg, backgroundColor: '#f8f4edb3', padding: 10 },
  docIcon: { width: 36, height: 40, borderRadius: 6, backgroundColor: colors.supportMoss, alignItems: 'center', justifyContent: 'center' },
  docExt: { fontSize: 9, fontFamily: fonts.black, color: colors.white },
  docName: { fontSize: 13, fontFamily: fonts.bold },
  docBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  audio: { width: 240, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.supportMoss, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden', marginBottom: 4 },
  fill: { height: '100%', backgroundColor: colors.supportMoss },
  question: { borderWidth: 1, borderColor: '#346a5c40', backgroundColor: colors.card, borderRadius: radius.card, overflow: 'hidden', marginTop: space.sm },
  questionHead: { gap: 6, backgroundColor: '#e5f0ed8c', padding: space.lg, borderBottomWidth: 1, borderBottomColor: '#346a5c26' },
  questionKicker: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss },
  questionBody: { gap: space.sm, padding: space.lg },
  response: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, borderRadius: radius.lg, padding: space.md, gap: 4 },
  responseName: { fontSize: 12, fontFamily: fonts.bold, color: colors.primary },
  input: { minHeight: 80, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, paddingHorizontal: space.md, paddingTop: space.sm, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background, textAlignVertical: 'top' },
});
