import { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CircleAlert, GraduationCap, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import {
  getGetJobhuntProfileQueryKey, getListJobhuntJobsQueryKey, useCreateJobhuntQualification, useDeleteJobhuntQualification, useUpdateJobhuntQualification,
  type CareerProfile, type CareerQualification, type CareerQualificationLevel, type CareerQualificationStatus,
} from '@workspace/api-client-react';
import { LEVEL_ORDER, LEVELS, STATUSES } from '../../../../adhyayaan/src/lib/jobhunt-options';
import {
  LEVEL_PICK_ORDER, THIS_YEAR, fmtDate, qualificationErrors, qualificationPayload, qualificationValues, type QualificationValues,
} from '../../../../adhyayaan/src/lib/jobhunt-profile';
import { FilterSelect } from '../explore/Filters';
import { Chip, Field, Group, Input, StepCard, SubjectInput } from './ProfileParts';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { KeyboardScroll } from '../../ui/KeyboardScroll';
import { T } from '../../ui/Text';

// Step 3 of the career profile (QualificationsStep and QualificationDialog in pages/jobhunt-profile.tsx).

const STATUS_TONE: Record<CareerQualificationStatus, [string, string]> = {
  completed: ['#e4f2f1', colors.ledger],
  pursuing: ['#202b6f1a', colors.primary],
  awaiting_results: ['#e8b04a26', colors.foreground],
  discontinued: [colors.secondary, colors.mutedForeground],
};
const LEVEL_OPTIONS = LEVEL_PICK_ORDER.map((l) => ({ k: l, l: LEVELS[l].label }));

export function QualificationsStep({ profile, onBack, onDone }: { profile: CareerProfile; onBack: () => void; onDone: () => void }) {
  const [editing, setEditing] = useState<CareerQualification | 'new' | null>(null);
  const qc = useQueryClient();
  const remove = useDeleteJobhuntQualification();
  const list = useMemo(() => [...profile.qualifications].sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)), [profile.qualifications]);
  const hasLevel = (levels: CareerQualificationLevel[]) => profile.qualifications.some((q) => levels.includes(q.level));
  const suggestions = [!hasLevel(['class10']) && 'Class 10', !hasLevel(['class12', 'iti', 'diploma']) && 'Class 12'].filter(Boolean) as string[];

  const confirmRemove = (q: CareerQualification) => Alert.alert(`Remove “${q.title}”?`, 'Notices that need this qualification will no longer match your profile. You can add it again later.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      try {
        await remove.mutateAsync({ id: q.id });
        await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      } catch (e) { Alert.alert('Could not remove the qualification', errMsg(e)); }
    } },
  ]);

  return (
    <StepCard title="Qualifications" icon={GraduationCap}
      sub="Add every qualification you have, with its subject or specialisation: many posts need a degree in a particular subject. A higher degree counts as proof of the lower ones it needs (a master's shows a bachelor's)."
      footer={<View style={s.foot}>
        <Button variant="ghost" icon={ArrowLeft} onPress={onBack}>Back</Button>
        <Button onPress={onDone}>Continue</Button>
      </View>}>
      {list.length ? <View style={s.list}>{list.map((q) => <QualificationCard key={q.id} q={q} onEdit={() => setEditing(q)} onRemove={() => confirmRemove(q)} />)}</View> : (
        <View style={s.none}>
          <GraduationCap size={32} color={colors.accent} />
          <T variant="label" style={{ color: colors.primary }}>No qualifications yet</T>
          <T variant="small" style={s.center}>Start with your current course, then add Class 12 and Class 10.</T>
        </View>
      )}
      {suggestions.length && list.length ? <View style={s.note}><CircleAlert size={16} color={colors.accent} /><T variant="small" style={s.flex}>Not added yet: {suggestions.join(' and ')}.</T></View> : null}
      <Button variant={list.length ? 'outline' : 'default'} icon={Plus} onPress={() => setEditing('new')} disabled={profile.qualifications.length >= 12}>Add a qualification</Button>
      {profile.categories.length ? (
        <View style={s.cats}>
          <T variant="label" style={{ color: colors.primary }}>Notice categories you can look at</T>
          <View style={s.chips}>{profile.categories.map((c) => <T key={c.code} style={s.cat}>{c.code} · {c.title}</T>)}</View>
        </View>
      ) : null}
      {editing ? <QualificationForm qualification={editing === 'new' ? null : editing} existing={profile.qualifications} onClose={() => setEditing(null)} /> : null}
    </StepCard>
  );
}

function QualificationCard({ q, onEdit, onRemove }: { q: CareerQualification; onEdit: () => void; onRemove: () => void }) {
  const marks = q.percentage != null ? `${q.percentage}%` : q.cgpa != null ? `CGPA ${q.cgpa}${q.cgpaScale ? ` / ${q.cgpaScale}` : ''}` : null;
  const when = q.status === 'completed' ? (q.passingYear ? `Passed ${q.passingYear}` : null)
    : q.status === 'pursuing' ? (q.expectedCompletionDate ? `Expected ${fmtDate(q.expectedCompletionDate)}` : null)
    : q.status === 'awaiting_results' ? (q.passingYear ? `Exam ${q.passingYear}` : null) : null;
  const [bg, fg] = STATUS_TONE[q.status];
  const facts = [when, marks, q.stream, q.recognized === null ? 'Recognition not confirmed' : null].filter(Boolean).join(' · ');
  return (
    <View style={s.qcard}>
      <View style={s.chips}>
        <T style={[s.tag, { backgroundColor: colors.secondary, color: colors.primary }]}>{LEVELS[q.level].label}</T>
        <T style={[s.tag, { backgroundColor: bg, color: fg }]}>{STATUSES[q.status].label}</T>
        {q.recognized === false ? <T style={[s.tag, { backgroundColor: '#dc26261a', color: colors.destructive }]}>Not recognised</T> : null}
      </View>
      <T variant="label">{q.title}{q.specialisation ? <T variant="muted"> · {q.specialisation}</T> : null}</T>
      <T variant="small">{[q.institution, q.boardUniversity].filter(Boolean).join(' · ') || 'Institution not added'}</T>
      {facts ? <T style={s.tiny}>{facts}</T> : null}
      {q.subjects.length ? <View style={s.chips}>{q.subjects.map((x) => <T key={x} style={s.subject}>{x}</T>)}</View> : null}
      <View style={s.row}>
        <Button variant="outline" icon={Pencil} onPress={onEdit} style={s.flex}>Edit</Button>
        <Button variant="ghost" size="icon" icon={Trash2} label={`Remove ${q.title}`} onPress={onRemove} />
      </View>
    </View>
  );
}

// shortcut: dates are typed as YYYY-MM-DD (no picker module in the app yet); add a picker with the next native rebuild.
function QualificationForm({ qualification, existing, onClose }: { qualification: CareerQualification | null; existing: CareerQualification[]; onClose: () => void }) {
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const create = useCreateJobhuntQualification();
  const update = useUpdateJobhuntQualification();
  const [v, setV] = useState<QualificationValues>(() => qualificationValues(qualification));
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState('');
  const [footHeight, setFootHeight] = useState(0);
  const set = <K extends keyof QualificationValues>(k: K, value: QualificationValues[K]) => setV((c) => ({ ...c, [k]: value }));
  const errors = qualificationErrors(v, existing, qualification?.id);
  const err = (k: keyof QualificationValues) => (tried ? errors[k] : undefined);
  const info = LEVELS[v.level];
  const pending = create.isPending || update.isPending;
  const school = v.level === 'class10' || v.level === 'class12' || v.level === 'below_class10';

  const submit = async () => {
    setTried(true);
    setServerError('');
    if (Object.keys(errors).length) return;
    const data = qualificationPayload(v);
    try {
      if (qualification) await update.mutateAsync({ id: qualification.id, data });
      else await create.mutateAsync({ data });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJobhuntProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListJobhuntJobsQueryKey() })]);
      onClose();
    } catch (e) { setServerError(errMsg(e)); }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => { if (!pending) onClose(); }}>
      <View style={[s.modal, { paddingTop: insets.top }]}>
        <View style={s.modalHead}>
          <View style={s.flex}><T variant="h3" accessibilityRole="header">{qualification ? 'Edit qualification' : 'Add a qualification'}</T><T variant="small">Write it as it appears on your certificate or marksheet.</T></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} disabled={pending} hitSlop={8} style={s.close}><X size={22} color={colors.foreground} /></Pressable>
        </View>
        {/* The Save bar rides on the keyboard, so a focused field is kept above the bar, not just the keyboard. */}
        <KeyboardScroll contentContainerStyle={s.modalBody} above={footHeight}>
          <T variant="label" style={{ color: colors.primary }}>The qualification</T>
          <Field label="Level" hint={info.hint}>
            <FilterSelect value={v.level} onChange={(x) => set('level', x as CareerQualificationLevel)} options={LEVEL_OPTIONS} label="Level" prefix="Level" />
          </Field>
          <Field label="Name" error={err('title')}>
            <Input value={v.title} onChangeText={(x) => set('title', x)} placeholder={info.examples[0] ? `For example, ${info.examples[0]}` : ''} accessibilityLabel="Name" invalid={!!err('title')} />
            {info.examples.length ? <View style={s.chips}>{info.examples.map((e) => <Pressable key={e} accessibilityRole="button" onPress={() => set('title', e)} style={s.example}><T style={s.exampleText}>{e}</T></Pressable>)}</View> : null}
          </Field>
          <Field label={info.hasBoard === 'board' ? 'Board' : info.hasBoard === 'university' ? 'University' : 'Awarding body'} optional error={err('boardUniversity')}>
            <Input value={v.boardUniversity} onChangeText={(x) => set('boardUniversity', x)} placeholder={info.hasBoard === 'board' ? 'For example, WBBSE or WBCHSE' : info.hasBoard === 'university' ? 'For example, University of Calcutta' : ''} accessibilityLabel="Board or university" />
          </Field>
          <Field label={school ? 'School' : 'College or institute'} optional error={err('institution')}>
            <Input value={v.institution} onChangeText={(x) => set('institution', x)} accessibilityLabel={school ? 'School' : 'College or institute'} />
          </Field>
          {v.level !== 'class10' && v.level !== 'below_class10' ? <>
            <Field label="Stream" optional error={err('stream')}><Input value={v.stream} onChangeText={(x) => set('stream', x)} placeholder="Arts, Science, Commerce…" accessibilityLabel="Stream" /></Field>
            <Field label="Main subject or specialisation" optional error={err('specialisation')}><Input value={v.specialisation} onChangeText={(x) => set('specialisation', x)} placeholder="For example, History (Honours)" accessibilityLabel="Main subject or specialisation" /></Field>
          </> : null}

          <T variant="label" style={{ color: colors.primary }}>Where you are with it</T>
          {(Object.keys(STATUSES) as CareerQualificationStatus[]).map((st) => (
            <Pressable key={st} accessibilityRole="radio" accessibilityState={{ selected: v.status === st }} onPress={() => set('status', st)} style={[s.radio, v.status === st && s.radioOn]}>
              <View style={[s.dot, v.status === st && s.dotOn]}>{v.status === st ? <View style={s.dotInner} /> : null}</View>
              <View style={s.flex}><T variant="label">{STATUSES[st].label}</T><T style={s.tiny}>{STATUSES[st].hint}</T></View>
            </Pressable>
          ))}
          {v.status === 'completed' || v.status === 'awaiting_results' ? (
            <Field label={v.status === 'completed' ? 'Year you passed' : 'Year of the final exam'} optional={v.status === 'awaiting_results'} error={err('passingYear')}>
              <Input value={v.passingYear} onChangeText={(x) => set('passingYear', x.trim())} keyboardType="number-pad" maxLength={4} placeholder={`For example, ${THIS_YEAR - 1}`} accessibilityLabel="Year" invalid={!!err('passingYear')} />
            </Field>
          ) : null}
          {v.status === 'pursuing' || v.status === 'awaiting_results' ? (
            <Field label={`${v.status === 'pursuing' ? 'Expected to finish' : 'Result expected by'} (YYYY-MM-DD)`} optional={v.status === 'awaiting_results'} error={err('expectedCompletionDate')}
              hint="Some notices accept final-year students who finish before a set date.">
              <Input value={v.expectedCompletionDate} onChangeText={(x) => set('expectedCompletionDate', x.trim())} keyboardType="numbers-and-punctuation" maxLength={10} placeholder="2027-06-30" accessibilityLabel="Date" invalid={!!err('expectedCompletionDate')} />
            </Field>
          ) : null}

          {v.status !== 'discontinued' ? <>
            <T variant="label" style={{ color: colors.primary }}>Marks <T variant="small">(optional, but some notices set a minimum)</T></T>
            <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel="How your marks are given">
              {([['percentage', 'Percentage'], ['cgpa', 'CGPA'], ['none', 'Not known']] as const).map(([k, l]) => (
                <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: v.marksType === k }} onPress={() => set('marksType', k)} style={[s.segItem, v.marksType === k && s.segOn]}>
                  <T style={[s.segText, v.marksType === k && { color: colors.primary }]}>{l}</T>
                </Pressable>
              ))}
            </View>
            {v.marksType === 'percentage' ? <Field label="Percentage" error={err('percentage')}><Input value={v.percentage} onChangeText={(x) => set('percentage', x)} keyboardType="decimal-pad" accessibilityLabel="Percentage" invalid={!!err('percentage')} /></Field> : null}
            {v.marksType === 'cgpa' ? <View style={s.row}>
              <View style={s.flex}><Field label="CGPA" error={err('cgpa')}><Input value={v.cgpa} onChangeText={(x) => set('cgpa', x)} keyboardType="decimal-pad" accessibilityLabel="CGPA" invalid={!!err('cgpa')} /></Field></View>
              <View style={s.flex}><Field label="Out of" error={err('cgpaScale')}><Input value={v.cgpaScale} onChangeText={(x) => set('cgpaScale', x)} keyboardType="decimal-pad" accessibilityLabel="CGPA scale" invalid={!!err('cgpaScale')} /></Field></View>
            </View> : null}
          </> : null}

          <Field label="Subjects" optional hint="Some posts ask for particular subjects, such as Mathematics in Class 12." error={err('subjects')}>
            <SubjectInput value={v.subjects} onChange={(x) => set('subjects', x)} />
          </Field>

          <Group title="Is it from a recognised board, university or institute?" hint="Your own answer, not a document check. Government notices accept only recognised qualifications.">
            {([['yes', 'Yes'], ['unsure', 'I am not sure'], ['no', 'No']] as const).map(([k, l]) => <Chip key={k} pressed={v.recognized === k} onPress={() => set('recognized', k)}>{l}</Chip>)}
          </Group>
        </KeyboardScroll>
        <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }} style={s.footWrap}>
          <View onLayout={(e) => setFootHeight(e.nativeEvent.layout.height - insets.bottom)} style={[s.modalFoot, { paddingBottom: space.md + insets.bottom }]}>
            {serverError ? <View style={s.note}><CircleAlert size={16} color={colors.destructive} /><T style={[s.flex, { color: colors.destructive }]}>{serverError}</T></View> : null}
            {tried && Object.keys(errors).length ? <T style={{ color: colors.destructive, fontSize: 13 }}>Check the fields marked above.</T> : null}
            <View style={s.foot}>
              <Button variant="ghost" onPress={onClose} disabled={pending}>Cancel</Button>
              <Button onPress={submit} loading={pending} icon={qualification ? undefined : ArrowRight}>{pending ? 'Saving…' : qualification ? 'Save changes' : 'Add qualification'}</Button>
            </View>
          </View>
        </KeyboardStickyView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  center: { textAlign: 'center' },
  tiny: { fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  foot: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  list: { gap: space.md },
  none: { alignItems: 'center', gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.lg, backgroundColor: '#efe9df66', padding: space.xl },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  cats: { gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.secondary, padding: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cat: { borderRadius: radius.full, borderWidth: 1, borderColor: '#202b6f26', backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 4, fontSize: 12, fontFamily: fonts.bold, color: colors.primary, overflow: 'hidden' },
  qcard: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: 6 },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11, fontFamily: fonts.bold, overflow: 'hidden' },
  subject: { borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 8, paddingVertical: 2, fontSize: 11 },
  modal: { flex: 1, backgroundColor: colors.background },
  modalHead: { flexDirection: 'row', gap: space.md, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalBody: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  footWrap: { backgroundColor: colors.background },
  modalFoot: { gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#efe9df4d', paddingHorizontal: space.lg, paddingTop: space.md },
  example: { borderRadius: radius.full, backgroundColor: colors.secondary, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
  exampleText: { fontSize: 12, color: colors.foreground },
  radio: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: 56, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.md },
  radioOn: { borderColor: colors.primary, backgroundColor: '#202b6f0d' },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.input, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  dotOn: { borderColor: colors.primary },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  seg: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: '#efe9df80', padding: 4 },
  segItem: { minHeight: 36, paddingHorizontal: 12, borderRadius: radius.sm, justifyContent: 'center' },
  segOn: { backgroundColor: colors.card },
  segText: { fontSize: 14, color: colors.mutedForeground, fontFamily: fonts.bold },
});
