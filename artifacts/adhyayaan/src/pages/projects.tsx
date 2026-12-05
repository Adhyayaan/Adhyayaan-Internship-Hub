import { useState } from 'react';
import { Link } from 'wouter';
import { AlertCircle, Archive, ArrowUpRight, Check, ChevronDown, Circle, Clock3, ExternalLink, FileText, Info, Loader2, MessageCircleQuestion, Send, Sparkles, UploadCloud, X } from 'lucide-react';
import {
  getListEnrollmentsQueryKey, getListStudentProjectAssignmentsQueryKey, useListEnrollments,
  useListStudentProjectAssignments, useRequestPortfolioUpload, useRequestStudentProjectUpload, useSubmitStudentProject,
  useUpdateEnrollment, type Enrollment, type StudentProjectAssignment,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Coach, CoachToggle } from '@/components/app/coach';
import { ProjectMarkdown } from '@/components/app/project-markdown';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { CardSkeletons, Empty, ErrorPanel, PageHeader, SignInWall } from '@/components/app/bits';
import { errMsg, progressOf, statusLabel, useAuth, useInvalidateAll, useTitle } from '@/lib/app';
import { useQueryClient } from '@tanstack/react-query';

const validUrl = (s: string) => { try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };
const maxFileBytes = 25 * 1024 * 1024;
const maxTotalBytes = 40 * 1024 * 1024;
const maxPortfolioFiles = 10;
const maxPortfolioBytes = 100 * 1024 * 1024;
const supportedExtensions = new Set([
  '.zip', '.pdf', '.txt', '.md', '.csv', '.json', '.html', '.htm', '.xml', '.yaml', '.yml',
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.h', '.cpp', '.hpp', '.cs', '.go', '.rs',
  '.php', '.rb', '.sh', '.sql', '.ipynb', '.png', '.jpg', '.jpeg', '.webp', '.docx', '.pptx', '.xlsx',
]);
const fileMimeFallback: Record<string, string> = {
  '.zip': 'application/zip', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.json': 'application/json',
  '.ipynb': 'application/x-ipynb+json',
};
const fileExtension = (name: string) => name.slice(name.lastIndexOf('.')).toLowerCase();
const displayDate = (value: string | Date | null) => {
  if (!value) return 'No deadline';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No deadline' : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
};

function AssignedProjectCard({ assignment, onSubmitted }: { assignment: StudentProjectAssignment; onSubmitted: (targetId: string) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [reflection, setReflection] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [fileError, setFileError] = useState('');
  const requestUpload = useRequestStudentProjectUpload();
  const submit = useSubmitStudentProject();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const chooseFiles = (selected: FileList | null) => {
    const next = [...(selected ?? [])];
    setFileError('');
    if (next.length > 5) { setFileError('Choose up to five files, or one ZIP archive.'); return; }
    const total = next.reduce((sum, file) => sum + file.size, 0);
    if (total > maxTotalBytes) { setFileError('The total upload size must be 40 MB or less.'); return; }
    if (next.some((file) => file.size < 1 || file.size > maxFileBytes)) { setFileError('Each file must be smaller than 25 MB.'); return; }
    if (next.some((file) => !supportedExtensions.has(fileExtension(file.name)))) { setFileError('That file type is not supported. See the file picker for accepted types.'); return; }
    if (next.some((file) => fileExtension(file.name) === '.zip') && next.length > 1) { setFileError('Upload a ZIP archive by itself, or choose several individual files.'); return; }
    setFiles(next);
  };

  const submitWork = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFileError('');
    if (!files.length) { setFileError('Add at least one file before submitting.'); return; }
    if (projectUrl.trim() && !validUrl(projectUrl.trim())) { setFileError('Enter a valid project link starting with http:// or https://.'); return; }
    setBusy(true);
    try {
      const uploadTokens: string[] = [];
      for (let index = 0; index < files.length; index++) {
        const file = files[index]!;
        const extension = fileExtension(file.name);
        const contentType = (file.type || fileMimeFallback[extension] || 'application/octet-stream').toLowerCase();
        setUploadProgress(`Uploading ${index + 1} of ${files.length}…`);
        const upload = await requestUpload.mutateAsync({
          targetId: assignment.targetId,
          data: { fileName: file.name, contentType, size: file.size },
        });
        const response = await fetch(upload.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: file,
        });
        if (!response.ok) throw new Error(`Could not upload ${file.name}. Please try again.`);
        uploadTokens.push(upload.uploadToken);
      }
      setUploadProgress('Sending for guide review…');
      await submit.mutateAsync({
        targetId: assignment.targetId,
        data: { uploadTokens, reflection: reflection.trim(), projectUrl: projectUrl.trim() },
      });
      await queryClient.invalidateQueries({ queryKey: getListStudentProjectAssignmentsQueryKey() });
      setFiles([]);
      setReflection('');
      setProjectUrl('');
      toast({ title: 'Project submitted', description: 'The AI review will appear in Project submissions in a minute or two. It is not an official grade.' });
      onSubmitted(assignment.targetId);
    } catch (error) {
      setFileError(errMsg(error));
      await queryClient.invalidateQueries({ queryKey: getListStudentProjectAssignmentsQueryKey() });
    } finally {
      setBusy(false);
      setUploadProgress('');
    }
  };

  return (
    <section className="ink-card overflow-hidden" data-testid={`assigned-project-${assignment.targetId}`}>
      <div className="grid gap-5 border-b border-border/80 bg-secondary/35 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{assignment.courseTitle}</p>
          <h2 className="mt-1 font-display text-xl font-semibold text-primary">{assignment.title}</h2>
          <div className="mt-3">
            <ProjectMarkdown content={assignment.instructions} label="project description" testId={`student-project-description-${assignment.targetId}`} />
          </div>
        </div>
        <div className="flex items-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-primary">
            <Clock3 className="h-3.5 w-3.5 text-accent" /> Due {displayDate(assignment.dueAt)}
          </span>
        </div>
      </div>
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,.72fr)]">
        <form onSubmit={submitWork} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`files-${assignment.targetId}`}>Project files</Label>
            <label htmlFor={`files-${assignment.targetId}`} className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-background px-4 py-5 text-center transition-colors hover:border-primary/50 hover:bg-secondary/40">
              <UploadCloud className="h-7 w-7 text-accent" />
              <span className="mt-2 text-sm font-semibold text-primary">Choose files or a ZIP archive</span>
              <span className="mt-1 text-xs text-muted-foreground">Up to 5 files · 25 MB each · 40 MB total</span>
            </label>
            <input id={`files-${assignment.targetId}`} type="file" multiple accept=".zip,.pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.java,.c,.h,.cpp,.hpp,.cs,.go,.rs,.php,.rb,.sh,.sql,.ipynb,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx" className="sr-only" onChange={(event) => { chooseFiles(event.currentTarget.files); event.currentTarget.value = ''; }} disabled={busy} />
            {files.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {files.map((file, index) => (
                  <div key={`${file.name}-${file.size}-${file.lastModified}`} className="flex min-h-10 items-center gap-2 rounded-lg bg-secondary/60 px-3 text-sm">
                    {fileExtension(file.name) === '.zip' ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                    <button type="button" aria-label={`Remove ${file.name}`} className="rounded p-1 text-muted-foreground hover:bg-white hover:text-foreground" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} disabled={busy}><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`project-reflection-${assignment.targetId}`}>What did you make and learn? <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Textarea id={`project-reflection-${assignment.targetId}`} value={reflection} onChange={(event) => setReflection(event.target.value)} rows={4} maxLength={12000} placeholder="Briefly explain what you built, what changed while you worked, and what you would improve." disabled={busy} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`project-url-${assignment.targetId}`}>Project link <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id={`project-url-${assignment.targetId}`} value={projectUrl} onChange={(event) => setProjectUrl(event.target.value)} placeholder="https://…" maxLength={2000} disabled={busy} />
          </div>
          {fileError && <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{fileError}</p>}
          {uploadProgress && <p role="status" className="text-sm text-muted-foreground">{uploadProgress}</p>}
          <Button type="submit" disabled={busy} className="min-h-11 w-full bg-accent text-accent-foreground hover:bg-accent/90 sm:w-auto" data-testid={`button-submit-assignment-${assignment.targetId}`}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            Submit project
          </Button>
        </form>

        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-secondary/35 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><ClipboardListIcon />How your guide will review it</h3>
            <div className="mt-2">
              <ProjectMarkdown content={assignment.rubric} label="review rubric" testId={`student-project-rubric-${assignment.targetId}`} />
            </div>
          </div>
          <div className="rounded-xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.035] p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles className="h-4 w-4 text-accent" />AI-assisted review</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Your files are checked against the guide’s rubric. You and your guide both see the AI review in Project submissions. It is a draft to learn from, not an official grade.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

function ClipboardListIcon() {
  return <FileText className="h-4 w-4 text-accent" />;
}

type ProjectFile = Enrollment['portfolioFiles'][number];
type AiEvaluation = NonNullable<NonNullable<StudentProjectAssignment['latestSubmission']>['evaluation']>;

/** One row of the submissions table: a guide-assigned project or a pathway reflection. */
type SubmissionRow = {
  key: string;
  kind: 'guide' | 'pathway';
  title: string;
  course: string;
  submittedAt: string | null;
  version: number;
  status: string;
  files: ProjectFile[];
  reflection: string;
  projectUrl: string;
  review: { status: 'pending' | 'ready' | 'failed'; evaluation: AiEvaluation | null } | null;
};

const isPathwaySubmitted = (e: Enrollment) =>
  statusLabel(e.status) === 'Awaiting mentor review' || ['completed', 'approved'].includes(e.status.toLowerCase());

function submissionRows(assigned: StudentProjectAssignment[], enrollments: Enrollment[]): SubmissionRow[] {
  const guide = assigned.flatMap((a): SubmissionRow[] => {
    const s = a.latestSubmission;
    if (!s) return [];
    return [{
      key: `guide:${a.targetId}`, kind: 'guide', title: a.title, course: a.courseTitle, submittedAt: s.submittedAt, version: s.version,
      status: 'Final submission', files: s.files, reflection: s.reflection, projectUrl: s.projectUrl,
      review: { status: s.evaluationStatus, evaluation: s.evaluation ?? null },
    }];
  });
  const pathway = enrollments.filter(isPathwaySubmitted).map((e): SubmissionRow => ({
    key: `pathway:${e.id}`, kind: 'pathway', title: `${e.course.title} reflection`, course: `${e.hours}-hour pathway`, submittedAt: null, version: 1,
    status: statusLabel(e.status), files: e.portfolioFiles, reflection: e.reflection, projectUrl: e.projectUrl, review: null,
  }));
  return [...guide.sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')), ...pathway];
}

const fileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`;

function ReviewCell({ review }: { review: SubmissionRow['review'] }) {
  if (!review) return <span className="text-sm text-muted-foreground">No AI review</span>;
  if (review.status === 'pending') return <span className="inline-flex items-center gap-1.5 text-sm text-primary"><Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" />Reviewing…</span>;
  if (review.status === 'failed') return <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><AlertCircle aria-hidden className="h-4 w-4 text-accent" />Not available</span>;
  if (!review.evaluation) return <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><AlertCircle aria-hidden className="h-4 w-4 text-accent" />Ready · refresh to load</span>;
  const score = review.evaluation.overallScore;
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <Sparkles aria-hidden className="h-4 w-4 text-accent" />
      <span className="font-semibold text-primary">{score === null ? 'Ready' : <>{score}<span className="font-normal text-muted-foreground">/100</span></>}</span>
      {score === null && <span className="text-muted-foreground">· not scored</span>}
    </span>
  );
}

function ScoreBar({ value, max, label, size = 'sm' }: { value: number; max: number; label: string; size?: 'sm' | 'lg' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`w-full overflow-hidden rounded-full bg-primary/15 ${size === 'lg' ? 'h-2.5' : 'h-2'}`} role="img" aria-label={label}>
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function ReviewItems({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
      {items.map((item, i) => (
        <li key={i} className="flex min-w-0 gap-3 text-sm leading-6 text-foreground/85">
          <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-semibold text-primary">{i + 1}</span>
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ol>
  );
}

function AiReviewPanel({ review }: { review: NonNullable<SubmissionRow['review']> }) {
  if (review.status === 'pending') {
    return <p role="status" className="flex items-center gap-2 rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground"><Loader2 aria-hidden className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" />The AI review is being prepared. This page updates by itself.</p>;
  }
  if (review.status === 'failed') {
    return <p className="flex items-start gap-2 rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground"><AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />The AI review could not be completed. Your guide can run it again. Your files are saved.</p>;
  }
  if (!review.evaluation) {
    return <p className="flex items-start gap-2 rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground"><AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />Your AI review is ready, but this page could not load it. Refresh the page to see it.</p>;
  }
  const ev = review.evaluation;
  const tabs = [
    { id: 'improve', label: 'To improve', items: ev.improvements, empty: 'No improvements were listed.', Icon: ArrowUpRight, iconClass: 'text-accent' },
    { id: 'strengths', label: 'Strengths', items: ev.strengths, empty: 'No strengths were listed.', Icon: Check, iconClass: 'text-[hsl(var(--ledger))]' },
    { id: 'questions', label: 'Guide questions', items: ev.guideQuestions, empty: 'No questions were suggested.', Icon: MessageCircleQuestion, iconClass: 'text-primary' },
    { id: 'limits', label: 'Not checked', items: ev.limitations, empty: 'The AI did not report any limits.', Icon: Info, iconClass: 'text-muted-foreground' },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border bg-card" data-testid="ai-review">
      {/* Scorecard: one headline number beside the summary. */}
      <div className="grid gap-5 border-b bg-[hsl(var(--ledger))]/[0.04] p-5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8 md:p-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles aria-hidden className="h-4 w-4 text-accent" />AI review</p>
          {ev.overallScore === null ? (
            <p className="mt-3 text-lg font-semibold text-primary">Not scored</p>
          ) : (
            <>
              <p className="mt-2 font-sans text-5xl font-semibold leading-none text-primary" data-testid="ai-overall-score">{ev.overallScore}<span className="ml-1 text-lg font-normal text-muted-foreground">/ 100</span></p>
              <div className="mt-3"><ScoreBar value={ev.overallScore} max={100} size="lg" label={`Overall ${ev.overallScore} out of 100`} /></div>
            </>
          )}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">A draft to learn from, not an official grade. Your guide makes the final decision.</p>
        </div>
        <div className="min-w-0">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h4>
          <p className="mt-2 max-w-prose break-words text-[15px] leading-7 text-foreground/90">{ev.summary}</p>
        </div>
      </div>

      {/* Criteria: scannable rows; feedback and evidence open on demand. */}
      {ev.criteria.length > 0 && (
        <div className="border-b p-5 md:p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-sm font-semibold text-primary">Scores by rubric criterion</h4>
            <p className="text-xs text-muted-foreground">Open a criterion to read its feedback and evidence.</p>
          </div>
          <ul className="divide-y rounded-xl border" data-testid="ai-criteria">
            {ev.criteria.map((c, i) => (
              <li key={i}>
                <details className="group">
                  <summary className="grid min-h-12 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:grid-cols-[minmax(0,1fr)_minmax(8rem,14rem)_3.5rem_1.25rem] [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 break-words text-sm font-medium text-primary">{c.criterion}</span>
                    <span className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto"><ScoreBar value={c.score} max={c.maxScore} label={`${c.score} out of ${c.maxScore}`} /></span>
                    <span className="text-right text-sm font-semibold tabular-nums text-primary">{c.score}<span className="font-normal text-muted-foreground">/{c.maxScore}</span></span>
                    <ChevronDown aria-hidden className="hidden h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none md:block" />
                  </summary>
                  <div className="space-y-2 bg-secondary/25 px-4 pb-4 pt-3">
                    <p className="max-w-prose break-words text-sm leading-6 text-foreground/85">{c.feedback}</p>
                    {c.evidence && <p className="max-w-prose break-words border-l-2 border-accent/40 pl-3 text-xs leading-5 text-muted-foreground"><span className="font-semibold text-foreground/70">Evidence · </span>{c.evidence}</p>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Feedback lists as tabs, so the review stays short. */}
      <Tabs defaultValue="improve" className="p-5 md:p-6">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl bg-secondary/70 p-1">
          {tabs.map(({ id, label, items, Icon, iconClass }) => (
            <TabsTrigger key={id} value={id} className="min-h-10 gap-1.5 rounded-lg px-3 text-xs sm:text-sm" data-testid={`ai-tab-${id}`}>
              <Icon aria-hidden className={`h-4 w-4 ${iconClass}`} />{label}<span className="rounded-full bg-background/80 px-1.5 text-[10px] tabular-nums text-muted-foreground">{items.length}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map(({ id, items, empty }) => (
          <TabsContent key={id} value={id} className="mt-4">
            {id === 'questions' && items.length > 0 && <p className="mb-3 text-xs text-muted-foreground">Your guide may ask questions like these. Practise explaining your answers in your own words.</p>}
            <ReviewItems items={items} empty={empty} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function SubmissionDetail({ row }: { row: SubmissionRow }) {
  return (
    <div className="space-y-5 p-4 sm:p-5">
      {/* The learner's own submission, as one compact band. */}
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h4 className="text-sm font-semibold text-primary">Your submission</h4>
          <span className="text-xs text-muted-foreground">{row.files.length} {row.files.length === 1 ? 'file' : 'files'}</span>
          {row.projectUrl && validUrl(row.projectUrl) && (
            <a href={row.projectUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ExternalLink aria-hidden className="h-4 w-4" />Open project link
            </a>
          )}
        </div>
        {row.files.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {row.files.map((file) => <li key={file.id} className="min-w-0 max-w-full">
              <a href={file.downloadUrl} className="flex min-h-10 min-w-0 max-w-full items-center gap-2 rounded-lg border bg-background px-3 text-sm hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {file.isArchive ? <Archive aria-hidden className="h-4 w-4 shrink-0 text-accent" /> : <FileText aria-hidden className="h-4 w-4 shrink-0 text-accent" />}
                <span className="min-w-0 truncate font-medium text-primary">{file.fileName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{fileSize(file.size)}</span>
              </a>
            </li>)}
          </ul>
        ) : <p className="mt-2 text-sm text-muted-foreground">No files were attached.</p>}
        {row.reflection && (
          <details className="mt-3 rounded-xl bg-secondary/40 px-3 py-2">
            <summary className="min-h-8 cursor-pointer py-1 text-sm font-semibold text-primary">Your reflection</summary>
            <p className="mt-1 max-w-prose whitespace-pre-wrap break-words pb-2 text-sm leading-6 text-foreground/85">{row.reflection}</p>
          </details>
        )}
        {!row.review && <p className="mt-3 text-sm text-muted-foreground">Your mentor will review this work. This is a submission, not approval or certification.</p>}
      </div>
      {row.review && <AiReviewPanel review={row.review} />}
    </div>
  );
}

function SubmissionsTable({ rows, openRow, onToggle }: { rows: SubmissionRow[]; openRow: string | null; onToggle: (key: string) => void }) {
  const ready = rows.filter((r) => r.review?.status === 'ready' && r.review.evaluation).length;
  const pending = rows.filter((r) => r.review?.status === 'pending').length;
  return (
    <section className="space-y-3" aria-labelledby="submissions-heading">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="submissions-heading" className="font-display text-xl font-semibold text-primary">Your submissions</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Open a row to see its files, your reflection and the AI review.</p>
        </div>
        <p className="text-sm text-muted-foreground" data-testid="submissions-summary">
          {rows.length} submitted · {ready} AI {ready === 1 ? 'review' : 'reviews'} ready{pending ? ` · ${pending} in progress` : ''}
        </p>
      </div>
      <div className="ink-card overflow-hidden">
        <table className="w-full border-collapse text-left max-md:block md:table-fixed" data-testid="table-submissions">
          <thead className="bg-secondary/50 text-xs text-muted-foreground max-md:sr-only">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Project</th>
              <th scope="col" className="w-36 px-4 py-3 font-medium">Submitted</th>
              <th scope="col" className="w-20 px-4 py-3 font-medium">Files</th>
              <th scope="col" className="w-44 px-4 py-3 font-medium">AI review</th>
              <th scope="col" className="w-28 px-4 py-3 font-medium"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          {rows.map((row) => {
            const open = openRow === row.key;
            const detailId = `submission-detail-${row.key.replace(':', '-')}`;
            return (
              <tbody key={row.key} className="border-t first:border-t-0 max-md:block" data-testid={`submission-row-${row.key}`}>
                <tr className={`max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:p-4 ${open ? 'bg-secondary/30' : ''}`}>
                  <td className="px-4 py-3 align-top max-md:col-span-2 max-md:p-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-accent">{row.kind === 'guide' ? 'Guide project' : 'Pathway reflection'}</p>
                    <p className="break-words font-semibold text-primary">{row.title}</p>
                    <p className="break-words text-xs text-muted-foreground">{row.course} · {row.status}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top text-sm max-md:col-start-1 max-md:row-start-2 max-md:p-0 max-md:text-xs max-md:text-muted-foreground">
                    <span className="md:hidden">Submitted </span>{row.submittedAt ? displayDate(row.submittedAt) : '—'}{row.version > 1 ? ` · v${row.version}` : ''}
                  </td>
                  <td className="px-4 py-3 align-top text-sm max-md:col-start-2 max-md:row-start-2 max-md:p-0 max-md:text-right max-md:text-xs max-md:text-muted-foreground">
                    {row.files.length}<span className="md:hidden"> {row.files.length === 1 ? 'file' : 'files'}</span>
                  </td>
                  <td className="px-4 py-3 align-top max-md:col-start-1 max-md:row-start-3 max-md:self-center max-md:p-0 max-md:pt-1">
                    <ReviewCell review={row.review} />
                  </td>
                  <td className="px-4 py-2 text-right align-top max-md:col-start-2 max-md:row-start-3 max-md:p-0 max-md:pt-1">
                    <Button type="button" variant={open ? 'secondary' : 'outline'} size="sm" className="min-h-10" aria-expanded={open} aria-controls={detailId} onClick={() => onToggle(row.key)} data-testid={`button-toggle-${row.key}`}>
                      {open ? 'Hide' : 'View'}<ChevronDown aria-hidden className={`ml-1.5 h-4 w-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
                    </Button>
                  </td>
                </tr>
                {open && (
                  <tr id={detailId} className="max-md:block">
                    <td colSpan={5} className="border-t bg-background/60 p-0 max-md:block"><SubmissionDetail row={row} /></td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
    </section>
  );
}

function ProjectCard({ e, onSubmitted }: { e: Enrollment; onSubmitted?: (enrollmentId: string) => void }) {
  const [url, setUrl] = useState(e.projectUrl);
  const [refl, setRefl] = useState(e.reflection);
  const [files, setFiles] = useState<File[]>([]);
  const upd = useUpdateEnrollment();
  const requestUpload = useRequestPortfolioUpload();
  const inval = useInvalidateAll();
  const { toast } = useToast();
  const [mode, setMode] = useState<'draft' | 'submit' | null>(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const [fileError, setFileError] = useState('');
  const [coach, setCoach] = useState(false);
  const p = progressOf(e);
  const submitted = statusLabel(e.status) === 'Awaiting mentor review';
  const savedFileBytes = e.portfolioFiles.reduce((total, file) => total + file.size, 0);
  const urlIsValidOrEmpty = !url.trim() || validUrl(url.trim());
  const hasProjectEvidence = (url.trim().length > 0 && validUrl(url.trim())) || files.length > 0 || e.portfolioFiles.length > 0;
  const checks = [
    { ok: urlIsValidOrEmpty && hasProjectEvidence, l: 'A valid project link or at least one uploaded file' },
    { ok: refl.trim().length >= 30, l: `Reflection of at least 30 characters (${refl.trim().length})` },
    { ok: e.loggedHours >= e.hours, l: `Logged hours ${e.loggedHours}/${e.hours}` },
    { ok: p.done === p.mods.length && p.mods.length > 0, l: `All applicable modules done (${p.done}/${p.mods.length})` },
  ];
  const ready = checks.every((c) => c.ok);

  const choosePortfolioFiles = (selected: FileList | null) => {
    const next = [...(selected ?? [])];
    setFileError('');
    if (e.portfolioFiles.length + next.length > maxPortfolioFiles) {
      setFileError(`This pathway has reached its ${maxPortfolioFiles}-file limit. You can still update the reflection or project link.`);
      return;
    }
    if (next.length > 5) { setFileError('Choose up to five files, or one ZIP archive at a time.'); return; }
    if (next.some((file) => file.size < 1 || file.size > maxFileBytes)) { setFileError('Each file must be smaller than 25 MB.'); return; }
    if (savedFileBytes + next.reduce((total, file) => total + file.size, 0) > maxPortfolioBytes) {
      setFileError('All files for this pathway must stay within 100 MB.');
      return;
    }
    if (next.reduce((total, file) => total + file.size, 0) > maxTotalBytes) { setFileError('New uploads must stay within 40 MB per save.'); return; }
    if (next.some((file) => !supportedExtensions.has(fileExtension(file.name)))) { setFileError('That file type is not supported.'); return; }
    if (next.some((file) => fileExtension(file.name) === '.zip') && next.length > 1) { setFileError('Upload a ZIP archive by itself, or choose several individual files.'); return; }
    setFiles(next);
  };

  const save = async (submit: boolean) => {
    setFileError('');
    if (url.trim() && !validUrl(url.trim())) {
      setFileError('Enter a valid http:// or https:// project link, or clear the field and upload files instead.');
      return;
    }
    setMode(submit ? 'submit' : 'draft');
    try {
      const uploadTokens: string[] = [];
      for (let index = 0; index < files.length; index++) {
        const file = files[index]!;
        const extension = fileExtension(file.name);
        const contentType = (file.type || fileMimeFallback[extension] || 'application/octet-stream').toLowerCase();
        setUploadProgress(`Uploading ${index + 1} of ${files.length}…`);
        const upload = await requestUpload.mutateAsync({
          id: e.id,
          data: { fileName: file.name, contentType, size: file.size },
        });
        const response = await fetch(upload.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: file,
        });
        if (!response.ok) throw new Error(`Could not upload ${file.name}. Please try again.`);
        uploadTokens.push(upload.uploadToken);
      }
      setUploadProgress(submit ? 'Sending your work for review…' : 'Saving your reflection…');
      await upd.mutateAsync({
        id: e.id,
        data: { projectUrl: url.trim(), reflection: refl, uploadTokens, submit },
      });
      await inval();
      setFiles([]);
      toast({ title: submit ? 'Sent for mentor review' : 'Draft saved', description: submit ? 'Your mentor will review it. This is not automatic grading or approval.' : undefined });
      if (submit) onSubmitted?.(e.id);
    } catch (err) {
      toast({ title: 'Could not save', description: errMsg(err), variant: 'destructive' });
    } finally {
      setMode(null);
      setUploadProgress('');
    }
  };

  return (
    <section className="ink-card rise grid gap-6 p-6 lg:grid-cols-[1.4fr_1fr]" data-testid={`project-${e.id}`}>
      <div className="space-y-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{e.hours}-hour pathway · {statusLabel(e.status)}</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-primary">{e.course.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Deliverable: {e.course.deliverable}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`url-${e.id}`}>Repository or project URL</Label>
          <Input id={`url-${e.id}`} value={url} onChange={(ev) => setUrl(ev.target.value)} placeholder="https://github.com/you/project" disabled={submitted} maxLength={2000} data-testid={`input-url-${e.id}`} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`refl-${e.id}`}>Reflection</Label>
          <Textarea id={`refl-${e.id}`} value={refl} onChange={(ev) => setRefl(ev.target.value)} rows={7} maxLength={12000} disabled={submitted} placeholder="What did you build, what broke, what would you do differently? Bangla or English is fine." data-testid={`input-reflection-${e.id}`} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`portfolio-files-${e.id}`}>Project files <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <label htmlFor={`portfolio-files-${e.id}`} className={`flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-background px-3 py-4 text-center transition-colors hover:border-primary/50 hover:bg-secondary/40 ${submitted ? 'pointer-events-none opacity-60' : ''}`}>
            <UploadCloud className="h-6 w-6 text-accent" />
            <span className="mt-1 text-sm font-semibold text-primary">Choose files or a ZIP archive</span>
            <span className="mt-1 text-xs text-muted-foreground">Up to five files or one ZIP · 25 MB per file · 40 MB per save</span>
          </label>
          <input
            id={`portfolio-files-${e.id}`}
            type="file"
            multiple
            accept=".zip,.pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.java,.c,.h,.cpp,.hpp,.cs,.go,.rs,.php,.rb,.sh,.sql,.ipynb,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx"
            className="sr-only"
            onChange={(event) => { choosePortfolioFiles(event.currentTarget.files); event.currentTarget.value = ''; }}
            disabled={submitted || !!mode}
            data-testid={`input-portfolio-files-${e.id}`}
          />
          {e.portfolioFiles.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-xs font-semibold text-muted-foreground">Saved files · {e.portfolioFiles.length}/{maxPortfolioFiles}</p>
              {e.portfolioFiles.map((file) => (
                <a key={file.id} href={file.downloadUrl} className="flex min-h-10 items-center gap-2 rounded-lg bg-secondary/60 px-3 text-sm hover:bg-secondary" data-testid={`link-portfolio-file-${file.id}`}>
                  {file.isArchive ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                  <span className="min-w-0 flex-1 truncate">{file.fileName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                </a>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {files.map((file, index) => (
                <div key={`${file.name}-${file.size}-${file.lastModified}`} className="flex min-h-10 items-center gap-2 rounded-lg border border-dashed border-border px-3 text-sm">
                  {fileExtension(file.name) === '.zip' ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                  <button type="button" aria-label={`Remove ${file.name}`} className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} disabled={!!mode} data-testid={`button-remove-portfolio-file-${e.id}-${index}`}><X className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}
          {fileError && <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{fileError}</p>}
          {uploadProgress && <p role="status" className="text-xs text-muted-foreground">{uploadProgress}</p>}
        </div>
      </div>
      <div className="rounded-2xl bg-secondary/60 p-5">
        <h3 className="font-display text-lg font-semibold text-primary">Ready for your mentor?</h3>
        <ul className="mt-3 space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.l} className={`flex items-start gap-2 ${c.ok ? '' : 'text-muted-foreground'}`}>
              {c.ok ? <Check className="mt-0.5 h-4 w-4 text-accent" /> : <Circle className="mt-0.5 h-4 w-4" />}{c.l}
            </li>
          ))}
        </ul>
        {submitted ? (
          <p className="mt-5 rounded-xl bg-primary p-3 text-sm text-primary-foreground" data-testid={`status-submitted-${e.id}`}>Awaiting mentor review. This is a submission, not approval or certification.</p>
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="outline" onClick={() => save(false)} disabled={!!mode} data-testid={`button-save-draft-${e.id}`}>{mode === 'draft' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save draft</Button>
            <Button onClick={() => save(true)} disabled={!ready || !!mode} className="bg-accent hover:bg-accent/90" data-testid={`button-submit-${e.id}`}>{mode === 'submit' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Submit for mentor review</Button>
            {!ready && <p className="text-xs text-muted-foreground">Finish the checklist to submit. You can save a draft anytime.</p>}
          </div>
        )}
        <div className="mt-4"><CoachToggle open={coach} onClick={() => setCoach((o) => !o)} label="Feedback on this draft" testId={`button-coach-project-${e.id}`} /></div>
      </div>
      {coach && (
        <div className="lg:col-span-2">
          <Coach
            contextKey={`project:${e.id}`}
            contextLabel={`Project draft · ${e.course.title}`}
            courseId={e.course.id}
            tool="review"
            moves={[
              { id: 'reflection', level: 'Reflect', label: 'Feedback on my reflection', request: 'Give formative feedback on my current reflection draft against the deliverable: what is specific and strong, what is vague, and two questions that would push it toward analysis. Do not rewrite it for me.' },
              { id: 'deliverable', level: 'Apply', label: 'Does my description fit the deliverable?', request: 'Compare what my reflection says I built with the stated deliverable. List gaps I should check or explain. You cannot see my repository; base this only on my written text.' },
              { id: 'viva', level: 'Analyse', label: 'One viva question', tool: 'viva', request: 'Based only on my reflection text, ask me one probing viva question a mentor might ask about this project. Wait for my answer.' },
            ]}
            getContext={() => [
              `Internship: ${e.course.title}`,
              `Deliverable: ${e.course.deliverable}`,
              `Status: ${statusLabel(e.status)}. Modules ${p.done}/${p.mods.length}. Hours ${e.loggedHours}/${e.hours}.`,
              `Project link entered (as text only; the coach has NOT opened it and must not claim to have seen its contents): ${url.trim() || '(none yet)'}`,
              `Attached project files (file contents are NOT visible to this coach): ${[...e.portfolioFiles.map((file) => file.fileName), ...files.map((file) => file.name)].join(', ') || '(none)'}`,
              `Current reflection draft (may be unsaved):\n${refl.trim() || '(empty)'}`,
            ].join('\n')}
            intro="The coach reads your reflection text, including unsaved edits. It cannot open project links or read attached file contents."
            onClose={() => setCoach(false)}
            testId={`coach-project-${e.id}`}
          />
        </div>
      )}
    </section>
  );
}

export default function Projects() {
  useTitle('Projects');
  const { user, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<'work' | 'submissions'>('work');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const q = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const assigned = useListStudentProjectAssignments({
    query: {
      enabled: !!user && !user.isGuide && !user.isAdmin,
      refetchInterval: (query) => query.state.data?.some((project) =>
        project.latestSubmission?.evaluationStatus === 'pending') ? 12_000 : false,
    },
  });
  // Submitted work leaves "Project work" and is reviewed in "Project submissions".
  const openAssignments = assigned.data?.filter((project) => !project.latestSubmission) ?? [];
  const openPathways = q.data?.filter((enrollment) => !isPathwaySubmitted(enrollment)) ?? [];
  const rows = submissionRows(assigned.data ?? [], q.data ?? []);
  const workCount = openAssignments.length + openPathways.length;
  const showSubmission = (key: string) => { setActiveTab('submissions'); setOpenRow(key); };
  const allDone = (
    <div className="ink-card flex flex-wrap items-center gap-3 p-4" data-testid="status-all-submitted">
      <Check aria-hidden className="h-5 w-5 shrink-0 text-[hsl(var(--ledger))]" />
      <p className="min-w-0 grow basis-60 text-sm text-muted-foreground"><span className="font-semibold text-primary">Everything here is submitted.</span> Files, reflections and AI reviews are in Project submissions.</p>
      <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setActiveTab('submissions')} data-testid="button-go-submissions">View submissions</Button>
    </div>
  );

  return (
    <div>
      <PageHeader kicker="Projects" title="Show the work, then say what you learned" sub="Finish your project work, then see your submissions and their AI reviews in one place. AI reviews are drafts to learn from, not official grades." />
      {isLoading ? <CardSkeletons n={1} h="h-80" /> : !user ? <SignInWall what="manage your projects" /> : q.isLoading ? <CardSkeletons n={1} h="h-80" /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty title="No project yet" body="Projects belong to a pathway. Enroll first, then return here." action={<Button asChild data-testid="button-empty-explore"><Link href="/explore">Explore internships</Link></Button>} />
      ) : (
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'work' | 'submissions')} className="space-y-5" data-testid="tabs-student-projects">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-xl bg-secondary/70 p-1">
            <TabsTrigger value="work" className="min-h-11 gap-2 rounded-lg text-xs sm:text-sm" data-testid="tab-project-work">
              <UploadCloud className="h-4 w-4" />Project work
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] tabular-nums">{workCount}</span>
            </TabsTrigger>
            <TabsTrigger value="submissions" className="min-h-11 gap-2 rounded-lg text-xs sm:text-sm" data-testid="tab-project-submissions">
              <FileText className="h-4 w-4" />Project submissions
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] tabular-nums">{rows.length}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="work" className="space-y-8">
            {!assigned.isLoading && !assigned.error && workCount === 0 ? allDone : (
              <>
                <section className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Assigned by your guide</p>
                      <h2 className="mt-1 font-display text-2xl font-semibold text-primary">Project briefs</h2>
                    </div>
                    {openAssignments.length ? <span className="text-sm text-muted-foreground">{openAssignments.length} to submit</span> : null}
                  </div>
                  {assigned.isLoading ? <CardSkeletons n={1} h="h-72" /> : assigned.error ? (
                    <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} />
                  ) : openAssignments.length ? (
                    <div className="space-y-5">{openAssignments.map((assignment) => <AssignedProjectCard key={assignment.targetId} assignment={assignment} onSubmitted={(targetId) => showSubmission(`guide:${targetId}`)} />)}</div>
                  ) : (
                    <div className="ink-card flex items-start gap-3 p-4">
                      <FileText className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                      <div>
                        <p className="font-semibold text-primary">{assigned.data?.length ? 'All guide projects are submitted' : 'No guide-assigned projects yet'}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{assigned.data?.length ? 'You can see them, and their AI reviews, in Project submissions.' : 'When your guide assigns work, the brief and file submission form will appear here.'}</p>
                      </div>
                    </div>
                  )}
                </section>
                {openPathways.length > 0 && (
                  <section className="space-y-4">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Portfolio</p>
                      <h2 className="mt-1 font-display text-xl font-semibold text-primary">Pathway reflection</h2>
                    </div>
                    <div className="space-y-6">{openPathways.map((e) => <ProjectCard key={e.id} e={e} onSubmitted={(id) => showSubmission(`pathway:${id}`)} />)}</div>
                  </section>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="submissions" className="space-y-5">
            {assigned.isLoading ? <CardSkeletons n={1} h="h-56" /> : assigned.error ? (
              <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} />
            ) : rows.length ? (
              <SubmissionsTable rows={rows} openRow={openRow} onToggle={(key) => setOpenRow((current) => current === key ? null : key)} />
            ) : (
              <Empty title="No project submissions yet" body="When you submit a guide-assigned project or a pathway reflection, you can see it and its AI review here." action={<Button type="button" variant="outline" onClick={() => setActiveTab('work')}>Go to project work</Button>} />
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
