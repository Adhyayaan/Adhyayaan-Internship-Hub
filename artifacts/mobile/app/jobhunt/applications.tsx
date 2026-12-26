import { useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import {
  getGetJobhuntInsightsQueryKey, getListJobhuntApplicationsQueryKey, useDeleteJobhuntApplication, useListJobhuntApplications, useUpdateJobhuntApplication,
  type CareerApplication,
} from '@workspace/api-client-react';
import { PHASES, STATUS_LABELS, dateFor } from '../../../adhyayaan/src/components/jobhunt/format';
import { DeadlineChip, EmptyNotice, LoadingRows, PageFrame, SectionTitle } from '../../src/components/jobhunt/UI';
import { FilterSelect } from '../../src/components/explore/Filters';
import { errMsg } from '../../src/shared';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { ErrorPanel } from '../../src/ui/bits';
import { T } from '../../src/ui/Text';

// Port of JobHuntApplications (pages/jobhunt.tsx): the four phase columns stack at phone width.

const STATUSES = ['interested', 'planning', 'started', 'applied', 'admit_card_available', 'exam_completed', 'result_awaited', 'shortlisted', 'selected', 'not_selected', 'withdrawn'] as const;
const STATUS_OPTIONS = STATUSES.map((k) => ({ k, l: STATUS_LABELS[k] }));

export default function JobHuntApplications() {
  const query = useListJobhuntApplications({ query: { queryKey: getListJobhuntApplicationsQueryKey() } });
  const client = useQueryClient();
  const update = useUpdateJobhuntApplication();
  const remove = useDeleteJobhuntApplication();
  const [pending, setPending] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => Promise.all([getListJobhuntApplicationsQueryKey(), getGetJobhuntInsightsQueryKey()].map((queryKey) => client.invalidateQueries({ queryKey })));
  const change = async (app: CareerApplication, status: string) => {
    if (status === app.status) return;
    setPending(app.id);
    try { await update.mutateAsync({ id: app.id, data: { status: status as CareerApplication['status'] } }); await refresh(); }
    catch (e) { Alert.alert('Could not update status', errMsg(e)); }
    finally { setPending(''); }
  };
  const drop = (app: CareerApplication) => Alert.alert('Remove from tracker?', `Remove "${app.job.title}" from your tracker?`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      setPending(app.id);
      try { await remove.mutateAsync({ id: app.id }); await refresh(); }
      catch (e) { Alert.alert('Could not remove item', errMsg(e)); }
      finally { setPending(''); }
    } },
  ]);
  const apps = query.data?.applications ?? [];

  return (
    <PageFrame onRefresh={() => query.refetch()} refreshing={query.isRefetching}>
      <SectionTitle kicker="JobHunt · Tracker" title="Application tracker" sub="Move each application along as you go. These are your own updates, not news from the recruiting authority." />
      {query.isLoading ? <LoadingRows /> : query.error ? <ErrorPanel error={query.error} onRetry={() => query.refetch()} /> : apps.length ? PHASES.map((phase) => {
        const items = apps.filter((app) => (phase.statuses as readonly string[]).includes(app.status));
        return (
          <View key={phase.id} style={s.phase}>
            <View style={s.phaseHead}><T variant="label" accessibilityRole="header" style={s.flex}>{phase.label}</T><T style={s.count}>{items.length}</T></View>
            {items.length ? items.map((app) => (
              <View key={app.id} style={s.card}>
                <View style={s.cardHead}>
                  <View style={s.flex}>
                    <T numberOfLines={1} style={s.authority}>{app.job.authority}</T>
                    <Pressable accessibilityRole="link" onPress={() => router.push(`/jobhunt/jobs/${app.job.id}` as Href)}><T numberOfLines={3} style={s.title}>{app.job.title}</T></Pressable>
                  </View>
                  <Button variant="ghost" size="icon" icon={Trash2} label={`Remove ${app.job.title} from tracker`} onPress={() => drop(app)} disabled={pending === app.id} />
                </View>
                <DeadlineChip date={app.job.closeDate} lifecycle={app.job.lifecycle} />
                {editing === app.id ? <EditForm app={app} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} /> : <>
                  <FilterSelect value={app.status} onChange={(v) => change(app, v)} options={STATUS_OPTIONS} label={`Status for ${app.job.title}`} prefix="Status" />
                  {app.applicationDate || app.referenceNumber || app.notes ? (
                    <View style={s.details}>
                      {app.applicationDate ? <T variant="small" style={s.fg}>Applied {dateFor(app.applicationDate)}</T> : null}
                      {app.referenceNumber ? <T variant="small" style={s.fg}>Ref. {app.referenceNumber}</T> : null}
                      {app.notes ? <T variant="small" numberOfLines={3}>{app.notes}</T> : null}
                    </View>
                  ) : null}
                  <Button variant="ghost" size="sm" onPress={() => setEditing(app.id)} style={s.start}>{app.applicationDate || app.referenceNumber || app.notes ? 'Edit details' : 'Add date, reference or notes'}</Button>
                </>}
              </View>
            )) : <T variant="small" style={s.none}>Nothing here yet. Change an application's status to move it here.</T>}
          </View>
        );
      }) : <EmptyNotice title="Nothing to track yet" body="Open a notice and choose “Track application”. You can then record your dates, reference number and progress." href="/jobhunt/saved" action="Open saved notices" />}
    </PageFrame>
  );
}

// shortcut: the date is typed as YYYY-MM-DD (no picker module in the app yet); add a picker with the next native rebuild.
function EditForm({ app, onClose, onSaved }: { app: CareerApplication; onClose: () => void; onSaved: () => void }) {
  const update = useUpdateJobhuntApplication();
  const [date, setDate] = useState(app.applicationDate || '');
  const [ref, setRef] = useState(app.referenceNumber || '');
  const [notes, setNotes] = useState(app.notes);
  const badDate = !!date && !/^\d{4}-\d{2}-\d{2}$/.test(date);
  const save = async () => {
    try { await update.mutateAsync({ id: app.id, data: { applicationDate: date || null, referenceNumber: ref.trim() || null, notes } }); onSaved(); }
    catch (e) { Alert.alert('Could not save details', errMsg(e)); }
  };
  return (
    <View style={s.form}>
      <T style={s.label}>Application date (YYYY-MM-DD)</T>
      <TextInput value={date} onChangeText={setDate} placeholder="2026-12-31" placeholderTextColor={colors.mutedForeground} keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="Application date" style={s.input} />
      {badDate ? <T style={s.error}>Write the date as year-month-day, for example 2026-12-31.</T> : null}
      <T style={s.label}>Reference number</T>
      <TextInput value={ref} onChangeText={setRef} accessibilityLabel="Reference number" style={s.input} />
      <T style={s.label}>Notes</T>
      <TextInput value={notes} onChangeText={setNotes} multiline accessibilityLabel="Notes" style={[s.input, s.area]} />
      <View style={s.row}>
        <Button size="sm" onPress={save} disabled={update.isPending || badDate}>{update.isPending ? 'Saving…' : 'Save'}</Button>
        <Button size="sm" variant="outline" onPress={onClose}>Cancel</Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', gap: space.sm },
  fg: { color: colors.foreground },
  start: { alignSelf: 'flex-start' },
  phase: { borderRadius: radius.card, backgroundColor: '#efe9df80', padding: 10, gap: 10 },
  phaseHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 2 },
  count: { borderRadius: radius.full, backgroundColor: colors.card, paddingHorizontal: 8, fontSize: 12, color: colors.mutedForeground, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  authority: { fontSize: 12, fontFamily: fonts.bold, color: colors.accent },
  title: { marginTop: 2, fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.primary },
  details: { borderRadius: radius.md, backgroundColor: colors.secondary, padding: space.sm, gap: 2 },
  none: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.lg, textAlign: 'center' },
  form: { gap: 6, marginTop: space.xs },
  label: { fontSize: 12, fontFamily: fonts.bold, color: colors.mutedForeground },
  input: { minHeight: 40, borderWidth: 1, borderColor: colors.input, borderRadius: radius.sm, paddingHorizontal: space.md, fontSize: 14, fontFamily: fonts.regular, color: colors.foreground, backgroundColor: colors.white },
  area: { minHeight: 80, paddingTop: space.sm, textAlignVertical: 'top' },
  error: { fontSize: 12, color: colors.destructive },
});
