import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { FileText, Mic, Paperclip, Plus, Send, Square, Trash2, X } from 'lucide-react-native';
import { useRequestSupportGroupUpload, useSendSupportGroupMessage, type SupportGroup, type SupportGroupMessage } from '@workspace/api-client-react';
import { ACCEPTED, MAX_FILE_SIZE, formatBytes } from '../../../../adhyayaan/src/components/support/format';
import { MAX_VOICE_NOTE_BYTES, MAX_VOICE_NOTE_SECONDS } from '../../../../adhyayaan/src/components/chat/voice-note-config';
import { sendChatTyping } from '../../../../adhyayaan/src/lib/chat-realtime';
import { pickFiles, putFile, type Picked } from '../projects/files';
import { errMsg, uploadContentType } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { T } from '../../ui/Text';
import { GuideToolSheet, type GuideTool } from '../guide/ChatTools';

// Port of GroupComposer in pages/support-groups.tsx: text, files and a voice note, with a reply banner.
// The creating guide also shares Google Meet details and asks the group questions (GuideToolSheet).

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function GroupComposer({ group, canGuide, afterSend, replyingTo, onClearReply }: {
  group: SupportGroup; canGuide: boolean; afterSend: (message: SupportGroupMessage) => void; replyingTo: SupportGroupMessage | null; onClearReply: () => void;
}) {
  const send = useSendSupportGroupMessage();
  const upload = useRequestSupportGroupUpload();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<Picked[]>([]);
  const [voice, setVoice] = useState<{ file: Picked; duration: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tool, setTool] = useState<GuideTool | null>(null);
  const input = useRef<TextInputInstance>(null);
  const room = { kind: 'support-group' as const, id: group.id };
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
    const blob = await (await fetch(uri)).blob();
    setVoice({ file: { uri, name: `voice-note-${Date.now()}.m4a`, size: blob.size, type: 'audio/mp4' }, duration: recState.durationMillis / 1000 });
  };
  // Stop at the same 90 seconds the web recorder allows.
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
    setError('');
    const picked = await pickFiles();
    if (!picked.length) return;
    const roomLeft = voice ? 4 : 5;
    const merged = [...files];
    for (const f of picked) if (!merged.some((m) => m.name === f.name && m.size === f.size)) merged.push(f);
    if (merged.length > roomLeft) setError('You can add up to 5 files to one message.');
    setFiles(merged.slice(0, roomLeft));
  };

  const post = async () => {
    setError('');
    if (!body.trim() && !files.length && !voice) { setError('Write a message, attach a file or record a voice note first.'); return; }
    setBusy(true);
    try {
      const uploadTokens: string[] = [];
      for (const file of [...files, ...(voice ? [voice.file] : [])]) {
        const type = uploadContentType(file.name, file.type);
        const isAudio = file === voice?.file;
        if ((!isAudio && !ACCEPTED.includes(type)) || !file.size || file.size > (isAudio ? MAX_VOICE_NOTE_BYTES : MAX_FILE_SIZE)) {
          throw new Error(`${file.name} is not supported. Use a voice note under 5 MB or an image or document under 10 MB.`);
        }
        const signed = await upload.mutateAsync({ groupId: group.id, data: { fileName: file.name, contentType: type, size: file.size } });
        await putFile(file, signed.uploadUrl);
        uploadTokens.push(signed.uploadToken);
      }
      const saved = await send.mutateAsync({ groupId: group.id, data: {
        kind: 'text', ...(body.trim() ? { body: body.trim() } : {}), ...(uploadTokens.length ? { uploadTokens } : {}), ...(replyingTo ? { replyToMessageId: replyingTo.id } : {}),
      } });
      afterSend(saved);
      setTyping(false); onClearReply();
      setBody(''); setFiles([]); setVoice(null);
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  };

  const shareGuide = async (data: Parameters<typeof send.mutateAsync>[0]['data'], done: string) => {
    const saved = await send.mutateAsync({ groupId: group.id, data });
    afterSend(saved);
    setTool(null); setError(''); setNotice(done);
  };
  const openTools = () => Alert.alert('Guide tools', undefined, [
    { text: 'Google Meet', onPress: () => { setNotice(''); setTool('meeting'); } },
    { text: 'Ask a question', onPress: () => { setNotice(''); setTool('question'); } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const recording = recState.isRecording;
  const hasContent = !!body.trim() || files.length > 0 || !!voice;
  return (
    <View style={s.wrap}>
      {replyingTo ? (
        <View style={s.reply}>
          <View style={s.flex}>
            <T style={s.replyName}>Replying to {replyingTo.senderName}</T>
            <T numberOfLines={1} style={s.tiny}>{replyingTo.deletedAt ? 'This message was deleted.' : replyingTo.body || 'Message'}</T>
          </View>
          <Pressable onPress={onClearReply} accessibilityRole="button" accessibilityLabel="Cancel reply" style={s.iconBtn}><X size={18} color={colors.mutedForeground} /></Pressable>
        </View>
      ) : null}
      {files.length ? (
        <View style={s.files} accessibilityLabel="Files to send">
          {files.map((f, i) => (
            <View key={`${f.name}-${f.size}`} style={s.file}>
              <FileText size={18} color={colors.supportMoss} />
              <View style={s.flex}><T numberOfLines={1} style={s.fileName}>{f.name}</T><T style={s.tiny}>{formatBytes(f.size)}</T></View>
              <Pressable onPress={() => setFiles((c) => c.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`} style={s.smallBtn}><X size={14} color={colors.mutedForeground} /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {error ? <T style={s.error} accessibilityLiveRegion="polite">{error}</T> : null}
      {notice ? <T style={s.notice} accessibilityLiveRegion="polite">{notice}</T> : null}
      {canGuide ? <GuideToolSheet mode={tool} accent={colors.supportMoss} onClose={() => setTool(null)} questionNote="Responses are shared with group members. This is a formative question, not a grade."
        onMeeting={(d) => shareGuide({ kind: 'meeting', ...d }, 'Meet details posted to the group.')}
        onQuestion={(d) => shareGuide({ kind: 'question', body: d.body, question: { type: d.type, ...(d.type === 'multiple_choice' ? { options: d.options } : {}) } }, 'Question shared. It is for learning, not grading.')} /> : null}
      <View style={s.row}>
        {recording ? (
          <View style={s.recording} accessibilityLiveRegion="polite">
            <View style={s.recDot} />
            <T style={s.recText}>Recording {mmss(recState.durationMillis / 1000)} / {mmss(MAX_VOICE_NOTE_SECONDS)}</T>
          </View>
        ) : voice ? (
          <View style={s.recording}>
            <Mic size={18} color={colors.supportMoss} />
            <T style={s.recText}>Voice note · {mmss(voice.duration)}</T>
            <Pressable onPress={() => setVoice(null)} accessibilityRole="button" accessibilityLabel="Discard voice note" style={s.smallBtn}><Trash2 size={16} color={colors.destructive} /></Pressable>
          </View>
        ) : <>
          {canGuide ? <Pressable onPress={openTools} disabled={busy} accessibilityRole="button" accessibilityLabel="Guide tools: Google Meet or a question" style={s.iconBtn}><Plus size={22} color={colors.supportMoss} /></Pressable> : null}
          <Pressable onPress={attach} disabled={busy} accessibilityRole="button" accessibilityLabel="Attach files" accessibilityHint="Up to 5 files, 10 MB each" style={s.iconBtn}><Paperclip size={22} color={colors.mutedForeground} /></Pressable>
          <TextInput ref={input} value={body} onChangeText={(v) => { setBody(v); setTyping(true); }} onBlur={() => setTyping(false)} multiline maxLength={5000}
            placeholder="Type a message" placeholderTextColor={colors.mutedForeground} accessibilityLabel="Write a message" style={s.input} />
        </>}
        {!hasContent || recording ? (
          <Pressable onPress={recording ? stopRecording : startRecording} disabled={busy || files.length >= 5} accessibilityRole="button"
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
  tiny: { fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  reply: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderLeftWidth: 4, borderLeftColor: colors.supportMoss, backgroundColor: '#e5f0ed8c', borderRadius: radius.lg, paddingLeft: space.md, paddingVertical: 4 },
  replyName: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  file: { width: 200, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.background, padding: 6 },
  fileName: { fontSize: 12, fontFamily: fonts.bold },
  error: { fontSize: 12, color: colors.destructive, paddingHorizontal: 4 },
  notice: { fontSize: 12, fontFamily: fonts.bold, color: colors.supportMoss, paddingHorizontal: 4 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  smallBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderWidth: 1, borderColor: colors.input, borderRadius: 22, paddingHorizontal: space.lg, paddingTop: 11, paddingBottom: 11, fontSize: 15, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.background },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.supportMoss, alignItems: 'center', justifyContent: 'center' },
  recording: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: 22, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.destructive },
  recText: { flex: 1, fontSize: 14, fontFamily: fonts.bold, color: colors.foreground },
});
