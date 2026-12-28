import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowUpRight, CalendarPlus, MessageCircle, Video, X } from 'lucide-react-native';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Input';
import { KeyboardScroll } from '../../ui/KeyboardScroll';
import { PickerField } from '../../ui/PickerField';
import { T } from '../../ui/Text';
import { MEET_DURATIONS, parseCalendarMeeting, parseMeeting, parseQuestion, PostAfterCreateError, type CalendarDraft, type MeetingDraft, type QuestionDraft } from './chat-tools';
import { Chips } from './Parts';

export type GuideTool = 'meeting' | 'question';
/** Mentorship only: the guide's Google Calendar and whether Calendar access is connected. */
export type CalendarOption = { connected: boolean; email: string | null; onConnect: () => void; onCreate: (d: CalendarDraft) => Promise<void> };

/** The guide's Meet and question forms for a chat (course groups and mentorship), as a full-screen sheet. */
export function GuideToolSheet({ mode, ...rest }: Omit<Parameters<typeof Form>[0], 'mode'> & { mode: GuideTool | null }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!mode} animationType="slide" onRequestClose={rest.onClose}>
      <View style={[s.sheet, { paddingTop: insets.top }]}>
        {mode ? <KeyboardScroll contentContainerStyle={[s.body, { paddingBottom: insets.bottom + space.xl }]}><Form key={mode} mode={mode} {...rest} /></KeyboardScroll> : null}
      </View>
    </Modal>
  );
}

function Form({ mode, accent, onClose, onMeeting, onQuestion, questionNote, calendar }: {
  mode: GuideTool; accent: string; onClose: () => void; questionNote: string; calendar?: CalendarOption;
  onMeeting: (d: MeetingDraft) => Promise<void>; onQuestion: (d: QuestionDraft) => Promise<void>;
}) {
  const [url, setUrl] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [agenda, setAgenda] = useState('');
  const [create, setCreate] = useState(!!calendar?.connected); // the web prefers creating whenever Calendar is connected
  const [duration, setDuration] = useState<(typeof MEET_DURATIONS)[number]>('45');
  useEffect(() => { if (calendar?.connected) setCreate(true); }, [calendar?.connected]); // just connected
  const creating = mode === 'meeting' && create && !!calendar?.connected;
  const [prompt, setPrompt] = useState('');
  const [type, setType] = useState<QuestionDraft['type']>('open_response');
  const [options, setOptions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    const draft = creating ? parseCalendarMeeting(date, time, duration, agenda) : mode === 'meeting' ? parseMeeting(url, date, time, agenda) : parseQuestion(prompt, type, options);
    if ('error' in draft) { setError(draft.error); return; }
    setBusy(true);
    try {
      if (creating) await calendar!.onCreate(draft as CalendarDraft);
      else if (mode === 'meeting') await onMeeting(draft as MeetingDraft); else await onQuestion(draft as QuestionDraft);
    } catch (e) {
      if (e instanceof PostAfterCreateError) { setCreate(false); setUrl(e.meetingUrl); setDate(e.date); setTime(e.time); }
      setError(errMsg(e));
    }
    finally { setBusy(false); }
  };
  const Icon = mode === 'meeting' ? Video : MessageCircle;
  return (
    <View style={[s.panel, { borderColor: `${accent}33` }]}>
      <View style={s.head}>
        <Icon size={16} color={accent} />
        <T style={s.title}>{mode === 'meeting' ? 'Share a Google Meet' : 'Ask a question'}</T>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Back to message" hitSlop={8} style={s.close}><X size={18} color={colors.mutedForeground} /></Pressable>
      </View>
      {mode === 'meeting' ? <>
        {calendar ? (calendar.connected
          ? <Chips value={create ? 'create' : 'link'} onChange={(v) => { setCreate(v === 'create'); setError(''); }} label="How to add the Meet link"
              options={[{ id: 'create', label: 'Create with Google Calendar' }, { id: 'link', label: 'Paste a Meet link' }]} />
          : <Pressable onPress={calendar.onConnect} accessibilityRole="button" accessibilityHint="Opens your Google account picker" style={[s.connect, { borderColor: `${accent}80` }]}>
              <CalendarPlus size={18} color={accent} />
              <View style={s.flex}><View style={s.row}><T style={s.title}>Connect Google Calendar</T><ArrowUpRight size={14} color={colors.primary} /></View>
                <T variant="small">Create Meet links and email invites in one step.</T></View>
            </Pressable>) : null}
        {creating ? <>
          <T variant="small">The session goes on your Google Calendar{calendar!.email ? ` (${calendar!.email})` : ''} with a Meet link, and the learner gets an email invite.</T>
          <View style={s.row}>
            <View style={s.flex}><PickerField mode="date" label="Date" value={date} onChange={setDate} minimumDate={new Date()} /></View>
            <View style={s.flex}><PickerField mode="time" label="Time" value={time} onChange={setTime} /></View>
          </View>
          <T variant="label">Length</T>
          <Chips value={duration} onChange={setDuration} label="Session length" options={MEET_DURATIONS.map((m) => ({ id: m, label: `${m} min` }))} />
        </> : <>
          <Pressable onPress={() => void Linking.openURL('https://meet.google.com/new')} accessibilityRole="link" style={s.row}>
            <T style={[s.link, { color: accent }]}>Create a Meet link</T><ArrowUpRight size={14} color={accent} />
          </Pressable>
          <Field label="Google Meet link" value={url} onChangeText={setUrl} placeholder="https://meet.google.com/..." autoCapitalize="none" keyboardType="url" />
          <View style={s.row}>
            <View style={s.flex}><PickerField mode="date" label="Date (optional)" value={date} onChange={setDate} /></View>
            <View style={s.flex}><PickerField mode="time" label="Time" value={time} onChange={setTime} /></View>
          </View>
        </>}
        <Field label="Agenda" value={agenda} onChangeText={setAgenda} maxLength={1000} placeholder="What will you discuss?" />
      </> : <>
        <Field label="Question" value={prompt} onChangeText={setPrompt} multiline maxLength={1200} placeholder="Invite learners to explain their thinking…" />
        <T variant="label">Response type</T>
        <Chips value={type} onChange={setType} label="Response type" options={[{ id: 'open_response', label: 'Open response' }, { id: 'multiple_choice', label: 'Choose an option' }]} />
        {type === 'multiple_choice' ? <Field label="Options, one per line" value={options} onChangeText={setOptions} multiline placeholder={'First option\nSecond option'} /> : null}
        <T variant="small" style={[s.tiny, { color: accent }]}>{questionNote}</T>
      </>}
      {error ? <T role="alert" style={s.error}>{error}</T> : null}
      <Button onPress={submit} loading={busy} style={{ backgroundColor: accent, borderColor: accent }}>{busy ? 'Sending…' : creating ? 'Create and share' : mode === 'meeting' ? 'Post Meet details' : 'Share question'}</Button>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tiny: { fontSize: 12, lineHeight: 17 },
  sheet: { flex: 1, backgroundColor: colors.background },
  body: { padding: space.lg, gap: space.md },
  panel: { borderWidth: 1, borderRadius: radius.card, backgroundColor: colors.card, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: fonts.bold, fontSize: 13 },
  connect: { flexDirection: 'row', gap: space.md, borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.lg, padding: space.md },
  error: { fontSize: 13, color: colors.destructive },
});
