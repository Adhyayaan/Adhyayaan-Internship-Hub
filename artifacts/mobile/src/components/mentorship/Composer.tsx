import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { FileText, Image as ImageIcon, Mic, Paperclip, Plus, Send, Square, Trash2, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { getGetAuthProvidersQueryKey, getGetGoogleAccountQueryKey, useCreateMentorshipMeetEvent, useGetAuthProviders, useGetGoogleAccount, useSendMentorshipMessage, type MentorshipMessage } from '@workspace/api-client-react';
import type { SecureAttachment } from '../../../../adhyayaan/src/lib/chat-crypto';
import { chatAttachmentType, chatMediaKind } from '../../../../adhyayaan/src/lib/chat-media';
import { ACCEPTED, BYTES_PER_MB, MAX_FILE_MB, MAX_FILES, MAX_VIDEO_MB, describe, formatFileSize } from '../../../../adhyayaan/src/lib/mentorship-format';
import type { SecureThread } from '../../../../adhyayaan/src/lib/secure-chat';
import { MAX_VOICE_NOTE_BYTES, MAX_VOICE_NOTE_SECONDS } from '../../../../adhyayaan/src/components/chat/voice-note-config';
import { sendChatTyping } from '../../../../adhyayaan/src/lib/chat-realtime';
import { pickFiles, type Picked } from '../projects/files';
import { uploadSecureFile } from './files';
import { GuideToolSheet, type CalendarOption, type GuideTool } from '../guide/ChatTools';
import { PostAfterCreateError } from '../guide/chat-tools';
import { connectGoogleCalendar, googleErrorText } from '../../lib/google-sign-in';
import { clockOf, dateKeyOf } from '../../ui/picker';
import { errMsg, uploadContentType } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';

// Port of the composer in MentorshipConversation (pages/mentorship.tsx): text, encrypted files and an encrypted voice note.
// Files are encrypted and uploaded when picked, as on the web, so "Send" only seals the message.
// The guide also shares encrypted Google Meet details and formative questions (GuideToolSheet).
// With Google Calendar connected the guide can also create the event and Meet link (the web's "create" mode);
// connecting uses the phone's Google account picker (lib/google-sign-in.ts).

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
type Uploaded = { token: string; file: SecureAttachment };

export function MentorshipComposer({ enrollmentId, viewerId, isGuide, secure, afterSend, replyingTo, onClearReply }: {
  enrollmentId: string; isGuide: boolean; viewerId: string; secure: SecureThread; afterSend: (message: MentorshipMessage) => void;
  replyingTo: MentorshipMessage | null; onClearReply: () => void;
}) {
  const send = useSendMentorshipMessage();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [voice, setVoice] = useState<{ file: Picked; duration: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [tool, setTool] = useState<GuideTool | null>(null);
  const createMeet = useCreateMentorshipMeetEvent();
  const google = useGetGoogleAccount({ query: { queryKey: getGetGoogleAccountQueryKey(), enabled: isGuide, staleTime: 60_000 } });
  const refetchGoogle = google.refetch;
  const providers = useGetAuthProviders({ query: { queryKey: getGetAuthProvidersQueryKey(), enabled: isGuide, staleTime: 5 * 60_000 } });
  const qc = useQueryClient();
  const connect = async () => {
    const clientId = providers.data?.googleClientId;
    if (!clientId) { Alert.alert('Google Calendar', 'Google is not available right now.'); return; }
    try {
      const account = await connectGoogleCalendar(clientId, google.data?.email ?? undefined);
      if (account) qc.setQueryData(getGetGoogleAccountQueryKey(), account);
    } catch (e) {
      const message = googleErrorText(e);
      if (message) Alert.alert('Google Calendar', message);
    }
  };
  const input = useRef<TextInputInstance>(null);
  const room = { kind: 'mentorship' as const, id: enrollmentId };
  const typing = useRef({ active: false, last: 0, timer: null as ReturnType<typeof setTimeout> | null });

  function setTyping(on: boolean) {
    const t = typing.current;
    if (t.timer) clearTimeout(t.timer);
    t.timer = null;
    if (on) {
      if (!t.active || Date.now() - t.last > 1200) { sendChatTyping(room, true); t.last = Date.now(); }
      t.active = true;
      t.timer = setTimeout(() => setTyping(false), 2200);
    } else if (t.active) { sendChatTyping(room, false); t.active = false; }
  }
  useEffect(() => () => { if (typing.current.timer) clearTimeout(typing.current.timer); }, []);
  useEffect(() => { if (replyingTo) input.current?.focus(); }, [replyingTo]);

  const stopRecording = async () => {
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    const uri = recorder.uri;
    if (!uri) return;
    setVoice({ file: { uri, name: `voice-note-${Date.now()}.m4a`, size: new File(uri).size, type: 'audio/mp4' }, duration: recState.durationMillis / 1000 });
  };
  useEffect(() => { if (recState.isRecording && recState.durationMillis >= MAX_VOICE_NOTE_SECONDS * 1000) void stopRecording(); });

  const startRecording = async () => {
    setError('');
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) { setError('Allow microphone access in your phone settings to record a voice note.'); return; }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) { setError(errMsg(e)); }
  };

  const attach = async () => {
    setError(''); setStatus('');
    const picked = await pickFiles();
    if (!picked.length) return;
    if (picked.length + files.length + (voice ? 1 : 0) > MAX_FILES) { setError(`You can add up to ${MAX_FILES} files to one message.`); return; }
    setUploading(true);
    let done = 0;
    try {
      for (const file of picked) {
        const type = chatAttachmentType({ name: file.name, type: file.type || uploadContentType(file.name, file.type) });
        if (!ACCEPTED.includes(type)) throw new Error(`${file.name} has an unsupported file type. Video formats include MP4, WebM, and MOV.`);
        if (!file.size) throw new Error(`${file.name} is empty.`);
        const maxMB = chatMediaKind(type) === 'video' ? MAX_VIDEO_MB : MAX_FILE_MB;
        if (file.size > maxMB * BYTES_PER_MB) throw new Error(`${file.name} is ${(file.size / BYTES_PER_MB).toFixed(1)} MB. The limit for this file type is ${maxMB} MB.`);
        setStatus(`Encrypting and uploading ${file.name}…`);
        const uploaded = await uploadSecureFile(enrollmentId, file, type, (p) => setStatus(`Uploading ${file.name}… ${p}%`));
        setFiles((c) => [...c, uploaded]);
        done += 1;
      }
      setStatus(`${done} ${done === 1 ? 'file is' : 'files are'} ready to send.`);
    } catch (e) {
      setStatus('');
      setError(done ? `${done} file${done === 1 ? '' : 's'} uploaded and ready. ${errMsg(e)}` : errMsg(e));
    } finally { setUploading(false); }
  };

  const post = async () => {
    setError('');
    const clean = body.trim();
    if (!clean && !files.length && !voice) { setError('Write a message, attach a file or record a voice note.'); return; }
    if (clean.length > 5000) { setError('Use no more than 5,000 characters.'); return; }
    setUploading(true);
    try {
      setTyping(false);
      const all = [...files];
      if (voice) {
        if (voice.file.size > MAX_VOICE_NOTE_BYTES) throw new Error('This voice note is too large. Record a shorter one.');
        setStatus('Encrypting and uploading voice note…');
        all.push(await uploadSecureFile(enrollmentId, voice.file, 'audio/mp4', () => {}));
      }
      const id = globalThis.crypto.randomUUID();
      const ciphertext = await secure.encrypt({ messageId: id, senderId: viewerId, kind: 'text' }, { v: 1, body: clean, attachments: all.map((f) => f.file) });
      const uploadTokens = all.map((f) => f.token);
      const saved = await send.mutateAsync({ enrollmentId, data: { id, kind: 'text', ciphertext, ...(uploadTokens.length ? { uploadTokens } : {}), ...(replyingTo ? { replyToMessageId: replyingTo.id } : {}) } });
      afterSend(saved);
      onClearReply();
      setBody(''); setFiles([]); setVoice(null); setStatus('');
    } catch (e) { setError(errMsg(e)); }
    finally { setUploading(false); }
  };

  // Same sealed payloads as the web's submitMeeting / submitQuestion.
  const shareGuide = async (kind: 'meeting' | 'question', payload: Parameters<SecureThread['encrypt']>[1], done: string) => {
    const id = globalThis.crypto.randomUUID();
    const ciphertext = await secure.encrypt({ messageId: id, senderId: viewerId, kind }, payload);
    afterSend(await send.mutateAsync({ enrollmentId, data: { id, kind, ciphertext } }));
    setTool(null); setError(''); setStatus(done);
  };
  const calendar: CalendarOption | undefined = google.data?.available ? {
    connected: google.data.calendarConnected, email: google.data.email,
    onConnect: () => void connect(),
    onCreate: async (d) => {
      let event;
      try { event = await createMeet.mutateAsync({ enrollmentId, data: d }); }
      catch (e) { if ((e as { status?: number }).status === 409) void refetchGoogle(); throw e; }
      try {
        await shareGuide('meeting', { v: 1, body: '', meetingUrl: event.meetingUrl, meetingStartsAt: event.startsAt, meetingAgenda: d.agenda ?? '' }, 'The session is on your Google Calendar, the learner was invited, and the details are shared here.');
      } catch (e) {
        const start = new Date(event.startsAt);
        throw new PostAfterCreateError(`The session is on your Google Calendar and the learner was invited, but it could not be posted here: ${errMsg(e)} Select "Post Meet details" to try again.`, event.meetingUrl, dateKeyOf(start), clockOf(start));
      }
    },
  } : undefined;
  const openTools = () => Alert.alert('Guide tools', undefined, [
    { text: 'Google Meet', onPress: () => { setStatus(''); setTool('meeting'); } },
    { text: 'Ask a question', onPress: () => { setStatus(''); setTool('question'); } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const busy = uploading || send.isPending;
  const recording = recState.isRecording;
  const hasContent = !!body.trim() || files.length > 0 || !!voice;
  return (
    <View style={s.wrap}>
      {isGuide ? <GuideToolSheet mode={tool} accent={colors.ledger} calendar={calendar} onClose={() => setTool(null)} questionNote="Only you and this learner see the answer. This is for learning, not grading."
        onMeeting={(d) => shareGuide('meeting', { v: 1, body: '', meetingUrl: d.meetingUrl, meetingStartsAt: d.meetingStartsAt ?? null, meetingAgenda: d.meetingAgenda ?? '' }, 'Meet details shared in this conversation.')}
        onQuestion={(d) => shareGuide('question', { v: 1, body: d.body, question: { type: d.type, options: d.type === 'multiple_choice' ? d.options : [] } }, 'Question shared. It is for learning, not grading.')} /> : null}
      {replyingTo ? (
        <View style={s.reply}>
          <View style={s.flex}>
            <T style={s.replyName}>Replying to {replyingTo.senderId === viewerId ? 'yourself' : replyingTo.senderName}</T>
            <T numberOfLines={1} style={s.tiny}>{describe(replyingTo)}</T>
          </View>
          <Pressable onPress={onClearReply} accessibilityRole="button" accessibilityLabel="Cancel reply" style={s.iconBtn}><X size={18} color={colors.mutedForeground} /></Pressable>
        </View>
      ) : null}
      {files.length ? (
        <View style={s.files} accessibilityLabel={`${files.length} attachment${files.length === 1 ? '' : 's'} ready to send`}>
          {files.map((f) => (
            <View key={f.token} style={s.file}>
              {f.file.type.startsWith('image/') ? <ImageIcon size={18} color={colors.ledger} /> : <FileText size={18} color={colors.ledger} />}
              <View style={s.flex}><T numberOfLines={1} style={s.fileName}>{f.file.name}</T><T style={s.tiny}>{formatFileSize(f.file.size)}</T></View>
              <Pressable onPress={() => setFiles((c) => c.filter((x) => x.token !== f.token))} disabled={busy} accessibilityRole="button" accessibilityLabel={`Remove ${f.file.name}`} style={s.smallBtn}><X size={14} color={colors.mutedForeground} /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {status ? <T style={s.tiny} accessibilityLiveRegion="polite">{status}</T> : null}
      {error ? <T style={s.error} accessibilityLiveRegion="polite">{error}</T> : null}
      <View style={s.row}>
        {recording ? (
          <View style={s.recording} accessibilityLiveRegion="polite">
            <View style={s.recDot} />
            <T style={s.recText}>Recording {mmss(recState.durationMillis / 1000)} / {mmss(MAX_VOICE_NOTE_SECONDS)}</T>
          </View>
        ) : voice ? (
          <View style={s.recording}>
            <Mic size={18} color={colors.ledger} />
            <T style={s.recText}>Voice note · {mmss(voice.duration)}</T>
            <Pressable onPress={() => setVoice(null)} disabled={busy} accessibilityRole="button" accessibilityLabel="Discard voice note" style={s.smallBtn}><Trash2 size={16} color={colors.destructive} /></Pressable>
          </View>
        ) : <>
          {isGuide ? <Pressable onPress={openTools} disabled={busy} accessibilityRole="button" accessibilityLabel="Guide tools: Google Meet or a question" style={s.iconBtn}><Plus size={22} color={colors.ledger} /></Pressable> : null}
          <Pressable onPress={attach} disabled={busy || files.length >= MAX_FILES} accessibilityRole="button" accessibilityLabel="Attach files"
            accessibilityHint={`Up to ${MAX_FILES} files: videos up to ${MAX_VIDEO_MB} MB each, other files up to ${MAX_FILE_MB} MB each`} style={s.iconBtn}>
            {uploading ? <ActivityIndicator size="small" color={colors.mutedForeground} /> : <Paperclip size={22} color={colors.mutedForeground} />}
          </Pressable>
          <TextInput ref={input} value={body} onChangeText={(v) => { setBody(v); setTyping(true); }} onBlur={() => setTyping(false)} multiline maxLength={5000}
            placeholder="Write a message" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Write a message" style={s.input} />
        </>}
        {!hasContent || recording ? (
          <Pressable onPress={recording ? stopRecording : startRecording} disabled={busy || files.length >= MAX_FILES} accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop recording' : 'Record a voice note'} style={[s.send, recording && { backgroundColor: colors.destructive }]}>
            {recording ? <Square size={18} color={colors.white} fill={colors.white} /> : <Mic size={20} color={colors.white} />}
          </Pressable>
        ) : (
          <Pressable onPress={post} disabled={busy} accessibilityRole="button" accessibilityLabel={busy ? 'Sending' : 'Send message'} style={s.send}>
            {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Send size={20} color={colors.white} />}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  wrap: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.sm, paddingVertical: space.sm, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground, paddingHorizontal: 4 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderLeftWidth: 4, borderLeftColor: colors.ledger, backgroundColor: '#e3efed8c', borderRadius: radius.lg, paddingLeft: space.md, paddingVertical: 4 },
  replyName: { fontSize: 12, fontFamily: fonts.bold, color: colors.ledger },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  file: { width: 200, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background, padding: 6 },
  fileName: { fontSize: 12, fontFamily: fonts.bold },
  error: { fontSize: 12, color: colors.destructive, paddingHorizontal: 4 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  smallBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderWidth: 1, borderColor: colors.input, borderRadius: 22, paddingHorizontal: space.lg, paddingTop: 11, paddingBottom: 11, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ledger, alignItems: 'center', justifyContent: 'center' },
  recording: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: 22, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.destructive },
  recText: { flex: 1, fontSize: 14, fontFamily: fonts.bold, color: colors.foreground },
});
