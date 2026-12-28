import { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle, ClipboardList, Clock3, FileText, Send, Sparkles } from 'lucide-react-native';
import {
  getListStudentProjectAssignmentsPageQueryKey, getListStudentProjectAssignmentsQueryKey, useRequestPortfolioUpload, useRequestStudentProjectUpload, useSubmitStudentProject, useUpdateEnrollment,
  type Enrollment, type StudentProjectAssignment,
} from '@workspace/api-client-react';
import { checkBriefFiles, checkPortfolioFiles, errMsg, maxPortfolioFiles, parseRubricMarks, progressOf, PROJECT_MOVES, projectContext, statusLabel, uploadContentType } from '../../shared';
import { Coach, CoachToggle } from '../app/Coach';
import { colors, fonts, radius, space } from '../../theme';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Field } from '../../ui/Input';
import { T } from '../../ui/Text';
import { FileChooser, FileRow, FormError } from './FileBits';
import { pickFiles, putFile, type Picked } from './files';
import { ProjectMarkdown } from './ProjectMarkdown';
import { validUrl } from './Submissions';
import { HoursTrack, ReadinessRing, RubricDonut } from './Visuals';

// Port of AssignedProjectCard and ProjectCard in pages/projects.tsx.

const displayDate = (value: string | Date | null) => {
  if (!value) return 'No deadline';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No deadline' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
};

export function AssignedProjectCard({ assignment, onSubmitted }: { assignment: StudentProjectAssignment; onSubmitted: (targetId: string) => void }) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [reflection, setReflection] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [fileError, setFileError] = useState('');
  const rubricMarks = useMemo(() => parseRubricMarks(assignment.rubric), [assignment.rubric]);
  const requestUpload = useRequestStudentProjectUpload();
  const submit = useSubmitStudentProject();
  const qc = useQueryClient();

  const chooseFiles = async () => {
    const next = await pickFiles();
    if (!next.length) return;
    const problem = checkBriefFiles(next);
    setFileError(problem ?? '');
    if (!problem) setFiles(next);
  };

  const submitWork = async () => {
    setFileError('');
    if (!files.length) { setFileError('Add at least one file before submitting.'); return; }
    if (projectUrl.trim() && !validUrl(projectUrl.trim())) { setFileError('Enter a valid project link starting with http:// or https://.'); return; }
    setBusy(true);
    try {
      const uploadTokens: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        setUploadProgress(`Uploading ${i + 1} of ${files.length}…`);
        const upload = await requestUpload.mutateAsync({ targetId: assignment.targetId, data: { fileName: file.name, contentType: uploadContentType(file.name, file.type), size: file.size } });
        await putFile(file, upload.uploadUrl);
        uploadTokens.push(upload.uploadToken);
      }
      setUploadProgress('Sending for guide review…');
      await submit.mutateAsync({ targetId: assignment.targetId, data: { uploadTokens, reflection: reflection.trim(), projectUrl: projectUrl.trim() } });
      await Promise.all([getListStudentProjectAssignmentsQueryKey(), getListStudentProjectAssignmentsPageQueryKey()].map((queryKey) => qc.invalidateQueries({ queryKey })));
      setFiles([]); setReflection(''); setProjectUrl('');
      Alert.alert('Project submitted', 'The AI review will appear in Project submissions in a minute or two. It is not an official grade.');
      onSubmitted(assignment.targetId);
    } catch (error) {
      setFileError(errMsg(error));
      await Promise.all([getListStudentProjectAssignmentsQueryKey(), getListStudentProjectAssignmentsPageQueryKey()].map((queryKey) => qc.invalidateQueries({ queryKey })));
    } finally {
      setBusy(false);
      setUploadProgress('');
    }
  };

  return (
    <Card style={s.card}>
      <View style={s.gapSm}>
        <T style={s.kicker}>{assignment.courseTitle}</T>
        <T variant="h2">{assignment.title}</T>
        <View style={s.due}><Clock3 size={14} color={colors.accent} /><T style={s.dueText}>Due: {displayDate(assignment.dueAt)}</T></View>
      </View>

      <View style={s.panel}>
        <View style={s.rowCenter}><FileText size={16} color={colors.accent} /><T style={s.panelTitle}>Project overview</T></View>
        <ProjectMarkdown content={assignment.instructions} label="project description" />
      </View>

      <View style={s.gapMd}>
        <T variant="label">Project files</T>
        <FileChooser onPress={chooseFiles} disabled={busy} badges hint="Up to 5 files · 25 MB each · 40 MB total" />
        {files.map((f, i) => <FileRow key={`${f.name}-${f.size}-${i}`} name={f.name} size={f.size} disabled={busy} onRemove={() => setFiles((cur) => cur.filter((_, j) => j !== i))} />)}
      </View>
      <Field label="What did you make and learn? (optional)" value={reflection} onChangeText={setReflection} multiline maxLength={12000} editable={!busy}
        placeholder="Briefly explain what you built, what changed while you worked, and what you would improve." />
      <Field label="Project link (optional)" value={projectUrl} onChangeText={setProjectUrl} placeholder="https://…" maxLength={2000} editable={!busy}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      {fileError ? <FormError>{fileError}</FormError> : null}
      {uploadProgress ? <T variant="small" accessibilityLiveRegion="polite">{uploadProgress}</T> : null}
      <Button variant="accent" icon={Send} loading={busy} onPress={submitWork}>Submit project</Button>

      <View style={s.rubric}>
        <View style={s.rowCenter}><ClipboardList size={16} color={colors.accent} /><T style={s.panelTitle}>Guide review rubric</T></View>
        {rubricMarks.length > 0 ? (
          <>
            <T variant="small">Total: {rubricMarks.reduce((sum, c) => sum + c.marks, 0)} marks, split by criterion.</T>
            <RubricDonut criteria={rubricMarks} />
            <ProjectMarkdown content={assignment.rubric} label="review rubric" hidePreview />
          </>
        ) : <ProjectMarkdown content={assignment.rubric} label="review rubric" />}
      </View>
      <View style={s.aiNote}>
        <View style={s.rowCenter}><Sparkles size={16} color={colors.accent} /><T style={s.panelTitle}>AI-assisted review</T></View>
        <T variant="small">Your files are checked against the guide’s rubric. You and your guide both see the AI review in Project submissions. It is a draft to learn from, not an official grade.</T>
      </View>
    </Card>
  );
}

export function ProjectCard({ e, onSubmitted }: { e: Enrollment; onSubmitted?: (enrollmentId: string) => void }) {
  const [url, setUrl] = useState(e.projectUrl);
  const [refl, setRefl] = useState(e.reflection);
  const [coach, setCoach] = useState(false);
  const [files, setFiles] = useState<Picked[]>([]);
  const upd = useUpdateEnrollment();
  const requestUpload = useRequestPortfolioUpload();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'draft' | 'submit' | null>(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const [fileError, setFileError] = useState('');
  const p = progressOf(e);
  const submitted = statusLabel(e.status) === 'Awaiting mentor review';
  const urlIsValidOrEmpty = !url.trim() || validUrl(url.trim());
  const hasProjectEvidence = (url.trim().length > 0 && validUrl(url.trim())) || files.length > 0 || e.portfolioFiles.length > 0;
  const checks = [
    { ok: urlIsValidOrEmpty && hasProjectEvidence, l: 'A valid project link or at least one uploaded file' },
    { ok: refl.trim().length >= 30, l: `Reflection of at least 30 characters (${refl.trim().length})` },
    { ok: e.loggedHours >= e.hours, l: `Logged hours ${e.loggedHours}/${e.hours}` },
    { ok: p.done === p.mods.length && p.mods.length > 0, l: `All applicable modules done (${p.done}/${p.mods.length})` },
  ];
  const doneChecks = checks.filter((c) => c.ok).length;
  const ready = doneChecks === checks.length;

  const chooseFiles = async () => {
    const next = await pickFiles();
    if (!next.length) return;
    const problem = checkPortfolioFiles(e.portfolioFiles, next);
    setFileError(problem ?? '');
    if (!problem) setFiles(next);
  };

  const save = async (submit: boolean) => {
    setFileError('');
    if (url.trim() && !validUrl(url.trim())) { setFileError('Enter a valid http:// or https:// project link, or clear the field and upload files instead.'); return; }
    setMode(submit ? 'submit' : 'draft');
    try {
      const uploadTokens: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        setUploadProgress(`Uploading ${i + 1} of ${files.length}…`);
        const upload = await requestUpload.mutateAsync({ id: e.id, data: { fileName: file.name, contentType: uploadContentType(file.name, file.type), size: file.size } });
        await putFile(file, upload.uploadUrl);
        uploadTokens.push(upload.uploadToken);
      }
      setUploadProgress(submit ? 'Sending your work for review…' : 'Saving your reflection…');
      await upd.mutateAsync({ id: e.id, data: { projectUrl: url.trim(), reflection: refl, uploadTokens, submit } });
      await qc.invalidateQueries();
      setFiles([]);
      Alert.alert(submit ? 'Sent for mentor review' : 'Draft saved', submit ? 'Your mentor will review it. This is not automatic grading or approval.' : undefined);
      if (submit) onSubmitted?.(e.id);
    } catch (err) {
      Alert.alert('Could not save', errMsg(err));
    } finally {
      setMode(null);
      setUploadProgress('');
    }
  };

  return (
    <Card style={s.card}>
      <View style={s.gapSm}>
        <T style={s.kicker}>{e.hours}-HOUR PATHWAY · {statusLabel(e.status).toUpperCase()}</T>
        <T variant="h2">{e.course.title}</T>
        <T variant="small">Deliverable: {e.course.deliverable}</T>
      </View>
      <View>
        <HoursTrack logged={e.loggedHours} target={e.hours} />
        <T variant="small" style={s.mt4}>Hours logged in your logbook · modules done {p.done}/{p.mods.length}</T>
      </View>
      <Field label="Repository or project URL" value={url} onChangeText={setUrl} placeholder="https://github.com/you/project" editable={!submitted} maxLength={2000}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Field label="Reflection" value={refl} onChangeText={setRefl} multiline maxLength={12000} editable={!submitted} style={s.tall}
        placeholder="What did you build, what broke, what would you do differently? Bangla or English is fine." />
      <View style={s.gapMd}>
        <T variant="label">Project files <T variant="small">(optional)</T></T>
        <FileChooser onPress={chooseFiles} disabled={submitted || !!mode} hint="Up to five files or one ZIP · 25 MB per file · 40 MB per save" />
        {e.portfolioFiles.length > 0 ? (
          <>
            <T variant="small" style={s.bold}>Saved files · {e.portfolioFiles.length}/{maxPortfolioFiles}</T>
            {e.portfolioFiles.map((f) => <FileRow key={f.id} name={f.fileName} size={f.size} archive={f.isArchive} />)}
          </>
        ) : null}
        {files.map((f, i) => <FileRow key={`${f.name}-${f.size}-${i}`} name={f.name} size={f.size} dashed disabled={!!mode} onRemove={() => setFiles((cur) => cur.filter((_, j) => j !== i))} />)}
        {fileError ? <FormError>{fileError}</FormError> : null}
        {uploadProgress ? <T variant="small" accessibilityLiveRegion="polite">{uploadProgress}</T> : null}
      </View>

      <View style={s.ready}>
        <View style={s.readyHead}>
          <View style={s.flex}>
            <T variant="h3">Ready for your mentor?</T>
            <T variant="small">{doneChecks} of {checks.length} checks done</T>
          </View>
          <ReadinessRing done={doneChecks} total={checks.length} />
        </View>
        {checks.map((c) => (
          <View key={c.l} style={s.check} accessibilityLabel={`${c.ok ? 'Done' : 'To do'}: ${c.l}`}>
            {c.ok ? <Check size={16} color={colors.ledger} style={s.mt2} /> : <Circle size={16} color={colors.mutedForeground} style={s.mt2} />}
            <T style={[s.checkText, !c.ok && { color: colors.mutedForeground }]}>{c.l}</T>
          </View>
        ))}
        {submitted ? (
          <View style={s.submitted}><T style={s.submittedText}>Awaiting mentor review. This is a submission, not approval or certification.</T></View>
        ) : (
          <View style={s.gapSm}>
            <Button variant="outline" onPress={() => save(false)} disabled={!!mode} loading={mode === 'draft'} style={s.cardBg}>Save draft</Button>
            <Button variant="accent" icon={Send} onPress={() => save(true)} disabled={!ready || !!mode} loading={mode === 'submit'}>Submit for mentor review</Button>
            {!ready ? <T variant="small">Finish the checklist to submit. You can save a draft anytime.</T> : null}
          </View>
        )}
        <View style={s.mt4}><CoachToggle open={coach} onPress={() => setCoach((o) => !o)} label="Feedback on this draft" /></View>
      </View>
      {coach ? (
        <Coach contextKey={`project:${e.id}`} contextLabel={`Project draft · ${e.course.title}`} courseId={e.course.id} tool="review" moves={PROJECT_MOVES}
          getContext={() => projectContext({
            courseTitle: e.course.title, deliverable: e.course.deliverable, status: statusLabel(e.status),
            modulesDone: p.done, modules: p.mods.length, loggedHours: e.loggedHours, hours: e.hours, url,
            fileNames: [...e.portfolioFiles.map((file) => file.fileName), ...files.map((file) => file.name)], reflection: refl,
          })}
          intro="The coach reads your reflection text, including unsaved edits. It cannot open project links or read attached file contents."
          onClose={() => setCoach(false)} />
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mt2: { marginTop: 3 },
  mt4: { marginTop: 4 },
  bold: { fontFamily: fonts.bold },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  gapSm: { gap: space.sm },
  gapMd: { gap: space.sm },
  card: { gap: space.lg },
  kicker: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 14, letterSpacing: 1.8, textTransform: 'uppercase', color: colors.accent },
  due: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: space.md },
  dueText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  panel: { gap: space.sm, borderWidth: 1, borderColor: '#e0d9cccc', backgroundColor: '#eee7d859', borderRadius: radius.card, padding: space.lg },
  panelTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
  rubric: { gap: space.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: radius.card, padding: space.lg },
  aiNote: { gap: space.sm, borderWidth: 1, borderColor: '#2c6d6a33', backgroundColor: '#2c6d6a0a', borderRadius: radius.card, padding: space.lg },
  tall: { minHeight: 160 },
  ready: { gap: space.sm, borderWidth: 1, borderColor: '#e0d9cccc', backgroundColor: '#eee7d873', borderRadius: radius.card, padding: space.lg },
  readyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: 4 },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  checkText: { flex: 1, fontSize: 14, lineHeight: 21 },
  submitted: { marginTop: space.md, borderRadius: radius.lg, backgroundColor: colors.primary, padding: space.md },
  submittedText: { fontSize: 14, lineHeight: 21, color: colors.primaryForeground },
  cardBg: { backgroundColor: colors.card, marginTop: space.md },
});
