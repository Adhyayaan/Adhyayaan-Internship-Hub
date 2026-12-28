import { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Send, Trash2 } from 'lucide-react-native';
import { getGetGuideDashboardQueryKey, getListGuideLogbookQueryKey, useCreateGuideLogNote, useDeleteGuideLogNote, type WorkLogNote } from '@workspace/api-client-react';
import { errMsg, initials, LOG_NOTE_MAX, noteCharsLeft, noteTime } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { T } from '../../ui/Text';

// GuideNoteThread in artifacts/adhyayaan/src/components/logbook/entry-notes.tsx: notes a guide leaves on one entry.
export function GuideNoteThread({ logId, learnerName, notes, currentUserId }: { logId: string; learnerName: string; notes: WorkLogNote[]; currentUserId: string }) {
  const qc = useQueryClient();
  const create = useCreateGuideLogNote();
  const remove = useDeleteGuideLogNote();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const left = noteCharsLeft(draft);
  const first = learnerName.split(' ')[0] || learnerName;
  const refresh = () => Promise.all([getGetGuideDashboardQueryKey()[0], getListGuideLogbookQueryKey()[0]]
    .map((key) => qc.invalidateQueries({ queryKey: [key] })));

  const submit = async () => {
    setSent('');
    if (!draft.trim()) { setError('Write a note first.'); return; }
    if (left < 0) { setError(`Notes can be at most ${LOG_NOTE_MAX} characters.`); return; }
    setError('');
    try {
      await create.mutateAsync({ id: logId, data: { body: draft } });
      setDraft('');
      await refresh();
      setSent(`Note sent to ${first}. They will get a notification.`);
    } catch (e) { setError(errMsg(e)); }
  };
  const drop = (noteId: string) => Alert.alert('Delete this note?', `${first} will no longer see it.`, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await remove.mutateAsync({ id: logId, noteId }); await refresh(); } catch (e) { Alert.alert('Could not delete the note', errMsg(e)); }
    } },
  ]);

  return (
    <View style={s.box} accessibilityLabel={`Notes for ${learnerName}`}>
      <T style={s.label}>NOTES TO {first.toUpperCase()}</T>
      {notes.map((note) => (
        <View key={note.id} style={s.note}>
          <View style={s.avatar}><T style={s.avatarText}>{initials(note.authorName)}</T></View>
          <View style={s.bubble}>
            <View style={s.noteHead}>
              <T style={s.author}>{note.authorName}</T>
              <T variant="small" style={s.time}>{noteTime(note.createdAt)}</T>
              {note.authorId === currentUserId ? (
                <Pressable onPress={() => drop(note.id)} disabled={remove.isPending} accessibilityRole="button" accessibilityLabel="Delete this note" hitSlop={8} style={s.del}>
                  <Trash2 size={14} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
            <T style={s.body}>{note.body}</T>
          </View>
        </View>
      ))}
      <TextInput value={draft} onChangeText={(v) => { setDraft(v); if (error) setError(''); }} multiline maxLength={LOG_NOTE_MAX + 200}
        placeholder={notes.length ? 'Add another note…' : `Leave ${first} a short note on this entry…`} placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={`Write a note to ${learnerName}`} style={s.input} />
      <T variant="small" style={[s.help, (error || left < 0) && s.err, !!sent && !error && s.ok]} accessibilityLiveRegion="polite">
        {error || (left < 0 ? `${-left} characters over the limit` : sent || `${first} gets a notification · ${left} characters left`)}
      </T>
      <Button size="sm" icon={Send} onPress={submit} loading={create.isPending} disabled={!draft.trim()} style={s.send}>{create.isPending ? 'Sending…' : 'Send note'}</Button>
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, padding: space.md, gap: space.sm },
  label: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: colors.mutedForeground },
  note: { flexDirection: 'row', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primaryForeground },
  bubble: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: 'rgba(32,43,111,0.1)', backgroundColor: colors.white, borderRadius: radius.md, borderTopLeftRadius: 4, paddingHorizontal: space.md, paddingVertical: 8 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  author: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  time: { fontSize: 11 },
  del: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 14, lineHeight: 21 },
  input: { minHeight: 72, borderWidth: 1, borderColor: colors.input, borderRadius: radius.md, backgroundColor: colors.background, paddingHorizontal: space.md, paddingVertical: 8, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground, textAlignVertical: 'top' },
  help: { fontSize: 12 },
  err: { color: colors.destructive, fontFamily: fonts.bold },
  ok: { color: colors.ledger, fontFamily: fonts.bold },
  send: { alignSelf: 'flex-end' },
});
