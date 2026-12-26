import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Lightbulb, Plus, Sparkles } from 'lucide-react-native';
import { useCreateLog, type Enrollment } from '@workspace/api-client-react';
import { colors, fonts, touch } from '../../theme';
import { T } from '../../ui/Text';
import { FilterSelect } from '../explore/Filters';
import { errMsg, localToday, LOGBOOK_MOVES, logContext, shiftDay } from '../../shared';
import { Coach } from '../app/Coach';

// Port of LogbookEntryForm (components/logbook/entry-form.tsx): same fields, rules and API call.
// The draft is cleared only after the server saved the entry.
// shortcut: the web's native date input is a ‹ date › stepper here (no picker module in the app yet).

type Field = 'enrollmentId' | 'hours' | 'activity' | 'learning';
const LINE = '#E2DFD5';

const dayLabel = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function LogbookEntryForm({ enrollments }: { enrollments: Enrollment[] }) {
  const create = useCreateLog();
  const qc = useQueryClient();
  const today = localToday();
  const [f, setF] = useState({ enrollmentId: '', date: today, hours: '2', activity: '', learning: '' });
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [coach, setCoach] = useState(false);
  useEffect(() => { if (!saved) return; const t = setTimeout(() => setSaved(false), 2400); return () => clearTimeout(t); }, [saved]);

  const set = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    if (k in errs) setErrs((p) => ({ ...p, [k]: undefined }));
  };

  const submit = async () => {
    if (busy || create.isPending) return;
    const h = Number(f.hours);
    const enrollmentId = f.enrollmentId || enrollments[0]?.id || '';
    const next: Partial<Record<Field, string>> = {};
    if (!enrollmentId) next.enrollmentId = 'Choose a pathway.';
    if (!(h >= 0.25 && h <= 12)) next.hours = 'Hours must be between 0.25 and 12 for a day.';
    if (f.activity.trim().length < 5) next.activity = 'Describe the activity in at least 5 characters.';
    if (f.learning.trim().length < 5) next.learning = 'Describe what you learned in at least 5 characters.';
    setErrs(next);
    setErr(null);
    setSaved(false);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await create.mutateAsync({ data: { enrollmentId, date: f.date, hours: h, activity: f.activity.trim(), learning: f.learning.trim() } });
      await qc.invalidateQueries();
      setF((p) => ({ ...p, activity: '', learning: '' }));
      setSaved(true);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const eid = f.enrollmentId || enrollments[0].id;
  const pending = busy || create.isPending;
  const pe = enrollments.find((e) => e.id === eid);

  return (
    <View style={{ gap: 14 }}>
    <View style={s.card}>
      <T variant="h2">Write an entry</T>
      <T style={s.hint}>Each entry counts toward the pathway's hours.</T>

      <View style={s.field}>
        <T style={s.label}>Learning pathway</T>
        {/* prefix keeps the pill untinted: every pathway is a normal choice, not an active filter */}
        <FilterSelect value={eid} onChange={(v) => set('enrollmentId', v)} label="Learning pathway" prefix=" "
          options={enrollments.map((e) => ({ k: e.id, l: `${e.course.title} · ${e.hours}h` }))} style={s.full} />
        <FieldError msg={errs.enrollmentId} />
      </View>

      <View style={s.field}>
        <T style={s.label}>Date</T>
        <View style={s.stepper}>
          <Pressable onPress={() => set('date', shiftDay(f.date, -1))} accessibilityRole="button" accessibilityLabel="Previous day" style={s.stepBtn}>
            <ChevronLeft size={18} color={colors.primary} />
          </Pressable>
          <T style={s.dateText} accessibilityLiveRegion="polite">{f.date === today ? `Today · ${dayLabel(f.date)}` : dayLabel(f.date)}</T>
          <Pressable onPress={() => set('date', shiftDay(f.date, 1))} disabled={f.date >= today} accessibilityRole="button" accessibilityLabel="Next day"
            style={[s.stepBtn, f.date >= today && { opacity: 0.35 }]}>
            <ChevronRight size={18} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <View style={s.field}>
        <T style={s.label}>Hours</T>
        <TextInput value={f.hours} onChangeText={(v) => set('hours', v)} keyboardType="decimal-pad" accessibilityLabel="Hours"
          style={[s.input, !!errs.hours && s.invalid]} />
        <FieldError msg={errs.hours} />
      </View>

      <View style={s.field}>
        <T style={s.label}>What did you do?</T>
        <TextInput value={f.activity} onChangeText={(v) => set('activity', v)} multiline maxLength={2000} accessibilityLabel="What did you do?"
          placeholder="Describe the practical work you completed..." placeholderTextColor={colors.mutedForeground} textAlignVertical="top"
          style={[s.input, s.area, !!errs.activity && s.invalid]} />
        <FieldError msg={errs.activity} />
      </View>

      <View style={[s.field, s.learnBox]}>
        <View style={s.learnLabel}><Lightbulb size={16} color="#2C6B5D" /><T style={[s.label, { color: '#2C6B5D' }]}>What did you learn?</T></View>
        <TextInput value={f.learning} onChangeText={(v) => set('learning', v)} multiline maxLength={3000} accessibilityLabel="What did you learn?"
          placeholder="What did this experience teach you?" placeholderTextColor={colors.mutedForeground} textAlignVertical="top"
          style={[s.input, s.area, { borderColor: '#CFE0D6' }, !!errs.learning && s.invalid]} />
        <FieldError msg={errs.learning} />
      </View>

      {err ? <T style={s.formError} accessibilityRole="alert">{err}</T> : null}
      <Pressable onPress={submit} disabled={pending} accessibilityRole="button" accessibilityState={{ busy: pending }} style={({ pressed }) => [s.add, pressed && { opacity: 0.9 }]}>
        {pending ? <><ActivityIndicator color="#fff" size="small" /><T style={s.addText}>Saving entry…</T></>
          : saved ? <><Check size={18} color="#fff" strokeWidth={2.6} /><T style={s.addText}>Entry recorded</T></>
          : <><Plus size={18} color="#fff" /><T style={s.addText}>Add entry</T></>}
      </Pressable>
      <View style={s.reflectRow}>
        <Pressable onPress={() => setCoach((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: coach }} style={[s.reflect, coach && s.reflectOn]}>
          <Sparkles size={16} color={coach ? '#fff' : '#2C6B5D'} />
          <T style={[s.reflectText, coach && { color: '#fff' }]}>{coach ? 'Hide coach' : 'Reflect on this entry'}</T>
        </Pressable>
      </View>
    </View>
    {coach ? (
      <Coach contextKey={`log:${eid}`} contextLabel={`Logbook · ${pe?.course.title ?? 'Pathway'}`} courseId={pe?.course.id} tool="review" moves={LOGBOOK_MOVES}
        getContext={() => logContext({ courseTitle: pe?.course.title, hours: pe?.hours, loggedHours: pe?.loggedHours, date: f.date, entryHours: f.hours, activity: f.activity, learning: f.learning })}
        intro="Reads the draft above as it is right now. It will not save or write entries for you." onClose={() => setCoach(false)} />
    ) : null}
    </View>
  );
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <T style={s.error}>{msg}</T> : null;
}

const s = StyleSheet.create({
  reflectRow: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: LINE, paddingTop: 14 },
  reflect: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#34796A59', backgroundColor: '#EDF4EF' },
  reflectOn: { backgroundColor: '#34796A', borderColor: '#34796A' },
  reflectText: { fontFamily: fonts.bold, fontSize: 14, color: '#2C6B5D' },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 18, gap: 14 },
  hint: { fontSize: 13, lineHeight: 18, color: '#777487', marginTop: -10 },
  field: { gap: 6 },
  label: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.primary },
  full: { alignSelf: 'stretch', justifyContent: 'space-between', borderColor: LINE },
  stepper: { minHeight: touch, flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: LINE },
  stepBtn: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center' },
  dateText: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  input: { minHeight: touch, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: '#fff', paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.foreground },
  area: { minHeight: 104, paddingTop: 10, lineHeight: 22 },
  invalid: { borderColor: 'rgba(199,35,46,0.7)' },
  learnBox: { backgroundColor: '#EDF4EF', borderRadius: 12, padding: 12 },
  learnLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  error: { fontSize: 13, color: colors.destructive },
  formError: { fontSize: 14, color: colors.destructive, backgroundColor: 'rgba(199,35,46,0.1)', borderRadius: 8, padding: 10, overflow: 'hidden' },
  add: { height: 48, borderRadius: 10, backgroundColor: '#20245E', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { fontFamily: fonts.bold, fontSize: 15, color: '#fff' },
});
