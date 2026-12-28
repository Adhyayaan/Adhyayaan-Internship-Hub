import { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, FileText, Plus, Sparkles, UsersRound, type LucideIcon } from 'lucide-react-native';
import {
  getListGuideProjectsQueryKey, useCreateGuideProjectAssignment, useGenerateGuideProjectBrief, useListGuideProjects,
} from '@workspace/api-client-react';
import { errMsg } from '../../src/shared';
import { useAuth } from '../../src/lib/auth';
import { colors, fonts, radius, space } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Field } from '../../src/ui/Input';
import { T } from '../../src/ui/Text';
import { BackLink, CardSkeletons, Empty, ErrorPanel, PageHeader } from '../../src/ui/bits';
import { Screen } from '../../src/ui/Screen';
import { FilterSelect } from '../../src/components/explore/Filters';
import { ProjectMarkdown } from '../../src/components/projects/ProjectMarkdown';
import { CheckRow, Pill } from '../../src/components/guide/Parts';
import { fmtDay } from '../../src/components/guide/data';
import { deadlineIso, validDateKey } from '../../src/components/guide/dates';
import { PickerField } from '../../src/ui/PickerField';
import { EditProject, LearnerSubmission } from '../../src/components/guide/Projects';
import { Pager } from '../../src/components/superadmin/Parts';
import { pageCount } from '../../../adhyayaan/src/lib/paging';

// Port of artifacts/adhyayaan/src/pages/guide-projects.tsx: assign a project (optionally from an AI draft),
// then review submissions and the AI feedback draft.

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number }) {
  return (
    <View style={s.stat}>
      <View style={s.statIcon}><Icon size={20} color={colors.primaryForeground} /></View>
      <View style={s.flex}><T style={s.statValue}>{value}</T><T variant="small" style={s.tiny}>{label}</T></View>
    </View>
  );
}

const confirmReplace = () => new Promise<boolean>((resolve) => Alert.alert('Replace your draft?', 'Replace the current title, instructions and rubric with a new AI draft?', [
  { text: 'Keep mine', style: 'cancel', onPress: () => resolve(false) },
  { text: 'Replace', onPress: () => resolve(true) },
]));

export default function GuideProjects() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const q = useListGuideProjects({ page }, {
    query: {
      enabled: !!user?.isGuide,
      queryKey: getListGuideProjectsQueryKey({ page }),
      placeholderData: keepPreviousData,
      refetchInterval: (query) => query.state.data?.assignments.some((a) => a.targets.some((t) => t.latestSubmission?.evaluationStatus === 'pending')) ? 10_000 : false,
    },
  });
  const create = useCreateGuideProjectAssignment();
  const generate = useGenerateGuideProjectBrief();
  const qc = useQueryClient();
  const [courseId, setCourseId] = useState('');
  const [idea, setIdea] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [rubric, setRubric] = useState('');
  const [marks, setMarks] = useState<number | null>(null);
  const [dueAt, setDueAt] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [genError, setGenError] = useState('');
  const [notice, setNotice] = useState('');
  const data = q.data;
  const courses = data?.courses ?? [];
  const learners = useMemo(() => (data?.learners ?? []).filter((l) => !courseId || l.courseId === courseId), [data?.learners, courseId]);
  const submissions = data?.submissionCount ?? 0;
  const toCheck = data?.reviewCount ?? 0;
  const briefs = data?.total ?? data?.assignments.length ?? 0;
  const allIds = learners.map((l) => l.enrollmentId);
  const allOn = allIds.length > 0 && allIds.every((id) => ids.includes(id));

  const pickCourse = (next: string) => { setCourseId(next); setIds([]); setMarks(null); setGenError(''); };
  const draft = async () => {
    setGenError(''); setNotice('');
    if (!courseId || idea.trim().length < 5) { setGenError('Choose a course and enter a short project idea first.'); return; }
    if ((title.trim() || instructions.trim() || rubric.trim()) && !(await confirmReplace())) return;
    try {
      const d = await generate.mutateAsync({ data: { courseId, idea: idea.trim() } });
      setTitle(d.title); setInstructions(d.instructions); setRubric(d.rubric); setMarks(d.totalMarks);
      setNotice('Project draft ready. Review and edit the instructions and marks before assigning it.');
    } catch (e) { setGenError(errMsg(e)); }
  };
  const assign = async () => {
    setFormError(''); setNotice('');
    if (!courseId || !ids.length) { setFormError('Choose a course and at least one learner.'); return; }
    if (title.trim().length < 3 || instructions.trim().length < 20 || rubric.trim().length < 10) { setFormError('Add a title (3+ characters), instructions (20+) and a rubric (10+).'); return; }
    if (dueAt && !validDateKey(dueAt)) { setFormError('Choose a valid deadline, or clear it.'); return; }
    try {
      await create.mutateAsync({ data: { courseId, title: title.trim(), instructions: instructions.trim(), rubric: rubric.trim(), dueAt: dueAt ? deadlineIso(dueAt) : null, enrollmentIds: ids } });
      await qc.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      setPage(1);
      setNotice(`Project assigned to ${ids.length} learner${ids.length === 1 ? '' : 's'}.`);
      setTitle(''); setInstructions(''); setRubric(''); setIdea(''); setMarks(null); setDueAt(''); setIds([]);
    } catch (e) { setFormError(errMsg(e)); }
  };

  return (
    <Screen onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <BackLink label="Guide dashboard" fallback="/guide" />
      <PageHeader kicker="Guide workspace · Projects" title="Set work. Review evidence." sub="Assign a practical project to selected learners, then review their files and the AI-generated feedback draft." />
      {q.isLoading ? <CardSkeletons n={2} height={240} /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <View style={s.stats}>
            <Stat icon={ClipboardList} label="Project briefs" value={briefs} />
            <Stat icon={FileText} label="Submissions received" value={submissions} />
            <Stat icon={Sparkles} label="Reviews to check" value={toCheck} />
          </View>

          <View style={s.card}>
            <View style={s.formHead}>
              <T style={s.formKicker}>BUILD THE BRIEF</T>
              <T style={s.formTitle}>Assign a new project</T>
              <T style={s.formSub}>Choose one pathway, select the learners, and give them a clear task and review rubric.</T>
            </View>
            <View style={s.formBody}>
              <T variant="label">Internship pathway</T>
              <FilterSelect value={courseId} onChange={pickCourse} options={[{ k: '', l: 'Choose a course' }, ...courses.map((c) => ({ k: c.id, l: c.title }))]} label="Internship pathway" />
              <View style={s.idea}>
                <View style={s.ideaHead}>
                  <View style={s.ideaIcon}><Sparkles size={20} color={colors.accent} /></View>
                  <View style={s.flex}>
                    <T style={s.ideaTitle}>Start with a project idea</T>
                    <T variant="small" style={s.tiny}>Adhya AI will draft course-specific instructions and a 100-mark rubric. You can edit everything before assigning it.</T>
                  </View>
                </View>
                <Field label="Project idea" value={idea} onChangeText={setIdea} multiline maxLength={1200} placeholder="Example: Help local residents understand one barrier to accessing public health information." />
                <T variant="small" style={s.tiny}>Choose a pathway above. The generated draft is not assigned until you review it and submit below.</T>
                <Button variant="outline" icon={Sparkles} onPress={draft} loading={generate.isPending} disabled={!courseId || idea.trim().length < 5}>{generate.isPending ? 'Creating draft…' : 'Generate project draft'}</Button>
                {genError ? <T role="alert" style={s.error}>{genError}</T> : null}
              </View>
              <Field label="Project title" value={title} onChangeText={setTitle} maxLength={160} placeholder="Example: Map local water access" />
              <Field label="Instructions" value={instructions} onChangeText={setInstructions} multiline maxLength={10000} placeholder="Explain the task, expected outputs, and any privacy or fieldwork rules." />
              {marks ? <Pill text={`AI draft · ${marks} marks`} bg="#fbe6e0" fg={colors.accent} /> : null}
              <Field label="Review rubric" value={rubric} onChangeText={(v) => { setRubric(v); setMarks(null); }} multiline maxLength={5000}
                placeholder="List each review criterion and its marks. Check that the marks add up to 100."
                hint="The AI uses this rubric to prepare feedback for you. You make the final judgement; check that any edited marks still add to 100." />
              <PickerField mode="date" label="Target deadline (optional)" value={dueAt} onChange={setDueAt} minimumDate={new Date()} placeholder="No deadline" />

              <View style={s.select}>
                <View style={s.between}>
                  <View style={s.flex}><T style={s.ideaTitle}>Select learners</T><T variant="small" style={s.tiny}>{ids.length} selected · only your current learners are listed</T></View>
                  {learners.length ? <Button size="sm" variant="outline" onPress={() => setIds((c) => allOn ? c.filter((x) => !allIds.includes(x)) : [...new Set([...c, ...allIds])])}>{allOn ? 'Clear course' : 'Select all'}</Button> : null}
                </View>
                {!courseId ? <View style={s.plain}><T variant="small">Choose a course to see its assigned learners.</T></View>
                  : !learners.length ? <View style={s.plain}><T variant="small">No learners are currently assigned to this pathway.</T></View>
                    : learners.map((l) => (
                      <CheckRow key={l.enrollmentId} checked={ids.includes(l.enrollmentId)} label={l.name}
                        onToggle={() => setIds((c) => c.includes(l.enrollmentId) ? c.filter((x) => x !== l.enrollmentId) : [...c, l.enrollmentId])}>
                        <T numberOfLines={1} style={s.name}>{l.name}</T>
                        <T numberOfLines={1} variant="small" style={s.tiny}>{l.college || 'College not listed'}</T>
                      </CheckRow>
                    ))}
                {formError ? <T role="alert" style={s.error}>{formError}</T> : null}
                {notice ? <T style={s.notice} accessibilityLiveRegion="polite">{notice}</T> : null}
                <Button variant="accent" icon={Plus} onPress={assign} loading={create.isPending} disabled={generate.isPending || !courses.length}>
                  {`Assign project to ${ids.length || 'selected'} learner${ids.length === 1 ? '' : 's'}`}
                </Button>
              </View>
            </View>
          </View>

          <View>
            <T style={s.kicker}>SUBMITTED WORK AND REVIEW</T>
            <T variant="h2">Your project briefs</T>
            {briefs ? <T variant="small">{briefs} brief{briefs === 1 ? '' : 's'}, newest first</T> : null}
          </View>
          {!data?.assignments.length ? <Empty title="No project briefs yet" body="Create a brief above. It will appear here with the selected learners and their submissions." />
            : data.assignments.map((a) => (
              <View key={a.id} style={s.card}>
                <View style={s.briefHead}>
                  <T style={s.kicker}>{a.courseTitle.toUpperCase()}</T>
                  <T variant="h3">{a.title}</T>
                  <ProjectMarkdown content={a.instructions} label="project description" />
                  <View style={s.rowWrap}>
                    <View style={s.meta}><UsersRound size={14} color={colors.foreground} /><T style={s.metaText}>{a.targets.length} learners</T></View>
                    <View style={s.meta}><CalendarDays size={14} color={colors.foreground} /><T style={s.metaText}>{a.dueAt ? fmtDay(a.dueAt) : 'No deadline'}</T></View>
                  </View>
                  <EditProject assignment={a} learners={data.learners} />
                </View>
                <View style={s.briefBody}>
                  <View style={s.rowWrap}><UsersRound size={16} color={colors.mutedForeground} /><T style={s.label}>ASSIGNED LEARNERS</T></View>
                  {a.targets.map((t) => <LearnerSubmission key={t.id} target={t} />)}
                </View>
              </View>
            ))}
          <Pager page={page} pages={pageCount(data)} onPage={setPage} busy={q.isFetching} />
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  tiny: { fontSize: 12, lineHeight: 17 },
  name: { fontFamily: fonts.bold, fontSize: 14, color: colors.foreground },
  stats: { gap: space.sm },
  stat: { flexDirection: 'row', alignItems: 'center', gap: space.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.lg },
  statIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 28, color: colors.primary },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' },
  formHead: { backgroundColor: colors.primary, padding: space.xl, gap: 4 },
  formKicker: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.8, color: 'rgba(252,249,243,0.65)' },
  formTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.primaryForeground },
  formSub: { fontSize: 14, lineHeight: 21, color: 'rgba(252,249,243,0.75)' },
  formBody: { padding: space.lg, gap: space.md },
  idea: { borderWidth: 1, borderColor: 'rgba(229,83,46,0.25)', backgroundColor: 'rgba(229,83,46,0.045)', borderRadius: radius.md, padding: space.lg, gap: space.md },
  ideaHead: { flexDirection: 'row', gap: space.md },
  ideaIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#fbe6e0', alignItems: 'center', justifyContent: 'center' },
  ideaTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.primary },
  select: { borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(238,231,216,0.4)', borderRadius: radius.md, padding: space.lg, gap: space.sm },
  plain: { backgroundColor: colors.white, borderRadius: 8, padding: space.lg },
  error: { color: colors.destructive, fontSize: 14, backgroundColor: 'rgba(199,35,46,0.1)', borderRadius: 8, padding: space.md, overflow: 'hidden' },
  notice: { color: colors.ledger, fontFamily: fonts.bold, fontSize: 14 },
  kicker: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.6, color: colors.accent },
  briefHead: { padding: space.lg, gap: space.sm, borderBottomWidth: 1, borderColor: 'rgba(224,217,204,0.8)' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  metaText: { fontSize: 12 },
  briefBody: { padding: space.md, gap: space.md },
  label: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, color: colors.mutedForeground },
});
