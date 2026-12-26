import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, Lightbulb, MessageSquareText, PenLine, Trash2 } from 'lucide-react-native';
import type { WorkLog, WorkLogNote } from '@workspace/api-client-react';
import { colors, fonts } from '../../theme';
import { T } from '../../ui/Text';
import { groupByMonth, initials, journalHours, maxWeekOffset, noteTime, weekDays } from '../../shared';
import { NotebookMark } from './Hero';

// Ports of JournalTimeline, EntryNotes and LearningActivityChart (components/logbook/).
const LINE = '#E2DFD5';
const MUTED = '#777487';
const asDate = (key: string) => new Date(`${key}T00:00:00`);
const dayLabel = (key: string, opts: Intl.DateTimeFormatOptions) => asDate(key).toLocaleDateString('en-IN', opts);
const LONG = 280;

/** Month-grouped journal, newest first. Delete asks first and only removes the card after the server confirms. */
export function JournalTimeline({ logs, titles, onDelete }: { logs: WorkLog[]; titles: Record<string, string>; onDelete: (id: string) => Promise<void> }) {
  const groups = groupByMonth(logs);
  const confirm = (l: WorkLog) => {
    const notes = l.notes.length ? ` Your guide's ${l.notes.length === 1 ? 'note' : `${l.notes.length} notes`} on it will be deleted too.` : '';
    Alert.alert('Delete this entry?', `${l.hours} hours on ${l.date} will be removed from your pathway total.${notes}`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { onDelete(l.id).catch(() => {}); } },
    ]);
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={s.headRow}>
        <T variant="h2">Your timeline</T>
        <T style={s.muted}>{logs.length} {logs.length === 1 ? 'entry' : 'entries'}</T>
      </View>
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 10 }}>
          <View style={s.month}>
            <T style={s.monthTitle}>{asDate(`${g.key}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</T>
            <T style={s.mutedSmall}>{g.entries.length} {g.entries.length === 1 ? 'entry' : 'entries'} · {journalHours(g.hours)} h</T>
          </View>
          {g.entries.map((l) => <EntryCard key={l.id} log={l} pathway={titles[l.enrollmentId] ?? 'Pathway'} onDelete={() => confirm(l)} />)}
        </View>
      ))}
    </View>
  );
}

function EntryCard({ log, pathway, onDelete }: { log: WorkLog; pathway: string; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const long = log.activity.length + log.learning.length > LONG * 2 || log.activity.length > LONG || log.learning.length > LONG;
  const lines = long && !open ? 4 : undefined;
  const d = asDate(log.date);
  return (
    <View style={s.card} accessibilityLabel={`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}, ${journalHours(log.hours)} hours, ${pathway}`}>
      <View style={s.cardHead}>
        <View style={s.date}>
          <T style={s.dateSmall}>{d.toLocaleDateString('en-IN', { weekday: 'short' })}</T>
          <T style={s.dateNum}>{d.getDate()}</T>
          <T style={s.dateSmall}>{d.toLocaleDateString('en-IN', { month: 'short' })}</T>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T style={s.mutedSmall}>{pathway}</T>
          <T><T style={s.hours}>{journalHours(log.hours)}</T><T style={s.mutedSmall}> {log.hours === 1 ? 'hour' : 'hours'} logged</T></T>
        </View>
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel="Delete entry" hitSlop={6} style={s.del}>
          <Trash2 size={16} color={MUTED} />
        </Pressable>
      </View>
      <View style={s.did}>
        <T style={s.kicker}>What I did</T>
        <T numberOfLines={lines} style={s.body}>{log.activity}</T>
      </View>
      <View style={s.learned}>
        <View style={s.iconRow}><Lightbulb size={14} color="#2C6B5D" /><T style={[s.kicker, { color: '#2C6B5D' }]}>What I learned</T></View>
        <T numberOfLines={lines} style={[s.body, { color: '#23453D' }]}>{log.learning}</T>
      </View>
      {long && (
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <T style={s.more}>{open ? 'Show less' : 'Read full entry'}</T>
        </Pressable>
      )}
      <EntryNotes notes={log.notes} enrollmentId={log.enrollmentId} />
    </View>
  );
}

function EntryNotes({ notes, enrollmentId }: { notes: WorkLogNote[]; enrollmentId: string }) {
  if (!notes.length) return null;
  return (
    <View style={s.notes} accessibilityLabel="Notes from your guide">
      <View style={s.iconRow}><MessageSquareText size={14} color="#3C4280" /><T style={[s.kicker, { color: '#3C4280' }]}>{notes.length === 1 ? 'Note from your guide' : `${notes.length} notes from your guide`}</T></View>
      {notes.map((n) => (
        <View key={n.id} style={s.note}>
          <View style={s.avatar}><T style={s.avatarText}>{initials(n.authorName)}</T></View>
          <View style={s.bubble}>
            <View style={s.noteHead}><T style={s.noteAuthor}>{n.authorName}</T><T style={s.noteTime}>{noteTime(n.createdAt)}</T></View>
            <T style={s.body}>{n.body}</T>
          </View>
        </View>
      ))}
      <Pressable onPress={() => router.push(`/mentorship/${enrollmentId}`)} accessibilityRole="link" style={{ minHeight: 40, justifyContent: 'center' }}>
        <T style={s.more}>Reply to your guide</T>
      </Pressable>
    </View>
  );
}

export function JournalEmptyState() {
  return (
    <View style={s.empty}>
      <NotebookMark />
      <T variant="h3" style={{ textAlign: 'center' }}>Your learning story starts here.</T>
      <T style={[s.muted, { textAlign: 'center' }]}>Record your first practical activity and reflect on what it taught you.</T>
      <View style={s.iconRow}><PenLine size={14} color={MUTED} /><T style={s.mutedSmall}>Use the form above to write your first entry.</T></View>
    </View>
  );
}

/** Monday–Sunday bar chart of logged hours. Days after today are upcoming, never zero. */
export function LearningActivityChart({ logs, today }: { logs: WorkLog[]; today: string }) {
  const [offset, setOffset] = useState(0);
  const maxOffset = useMemo(() => maxWeekOffset(logs, today), [logs, today]);
  const days = useMemo(() => weekDays(logs, today, Math.min(offset, maxOffset)), [logs, today, offset, maxOffset]);
  const total = Math.round(days.reduce((sum, d) => sum + d.hours, 0) * 100) / 100;
  const scaleMax = Math.max(4, Math.ceil(Math.max(...days.map((d) => d.hours))));
  const first = dayLabel(days[0].date, { day: 'numeric', month: 'short' });
  const range = `${first} – ${dayLabel(days[6].date, { day: 'numeric', month: 'short' })}`;
  const title = offset === 0 ? 'This week' : offset === 1 ? 'Last week' : `Week of ${first}`;
  return (
    <View style={s.chart}>
      <View style={s.chartHead}>
        <View style={{ flex: 1 }}>
          <T style={s.chartTitle}>{title}</T>
          <T style={s.mutedSmall}>{range}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T style={s.weekHours}>{journalHours(total)}h</T>
          <T style={s.mutedSmall}>logged this week</T>
        </View>
        <Pressable onPress={() => setOffset((o) => Math.min(maxOffset, o + 1))} disabled={offset >= maxOffset} accessibilityRole="button" accessibilityLabel="Previous week" style={[s.weekBtn, offset >= maxOffset && { opacity: 0.35 }]}>
          <ChevronLeft size={16} color={colors.primary} />
        </Pressable>
        <Pressable onPress={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} accessibilityRole="button" accessibilityLabel="Next week" style={[s.weekBtn, offset === 0 && { opacity: 0.35 }]}>
          <ChevronRight size={16} color={colors.primary} />
        </Pressable>
      </View>
      <View style={s.bars} accessibilityLabel={`Hours logged each day, ${range}: ${days.map((d) => `${dayLabel(d.date, { weekday: 'long' })} ${d.state === 'future' ? 'upcoming' : `${journalHours(d.hours)} hours`}`).join(', ')}`}>
        {days.map((d) => {
          const isToday = d.date === today;
          return (
            <View key={d.date} style={s.barCol}>
              <T style={[s.barValue, d.state !== 'logged' && { opacity: 0 }]}>{d.state === 'logged' ? journalHours(d.hours) : '0'}</T>
              <View style={s.barBox}>
                {d.state === 'future' ? <View style={s.future} /> : (
                  <>
                    <View style={s.base} />
                    <View style={[s.bar, { height: `${(d.hours / scaleMax) * 100}%`, backgroundColor: isToday ? '#FFB84D' : '#3a4aa8' }]} />
                  </>
                )}
              </View>
              <T style={[s.barDay, isToday && s.barToday]}>{dayLabel(d.date, { weekday: 'narrow' })}</T>
              <T style={[s.barDate, isToday && s.barToday]}>{dayLabel(d.date, { day: 'numeric' })}</T>
            </View>
          );
        })}
      </View>
      <View style={s.legend}>
        <View style={s.iconRow}><View style={[s.swatch, { backgroundColor: '#3a4aa8' }]} /><T style={s.legendText}>Hours logged</T></View>
        <View style={s.iconRow}><View style={[s.swatch, { backgroundColor: '#FFB84D' }]} /><T style={s.legendText}>Today</T></View>
        <View style={s.iconRow}><View style={[s.swatch, s.swatchDash]} /><T style={s.legendText}>Upcoming</T></View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  muted: { fontSize: 14, color: MUTED },
  mutedSmall: { fontSize: 13, lineHeight: 18, color: MUTED },
  month: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, borderBottomWidth: 1, borderBottomColor: LINE, paddingBottom: 6 },
  monthTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.primary },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: LINE, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  date: { width: 54, alignItems: 'center', borderRadius: 10, paddingVertical: 6, backgroundColor: '#E9EBF7' },
  dateSmall: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: '#5B5F8F' },
  dateNum: { fontFamily: fonts.black, fontSize: 24, lineHeight: 28, color: colors.primary },
  hours: { fontFamily: fonts.black, fontSize: 22, lineHeight: 26, color: colors.primary },
  del: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginTop: -6, marginRight: -6 },
  did: { borderLeftWidth: 2, borderLeftColor: 'rgba(32,43,111,0.25)', paddingLeft: 12, gap: 4 },
  kicker: { fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.3, textTransform: 'uppercase', color: '#5B5F8F' },
  body: { fontSize: 14.5, lineHeight: 22, color: colors.primary },
  learned: { backgroundColor: '#EDF4EF', borderRadius: 10, padding: 14, gap: 4 },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  more: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary, textDecorationLine: 'underline' },
  notes: { backgroundColor: '#EEF0F8', borderRadius: 10, padding: 12, gap: 8 },
  note: { flexDirection: 'row', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primaryForeground },
  bubble: { flex: 1, backgroundColor: '#fff', borderRadius: 12, borderTopLeftRadius: 4, borderWidth: 1, borderColor: 'rgba(32,43,111,0.1)', paddingHorizontal: 12, paddingVertical: 8 },
  noteHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  noteAuthor: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  noteTime: { fontSize: 11, color: colors.mutedForeground },
  empty: { alignItems: 'center', gap: 8, borderRadius: 15, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D9D6CC', backgroundColor: 'rgba(255,255,255,0.7)', paddingHorizontal: 24, paddingVertical: 36 },
  chart: { backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: LINE, padding: 16, gap: 12 },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chartTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  weekHours: { fontFamily: fonts.black, fontSize: 20, lineHeight: 22, color: colors.primary },
  weekBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', gap: 6 },
  barCol: { flex: 1, alignItems: 'center' },
  barValue: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, color: colors.primary, marginBottom: 4 },
  barBox: { height: 76, width: '100%', maxWidth: 34, justifyContent: 'flex-end' },
  future: { height: '100%', width: '100%', borderTopLeftRadius: 5, borderTopRightRadius: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D9D6CC' },
  base: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, borderRadius: 2, backgroundColor: LINE },
  bar: { width: '100%', borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  barDay: { fontSize: 11, color: MUTED, marginTop: 6 },
  barDate: { fontSize: 10.5, color: '#9A97A6' },
  barToday: { fontFamily: fonts.bold, color: colors.primary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  swatchDash: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#B9B5A8' },
  legendText: { fontSize: 11, color: MUTED },
});
