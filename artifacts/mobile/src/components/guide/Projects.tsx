import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpRight, Check, ChevronDown, Pencil, RefreshCw, Sparkles, X } from 'lucide-react-native';
import {
  getListGuideProjectsQueryKey, useRetryGuideProjectEvaluation, useUpdateGuideProjectAssignment,
  type GuideProjectAssignment, type GuideProjectSubmission, type ProjectAiEvaluation, type ProjectLearnerOption,
} from '@workspace/api-client-react';
import { errMsg } from '../../shared';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Input';
import { KeyboardScroll } from '../../ui/KeyboardScroll';
import { T } from '../../ui/Text';
import { fmtDay } from './data';
import { dateForInput, deadlineIso, validDateKey } from './dates';
import { PickerField } from '../../ui/PickerField';
import { CheckRow, FileLink, Pill } from './Parts';

// The pieces of artifacts/adhyayaan/src/pages/guide-projects.tsx.

function Collapse({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.collapse}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.collapseHead}>
        <T style={[s.flex, s.collapseTitle]}>{title}</T>
        <ChevronDown size={16} color={colors.primary} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? <View style={s.gap}>{children}</View> : null}
    </View>
  );
}

const H = ({ children, color = colors.mutedForeground }: { children: string; color?: string }) => <T style={[s.h5, { color }]}>{children.toUpperCase()}</T>;

export function EvaluationPanel({ evaluation }: { evaluation: ProjectAiEvaluation | null | undefined }) {
  if (!evaluation) return null;
  return (
    <View style={s.eval}>
      <View style={s.between}>
        <View style={s.row}><Sparkles size={16} color={colors.accent} /><T style={s.evalTitle}>AI review draft</T></View>
        <Pill text={evaluation.overallScore === null ? 'Not enough evidence to score' : `Suggested score ${evaluation.overallScore}/100`} bg={colors.white} fg={colors.mutedForeground} />
      </View>
      <T numberOfLines={3} style={s.body}>{evaluation.summary}</T>
      <Collapse title="Open full review and rubric evidence">
        <T style={s.body}>{evaluation.summary}</T>
        {evaluation.criteria.length ? <H>Rubric evidence</H> : null}
        {evaluation.criteria.map((c, i) => (
          <View key={`${c.criterion}-${i}`} style={s.criterion}>
            <View style={s.between}><T style={[s.flex, s.bold]}>{c.criterion}</T><T style={s.score}>{c.score}/{c.maxScore}</T></View>
            <T variant="small">{c.feedback}</T>
            {c.evidence ? <T variant="small" style={s.tiny}>Evidence: {c.evidence}</T> : null}
          </View>
        ))}
        {evaluation.strengths.length ? <View style={s.criterion}><H color="#166534">What is working</H>{evaluation.strengths.map((t, i) => <View key={i} style={s.li}><Check size={16} color="#15803d" /><T style={[s.flex, s.body]}>{t}</T></View>)}</View> : null}
        {evaluation.improvements.length ? <View style={s.criterion}><H color={colors.primary}>Suggested improvements</H>{evaluation.improvements.map((t, i) => <View key={i} style={s.li}><T style={s.body}>•</T><T style={[s.flex, s.body]}>{t}</T></View>)}</View> : null}
        {evaluation.guideQuestions.length ? <View style={s.gap}><H>Questions for your conversation</H>{evaluation.guideQuestions.map((t, i) => <View key={i} style={s.li}><T style={s.body}>{i + 1}.</T><T style={[s.flex, s.body]}>{t}</T></View>)}</View> : null}
        {evaluation.limitations.length ? <View style={s.limits}><T style={s.limitsText}>Review limits: {evaluation.limitations.join(' ')}</T></View> : null}
      </Collapse>
    </View>
  );
}

export function LearnerSubmission({ target }: { target: GuideProjectAssignment['targets'][number] }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const retry = useRetryGuideProjectEvaluation();
  const qc = useQueryClient();
  const sub = target.latestSubmission as GuideProjectSubmission | null;
  const again = async () => {
    if (!sub) return;
    setNote('');
    try {
      await retry.mutateAsync({ submissionId: sub.id });
      await qc.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      setNote('Evaluation started. The AI review will appear here when it is ready.');
    } catch (e) { setNote(`Could not start evaluation: ${errMsg(e)}`); }
  };
  const status = !sub ? <Pill text="Not submitted" bg={colors.secondary} fg={colors.mutedForeground} />
    : sub.evaluationStatus === 'pending' ? <View style={[s.status, { backgroundColor: '#eff6ff' }]}><ActivityIndicator size="small" color="#1e40af" /><T style={[s.statusText, { color: '#1e40af' }]}>Reviewing</T></View>
      : sub.evaluationStatus === 'failed' ? <View style={[s.status, { backgroundColor: '#fffbeb' }]}><AlertTriangle size={14} color="#78350f" /><T style={[s.statusText, { color: '#78350f' }]}>Needs retry</T></View>
        : <Pill text="AI review ready" bg="#ecfdf5" fg="#064e3b" />;
  return (
    <View style={s.target}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={target.learnerName} style={s.targetHead}>
        <View style={s.flex}>
          <T numberOfLines={1} style={s.name}>{target.learnerName}</T>
          <T numberOfLines={1} variant="small" style={s.tiny}>{target.learnerEmail}</T>
        </View>
        {status}
        <ChevronDown size={16} color={colors.mutedForeground} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? (
        <View style={s.targetBody}>
          {!sub ? <T variant="small">No project files have been submitted yet. Assigned {fmtDay(target.assignedAt)}.</T> : (
            <>
              <T variant="small" style={s.tiny}>Submitted {fmtDay(sub.submittedAt)} · Version {sub.version}</T>
              {sub.reflection ? <T style={s.body}>{sub.reflection}</T> : null}
              {sub.projectUrl ? <Pressable onPress={() => void Linking.openURL(sub.projectUrl!)} accessibilityRole="link" style={s.row}><T style={s.link}>Project link</T><ArrowUpRight size={16} color={colors.primary} /></Pressable> : null}
              {sub.files.map((f) => <FileLink key={f.id} id={f.id} url={f.downloadUrl} name={f.fileName} size={f.size} archive={f.isArchive} />)}
              {sub.evaluationStatus === 'failed' ? (
                <View style={s.failed}>
                  <T style={[s.limitsText, s.flex]}>The AI could not complete its review. The original files are saved.</T>
                  <Button size="sm" variant="outline" icon={RefreshCw} loading={retry.isPending} onPress={again}>Try again</Button>
                </View>
              ) : null}
              {note ? <T variant="small" accessibilityLiveRegion="polite">{note}</T> : null}
              {sub.evaluationStatus === 'ready' ? <EvaluationPanel evaluation={sub.evaluation} /> : null}
              <View style={s.li}><AlertTriangle size={14} color={colors.mutedForeground} /><T variant="small" style={[s.flex, s.tiny]}>AI feedback is a draft for your review. Your judgement and discussion with the learner remain authoritative.</T></View>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Edit a brief; locked once anyone has submitted, so existing work is not judged against changed instructions. */
export function EditProject({ assignment, learners }: { assignment: GuideProjectAssignment; learners: ProjectLearnerOption[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(assignment.title);
  const [instructions, setInstructions] = useState(assignment.instructions);
  const [rubric, setRubric] = useState(assignment.rubric);
  const [dueAt, setDueAt] = useState(dateForInput(assignment.dueAt));
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const edit = useUpdateGuideProjectAssignment();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const submissions = assignment.targets.filter((t) => !!t.latestSubmission).length;
  const locked = submissions > 0;
  const choices = useMemo(() => {
    const options = new Map<string, ProjectLearnerOption>();
    for (const t of assignment.targets) options.set(t.enrollmentId, { enrollmentId: t.enrollmentId, learnerId: t.learnerId, courseId: assignment.courseId, courseTitle: assignment.courseTitle, name: t.learnerName, college: '' });
    for (const l of learners) if (l.courseId === assignment.courseId) options.set(l.enrollmentId, l);
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [assignment, learners]);
  const all = choices.length > 0 && choices.every((l) => ids.includes(l.enrollmentId));

  const start = () => {
    setTitle(assignment.title); setInstructions(assignment.instructions); setRubric(assignment.rubric); setDueAt(dateForInput(assignment.dueAt));
    setIds(assignment.targets.map((t) => t.enrollmentId)); setError(''); setOpen(true);
  };
  const save = async () => {
    setError('');
    if (!ids.length) { setError('Keep at least one learner assigned to this project.'); return; }
    if (title.trim().length < 3 || instructions.trim().length < 20 || rubric.trim().length < 10) { setError('Add a title (3+ characters), instructions (20+) and a rubric (10+).'); return; }
    if (dueAt && !validDateKey(dueAt)) { setError('Choose a valid deadline, or clear it.'); return; }
    try {
      await edit.mutateAsync({ assignmentId: assignment.id, data: { title: title.trim(), instructions: instructions.trim(), rubric: rubric.trim(), dueAt: dueAt ? deadlineIso(dueAt) : null, enrollmentIds: ids } });
      await qc.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      setOpen(false);
    } catch (e) { setError(errMsg(e)); }
  };

  return (
    <>
      <View style={s.rowWrap}>
        <Button size="sm" variant="outline" icon={Pencil} disabled={locked} onPress={start}>Edit brief</Button>
        {locked ? <T variant="small" style={s.tiny}>Locked after {submissions} submission{submissions === 1 ? '' : 's'}</T> : null}
      </View>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.modal, { paddingTop: insets.top }]}>
          <View style={s.modalBar}>
            <T variant="h3" style={s.flex}>Edit project brief</T>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><X size={22} color={colors.foreground} /></Pressable>
          </View>
          <KeyboardScroll contentContainerStyle={[s.modalBody, { paddingBottom: insets.bottom + space.xl }]}>
            <T variant="small">Changes apply to every learner assigned to this project. The brief locks after the first submission so existing work is not judged against changed instructions.</T>
            <Field label="Project title" value={title} onChangeText={setTitle} maxLength={160} editable={!edit.isPending} />
            <Field label="Instructions" value={instructions} onChangeText={setInstructions} maxLength={10000} multiline editable={!edit.isPending} hint="Markdown is supported. Changes will be shown to all assigned learners." />
            <Field label="Review rubric" value={rubric} onChangeText={setRubric} maxLength={5000} multiline editable={!edit.isPending} hint="Keep the rubric clear and check that its marks add up to 100." />
            <PickerField mode="date" label="Target deadline (optional)" value={dueAt} onChange={setDueAt} disabled={edit.isPending} placeholder="No deadline" />
            <View style={s.between}>
              <T variant="label" style={s.flex}>Assigned learners · {ids.length} selected</T>
              <Button size="sm" variant="ghost" onPress={() => setIds(all ? [] : choices.map((l) => l.enrollmentId))}>{all ? 'Deselect all' : 'Select all'}</Button>
            </View>
            <T variant="small" style={s.tiny}>Choose learners assigned to you in {assignment.courseTitle}.</T>
            {choices.length ? choices.map((l) => (
              <CheckRow key={l.enrollmentId} checked={ids.includes(l.enrollmentId)} disabled={edit.isPending} label={l.name} color={colors.ledger}
                onToggle={() => setIds((c) => c.includes(l.enrollmentId) ? c.filter((x) => x !== l.enrollmentId) : [...c, l.enrollmentId])}>
                <T numberOfLines={1} style={s.name}>{l.name}</T>
                <T numberOfLines={1} variant="small" style={s.tiny}>{l.college || l.courseTitle}</T>
              </CheckRow>
            )) : <T variant="small">No learners are available for this pathway.</T>}
            {error ? <T role="alert" style={s.error}>{error}</T> : null}
            <View style={s.rowWrap}>
              <Button variant="outline" onPress={() => setOpen(false)} disabled={edit.isPending}>Cancel</Button>
              <Button onPress={save} loading={edit.isPending} disabled={!ids.length}>{edit.isPending ? 'Saving changes…' : 'Save changes'}</Button>
            </View>
          </KeyboardScroll>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space.sm, marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  tiny: { fontSize: 12, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 21 },
  bold: { fontFamily: fonts.bold, fontSize: 14 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  link: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary, textDecorationLine: 'underline' },
  h5: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8 },
  eval: { borderWidth: 1, borderColor: 'rgba(44,109,106,0.2)', backgroundColor: 'rgba(44,109,106,0.035)', borderRadius: radius.md, padding: space.md, gap: space.sm },
  evalTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  collapse: { borderTopWidth: 1, borderColor: 'rgba(44,109,106,0.15)', paddingTop: 4 },
  collapseHead: { flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: 8 },
  collapseTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  criterion: { backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: 'rgba(224,217,204,0.6)', borderRadius: 8, padding: space.md, gap: 4 },
  score: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  li: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  limits: { backgroundColor: '#fffbeb', borderRadius: 8, padding: space.md },
  limitsText: { fontSize: 12, lineHeight: 18, color: '#451a03' },
  target: { borderWidth: 1, borderColor: 'rgba(224,217,204,0.8)', backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: radius.md, overflow: 'hidden' },
  targetHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 68, paddingHorizontal: space.md, paddingVertical: space.sm },
  targetBody: { borderTopWidth: 1, borderColor: 'rgba(224,217,204,0.7)', padding: space.md, gap: space.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  statusText: { fontFamily: fonts.bold, fontSize: 11 },
  failed: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, backgroundColor: '#fffbeb', borderRadius: 8, padding: space.md },
  modal: { flex: 1, backgroundColor: colors.background },
  modalBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  modalBody: { padding: space.lg, gap: space.md },
  error: { color: colors.destructive, fontSize: 14 },
});
