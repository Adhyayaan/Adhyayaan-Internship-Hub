import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowUpRight, CalendarDays, Check, ChevronDown, ClipboardList, FileArchive, FileText,
  Loader2, Pencil, Plus, RefreshCw, Sparkles, UsersRound,
} from 'lucide-react';
import {
  getListGuideProjectsQueryKey, useCreateGuideProjectAssignment, useGenerateGuideProjectBrief, useListGuideProjects,
  useRetryGuideProjectEvaluation, useUpdateGuideProjectAssignment,
} from '@workspace/api-client-react';
import type { GuideProjectAssignment, GuideProjectSubmission, ProjectAiEvaluation, ProjectLearnerOption } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ProjectMarkdown } from '@/components/app/project-markdown';
import { CardSkeletons, Empty, ErrorPanel, PageHeader, SignInWall } from '@/components/app/bits';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { useToast } from '@/hooks/use-toast';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Pager } from '@/components/superadmin/parts';
import { pageCount } from '@/lib/paging';

function fmtDate(value: string | Date | null | undefined) {
  if (!value) return 'No deadline';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'No deadline'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
}

function EvaluationPanel({ evaluation }: { evaluation: ProjectAiEvaluation | null }) {
  if (!evaluation) return null;
  return (
    <section className="mt-4 rounded-xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.035] p-4" data-testid="panel-project-ai-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-primary">
          <Sparkles className="h-4 w-4 text-accent" /> AI review draft
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-muted-foreground">
          {evaluation.overallScore === null ? 'Not enough evidence to score' : `Suggested score ${evaluation.overallScore}/100`}
        </span>
      </div>
      <p className="mt-3 line-clamp-3 text-sm leading-6 text-foreground/85">{evaluation.summary}</p>
      <details className="group mt-3 border-t border-[hsl(var(--ledger))]/15 pt-2" data-testid="details-project-ai-review">
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-1 text-sm font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span>Open full review and rubric evidence</span>
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-4">
          <p className="text-sm leading-6 text-foreground/85">{evaluation.summary}</p>
          {evaluation.criteria.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Rubric evidence</h5>
              <div className="grid gap-2 lg:grid-cols-2">
                {evaluation.criteria.map((criterion, index) => (
                  <div key={`${criterion.criterion}-${index}`} className="min-w-0 rounded-lg border border-border/60 bg-white/80 p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold">{criterion.criterion}</span>
                      <span className="text-xs font-bold text-primary">{criterion.score}/{criterion.maxScore}</span>
                    </div>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">{criterion.feedback}</p>
                    {criterion.evidence && <p className="mt-2 break-words text-xs leading-5 text-foreground/70">Evidence: {criterion.evidence}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {evaluation.strengths.length > 0 && (
              <div className="rounded-lg bg-white/80 p-3">
                <h5 className="text-xs font-bold uppercase tracking-wide text-emerald-800">What is working</h5>
                <ul className="mt-2 space-y-1.5 text-sm">{evaluation.strengths.map((text, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{text}</li>)}</ul>
              </div>
            )}
            {evaluation.improvements.length > 0 && (
              <div className="rounded-lg bg-white/80 p-3">
                <h5 className="text-xs font-bold uppercase tracking-wide text-primary">Suggested improvements</h5>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm">{evaluation.improvements.map((text, i) => <li key={i}>{text}</li>)}</ul>
              </div>
            )}
          </div>
          {evaluation.guideQuestions.length > 0 && (
            <div>
              <h5 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Questions for your conversation</h5>
              <ul className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">{evaluation.guideQuestions.map((text, i) => <li key={i}>{text}</li>)}</ul>
            </div>
          )}
          {evaluation.limitations.length > 0 && (
            <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-950">
              Review limits: {evaluation.limitations.join(' ')}
            </p>
          )}
        </div>
      </details>
    </section>
  );
}

function dateForInput(value: string | Date | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function EditProjectDialog({ assignment, learners }: { assignment: GuideProjectAssignment; learners: ProjectLearnerOption[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(assignment.title);
  const [instructions, setInstructions] = useState(assignment.instructions);
  const [rubric, setRubric] = useState(assignment.rubric);
  const [dueAt, setDueAt] = useState(dateForInput(assignment.dueAt));
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const edit = useUpdateGuideProjectAssignment();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const submissionCount = assignment.targets.filter((target) => !!target.latestSubmission).length;
  const isLocked = submissionCount > 0;
  const choices = useMemo(() => {
    const options = new Map<string, ProjectLearnerOption>();
    for (const target of assignment.targets) {
      options.set(target.enrollmentId, {
        enrollmentId: target.enrollmentId,
        learnerId: target.learnerId,
        courseId: assignment.courseId,
        courseTitle: assignment.courseTitle,
        name: target.learnerName,
        college: '',
      });
    }
    for (const learner of learners) {
      if (learner.courseId === assignment.courseId) options.set(learner.enrollmentId, learner);
    }
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [assignment.courseId, assignment.courseTitle, assignment.targets, learners]);

  const startEditing = () => {
    setTitle(assignment.title);
    setInstructions(assignment.instructions);
    setRubric(assignment.rubric);
    setDueAt(dateForInput(assignment.dueAt));
    setSelectedEnrollmentIds(assignment.targets.map((target) => target.enrollmentId));
    setError('');
    setOpen(true);
  };

  const toggleLearner = (enrollmentId: string) => {
    setSelectedEnrollmentIds((current) => current.includes(enrollmentId)
      ? current.filter((id) => id !== enrollmentId)
      : [...current, enrollmentId]);
  };

  const toggleAllLearners = () => {
    const everySelected = choices.length > 0 && choices.every((learner) => selectedEnrollmentIds.includes(learner.enrollmentId));
    setSelectedEnrollmentIds((current) => everySelected
      ? current.filter((id) => !choices.some((learner) => learner.enrollmentId === id))
      : [...new Set([...current, ...choices.map((learner) => learner.enrollmentId)])]);
  };

  const saveChanges = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!selectedEnrollmentIds.length) {
      setError('Keep at least one learner assigned to this project.');
      return;
    }
    try {
      await edit.mutateAsync({
        assignmentId: assignment.id,
        data: {
          title: title.trim(),
          instructions: instructions.trim(),
          rubric: rubric.trim(),
          dueAt: dueAt ? new Date(`${dueAt}T23:59:59+05:30`).toISOString() : null,
          enrollmentIds: selectedEnrollmentIds,
        },
      });
      await queryClient.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      setOpen(false);
      toast({ title: 'Project brief updated', description: 'The updated brief is now visible to all assigned learners.' });
    } catch (cause) {
      setError(errMsg(cause));
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-10" disabled={isLocked} onClick={startEditing} data-testid={`button-edit-project-${assignment.id}`}>
          <Pencil className="mr-1.5 h-4 w-4" />Edit brief
        </Button>
        {isLocked && <span className="text-xs text-muted-foreground">Locked after {submissionCount} submission{submissionCount === 1 ? '' : 's'}</span>}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto" data-testid={`dialog-edit-project-${assignment.id}`}>
          <DialogHeader>
            <DialogTitle>Edit project brief</DialogTitle>
            <DialogDescription>
              Changes apply to every learner assigned to this project. The brief locks after the first submission so existing work is not judged against changed instructions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveChanges} className="space-y-4" noValidate data-testid={`form-edit-project-${assignment.id}`}>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-project-title-${assignment.id}`}>Project title</Label>
              <Input id={`edit-project-title-${assignment.id}`} value={title} onChange={(event) => setTitle(event.target.value)} minLength={3} maxLength={160} required disabled={edit.isPending} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-project-instructions-${assignment.id}`}>Instructions</Label>
              <Textarea id={`edit-project-instructions-${assignment.id}`} value={instructions} onChange={(event) => setInstructions(event.target.value)} rows={8} minLength={20} maxLength={10000} required disabled={edit.isPending} />
              <p className="text-xs text-muted-foreground">Markdown is supported. Changes will be shown to all assigned learners.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-project-rubric-${assignment.id}`}>Review rubric</Label>
              <Textarea id={`edit-project-rubric-${assignment.id}`} value={rubric} onChange={(event) => setRubric(event.target.value)} rows={6} minLength={10} maxLength={5000} required disabled={edit.isPending} />
              <p className="text-xs text-muted-foreground">Keep the rubric clear and check that its marks add up to 100.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`edit-project-deadline-${assignment.id}`}>Target deadline <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id={`edit-project-deadline-${assignment.id}`} type="date" value={dueAt} onChange={(event) => setDueAt(event.target.value)} disabled={edit.isPending} />
            </div>
            <fieldset className="space-y-2" disabled={edit.isPending}>
              <legend className="text-sm font-semibold text-primary">Assigned learners · {selectedEnrollmentIds.length} selected</legend>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="mt-1 text-xs text-muted-foreground">Choose learners assigned to you in {assignment.courseTitle}.</p>
                </div>
                <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={toggleAllLearners}>
                  {choices.length > 0 && choices.every((learner) => selectedEnrollmentIds.includes(learner.enrollmentId)) ? 'Deselect all' : 'Select all'}
                </Button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-background p-2">
                {choices.length ? <div className="space-y-1">
                  {choices.map((learner) => (
                    <label key={learner.enrollmentId} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-secondary/60">
                      <input
                        type="checkbox"
                        checked={selectedEnrollmentIds.includes(learner.enrollmentId)}
                        onChange={() => toggleLearner(learner.enrollmentId)}
                        className="h-4 w-4 shrink-0 accent-[hsl(var(--ledger))]"
                        data-testid={`checkbox-edit-project-${assignment.id}-${learner.enrollmentId}`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-primary">{learner.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{learner.college || learner.courseTitle}</span>
                      </span>
                    </label>
                  ))}
                </div> : <p className="p-3 text-sm text-muted-foreground">No learners are available for this pathway.</p>}
              </div>
            </fieldset>
            {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid={`error-edit-project-${assignment.id}`}>{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={edit.isPending}>Cancel</Button>
              <Button type="submit" disabled={edit.isPending || !selectedEnrollmentIds.length} data-testid={`button-save-project-${assignment.id}`}>
                {edit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {edit.isPending ? 'Saving changes…' : 'Save changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function LearnerSubmission({
  target,
}: {
  target: GuideProjectAssignment['targets'][number];
}) {
  const retry = useRetryGuideProjectEvaluation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const submission = target.latestSubmission as GuideProjectSubmission | null;

  const retryEvaluation = async () => {
    if (!submission) return;
    try {
      await retry.mutateAsync({ submissionId: submission.id });
      await queryClient.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      toast({ title: 'Evaluation started', description: 'The AI review will appear here when it is ready.' });
    } catch (error) {
      toast({ title: 'Could not start evaluation', description: errMsg(error), variant: 'destructive' });
    }
  };

  return (
    <details className="group overflow-hidden rounded-xl border border-border/80 bg-white/80" data-testid={`card-guide-project-learner-${target.id}`}>
      <summary className="flex min-h-[76px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 outline-none transition-colors hover:bg-secondary/30 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0">
          <span className="block truncate font-semibold text-primary">{target.learnerName}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{target.learnerEmail}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {!submission ? (
            <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground">Not submitted</span>
          ) : submission.evaluationStatus === 'pending' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800"><Loader2 className="h-3.5 w-3.5 animate-spin" />Reviewing</span>
          ) : submission.evaluationStatus === 'failed' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900"><AlertTriangle className="h-3.5 w-3.5" />Needs retry</span>
          ) : (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">AI review ready</span>
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-border/70 p-4">
        {!submission ? (
          <p className="text-sm leading-6 text-muted-foreground">No project files have been submitted yet. Assigned {fmtDate(target.assignedAt)}.</p>
        ) : (
        <div>
          <p className="text-xs text-muted-foreground">Submitted {fmtDate(submission.submittedAt)} · Version {submission.version}</p>
          {submission.reflection && <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{submission.reflection}</p>}
          {submission.projectUrl && (
            <a href={submission.projectUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1 break-all text-sm font-semibold text-primary underline underline-offset-4">
              Project link <ArrowUpRight className="h-4 w-4 shrink-0" />
            </a>
          )}
          {submission.files.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {submission.files.map((file) => (
                <a key={file.id} href={file.downloadUrl} className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-medium hover:bg-secondary">
                  {file.isArchive ? <FileArchive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                  <span className="max-w-[220px] truncate">{file.fileName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                </a>
              ))}
            </div>
          )}
          {submission.evaluationStatus === 'failed' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3">
              <p className="text-sm text-amber-950">The AI could not complete its review. The original files are saved.</p>
              <Button type="button" size="sm" variant="outline" onClick={retryEvaluation} disabled={retry.isPending}>
                {retry.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Try again
              </Button>
            </div>
          )}
          {submission.evaluationStatus === 'ready' && <EvaluationPanel evaluation={submission.evaluation ?? null} />}
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            AI feedback is a draft for your review. Your judgement and discussion with the learner remain authoritative.
          </p>
        </div>
        )}
      </div>
    </details>
  );
}

export default function GuideProjectsPage() {
  useTitle('Guide projects');
  const { user, isLoading: authLoading } = useAuth();
  const [page, setPage] = useState(1);
  const q = useListGuideProjects({ page }, {
    query: {
      enabled: !!user?.isGuide,
      queryKey: getListGuideProjectsQueryKey({ page }),
      placeholderData: keepPreviousData,
      refetchInterval: (query) => query.state.data?.assignments.some((assignment) =>
        assignment.targets.some((target) => target.latestSubmission?.evaluationStatus === 'pending')) ? 10_000 : false,
    },
  });
  const create = useCreateGuideProjectAssignment();
  const generateBrief = useGenerateGuideProjectBrief();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [courseId, setCourseId] = useState('');
  const [idea, setIdea] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [rubric, setRubric] = useState('');
  const [generatedMarks, setGeneratedMarks] = useState<number | null>(null);
  const [dueAt, setDueAt] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [generateError, setGenerateError] = useState('');
  const projects = q.data;
  const courses = projects?.courses ?? [];
  const learners = useMemo(
    () => (projects?.learners ?? []).filter((learner) => !courseId || learner.courseId === courseId),
    [projects?.learners, courseId],
  );
  // Counted by the server across every brief, not just this page.
  const briefCount = projects?.total ?? 0;
  const totalSubmissions = projects?.submissionCount ?? 0;
  const awaitingReview = projects?.reviewCount ?? 0;

  const selectCourse = (nextCourse: string) => {
    setCourseId(nextCourse);
    setSelectedIds([]);
    setGeneratedMarks(null);
    setGenerateError('');
  };
  const toggleLearner = (enrollmentId: string) => {
    setSelectedIds((current) => current.includes(enrollmentId)
      ? current.filter((id) => id !== enrollmentId)
      : [...current, enrollmentId]);
  };
  const toggleAll = () => {
    const ids = learners.map((learner) => learner.enrollmentId);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    setSelectedIds((current) => allSelected ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]);
  };

  const generateProjectBrief = async () => {
    setGenerateError('');
    if (!courseId || idea.trim().length < 5) {
      setGenerateError('Choose a course and enter a short project idea first.');
      return;
    }
    if ((title.trim() || instructions.trim() || rubric.trim()) &&
      !window.confirm('Replace the current title, instructions and rubric with a new AI draft?')) return;
    try {
      const draft = await generateBrief.mutateAsync({
        data: { courseId, idea: idea.trim() },
      });
      setTitle(draft.title);
      setInstructions(draft.instructions);
      setRubric(draft.rubric);
      setGeneratedMarks(draft.totalMarks);
      toast({
        title: 'Project draft ready',
        description: 'Review and edit the instructions and marks before assigning it.',
      });
    } catch (error) {
      setGenerateError(errMsg(error));
    }
  };

  const submitAssignment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (!courseId || !selectedIds.length) {
      setFormError('Choose a course and at least one learner.');
      return;
    }
    try {
      await create.mutateAsync({
        data: {
          courseId,
          title: title.trim(),
          instructions: instructions.trim(),
          rubric: rubric.trim(),
          dueAt: dueAt ? new Date(`${dueAt}T23:59:59+05:30`).toISOString() : null,
          enrollmentIds: selectedIds,
        },
      });
      await queryClient.invalidateQueries({ queryKey: getListGuideProjectsQueryKey() });
      setPage(1); // the new brief is the newest, on the first page
      setTitle('');
      setInstructions('');
      setRubric('');
      setIdea('');
      setGeneratedMarks(null);
      setDueAt('');
      setSelectedIds([]);
      toast({ title: 'Project assigned', description: `Assigned to ${selectedIds.length} learner${selectedIds.length === 1 ? '' : 's'}.` });
    } catch (error) {
      setFormError(errMsg(error));
    }
  };

  if (authLoading) return <CardSkeletons n={1} h="h-80" />;
  if (!user) return <SignInWall what="manage student projects" />;
  if (!user.isGuide) return <Empty title="Guide access required" body="This workspace is available to internship guides." />;

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Guide workspace · Projects"
        title="Set work. Review evidence."
        sub="Assign a practical project to selected learners, then review their files and the AI-generated feedback draft."
      />
      {q.isLoading ? <CardSkeletons n={2} h="h-64" /> : q.error ? (
        <ErrorPanel error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Project briefs', value: briefCount, icon: ClipboardList },
              { label: 'Submissions received', value: totalSubmissions, icon: FileText },
              { label: 'Reviews to check', value: awaitingReview, icon: Sparkles },
            ].map((stat) => (
              <div key={stat.label} className="ink-card flex items-center gap-4 p-4">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground"><stat.icon className="h-5 w-5" /></span>
                <div><p className="text-2xl font-semibold text-primary">{stat.value}</p><p className="text-xs text-muted-foreground">{stat.label}</p></div>
              </div>
            ))}
          </div>

          <section className="ink-card overflow-hidden">
            <div className="bg-primary px-5 py-5 text-primary-foreground sm:px-7">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary-foreground/65">Build the brief</p>
              <h2 className="mt-1 font-display text-2xl font-semibold">Assign a new project</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-primary-foreground/75">Choose one pathway, select the learners, and give them a clear task and review rubric.</p>
            </div>
            <form onSubmit={submitAssignment} className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="project-course">Internship pathway</Label>
                  <select id="project-course" value={courseId} onChange={(event) => selectCourse(event.target.value)} className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" required>
                    <option value="">Choose a course</option>
                    {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                  </select>
                </div>
                <div className="rounded-xl border border-accent/25 bg-accent/[0.045] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <Label htmlFor="project-idea" className="text-sm font-semibold text-primary">Start with a project idea</Label>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        Adhya AI will draft course-specific instructions and a 100-mark rubric. You can edit everything before assigning it.
                      </p>
                    </div>
                  </div>
                  <Textarea
                    id="project-idea"
                    value={idea}
                    onChange={(event) => setIdea(event.target.value)}
                    placeholder="Example: Help local residents understand one barrier to accessing public health information."
                    rows={3}
                    maxLength={1200}
                    className="mt-4 bg-background"
                  />
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">Choose a pathway above. The generated draft is not assigned until you review it and submit below.</p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={generateProjectBrief}
                      disabled={!courseId || idea.trim().length < 5 || generateBrief.isPending}
                      className="min-h-10 shrink-0 border-accent/40 bg-background text-primary hover:bg-accent/10"
                    >
                      {generateBrief.isPending
                        ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        : <Sparkles className="mr-2 h-4 w-4 text-accent" />}
                      {generateBrief.isPending ? 'Creating draft…' : 'Generate project draft'}
                    </Button>
                  </div>
                  {generateError && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{generateError}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-title">Project title</Label>
                  <Input id="project-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Example: Map local water access" maxLength={160} required minLength={3} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-instructions">Instructions</Label>
                  <Textarea id="project-instructions" value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Explain the task, expected outputs, and any privacy or fieldwork rules." rows={5} maxLength={10000} required minLength={20} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-rubric">
                    Review rubric{generatedMarks ? <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">AI draft · {generatedMarks} marks</span> : null}
                  </Label>
                  <Textarea id="project-rubric" value={rubric} onChange={(event) => { setRubric(event.target.value); setGeneratedMarks(null); }} placeholder="List each review criterion and its marks. Check that the marks add up to 100." rows={5} maxLength={5000} required minLength={10} />
                  <p className="text-xs text-muted-foreground">The AI uses this rubric to prepare feedback for you. You make the final judgement; check that any edited marks still add to 100.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-deadline">Target deadline <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input id="project-deadline" type="date" value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-secondary/40 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-primary">Select learners</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{selectedIds.length} selected · only your current learners are listed</p>
                  </div>
                  {learners.length > 0 && (
                    <Button type="button" variant="outline" size="sm" onClick={toggleAll}>
                      {learners.every((learner) => selectedIds.includes(learner.enrollmentId)) ? 'Clear course' : 'Select all'}
                    </Button>
                  )}
                </div>
                {!courseId ? (
                  <p className="mt-5 rounded-lg bg-white p-4 text-sm text-muted-foreground">Choose a course to see its assigned learners.</p>
                ) : learners.length === 0 ? (
                  <p className="mt-5 rounded-lg bg-white p-4 text-sm text-muted-foreground">No learners are currently assigned to this pathway.</p>
                ) : (
                  <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                    {learners.map((learner) => (
                      <label key={learner.enrollmentId} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${selectedIds.includes(learner.enrollmentId) ? 'border-primary/50 bg-white' : 'border-transparent bg-white/70 hover:border-border'}`}>
                        <input type="checkbox" checked={selectedIds.includes(learner.enrollmentId)} onChange={() => toggleLearner(learner.enrollmentId)} className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground">{learner.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{learner.college || 'College not listed'}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {formError && <p role="alert" className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{formError}</p>}
                <Button type="submit" disabled={create.isPending || generateBrief.isPending || !courses.length} className="mt-5 min-h-11 w-full bg-accent text-accent-foreground hover:bg-accent/90">
                  {create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                  Assign project to {selectedIds.length || 'selected'} learner{selectedIds.length === 1 ? '' : 's'}
                </Button>
              </div>
            </form>
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Submitted work and review</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-primary">Your project briefs</h2>
              </div>
              {briefCount ? <span className="text-sm text-muted-foreground">{briefCount} brief{briefCount === 1 ? '' : 's'}</span> : null}
            </div>
            {!projects?.assignments.length ? (
              <Empty title="No project briefs yet" body="Create a brief above. It will appear here with the selected learners and their submissions." />
            ) : (
              <div className="space-y-4">
                {projects.assignments.map((assignment) => (
                  <article key={assignment.id} className="ink-card overflow-hidden">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/80 p-5 sm:p-6">
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">{assignment.courseTitle}</p>
                        <h3 className="mt-1 font-display text-xl font-semibold text-primary">{assignment.title}</h3>
                        <div className="mt-2">
                          <ProjectMarkdown content={assignment.instructions} label="project description" testId={`guide-project-description-${assignment.id}`} />
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs"><UsersRound className="h-3.5 w-3.5" />{assignment.targets.length} learners</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(assignment.dueAt)}</span>
                        <EditProjectDialog assignment={assignment} learners={projects?.learners ?? []} />
                      </div>
                    </div>
                    <div className="space-y-3 p-4 sm:p-5">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><UsersRound className="h-4 w-4" />Assigned learners</div>
                      <div className="space-y-3">
                        {assignment.targets.map((target) => <LearnerSubmission key={target.id} target={target} />)}
                      </div>
                    </div>
                  </article>
                ))}
                <Pager page={page} pages={pageCount(projects)} onPage={setPage} busy={q.isFetching} testid="guide-projects" />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
