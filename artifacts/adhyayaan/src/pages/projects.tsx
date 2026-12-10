import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { AlertCircle, Archive, Check, Circle, ClipboardList, Clock3, FileText, Loader2, MessageCircleQuestion, Send, Sparkles, UploadCloud, X } from 'lucide-react';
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
import { CardSkeletons, Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { errMsg, progressOf, statusLabel, useAuth, useInvalidateAll, useTitle } from '@/lib/app';
import { useQueryClient } from '@tanstack/react-query';
import { FileTypeBadges, HoursTrack, ProjectStages, ProjectsIllustration, ReadinessRing, RubricDonut } from '@/components/projects/project-visuals';
import { parseRubricMarks } from '@/lib/project-rubric';
import { projectStages } from '@/lib/project-stage';
import { SubmissionsList, type SubmissionRow } from '@/components/projects/submissions';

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
const fileSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`;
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
  const [dragging, setDragging] = useState(false);
  const rubricMarks = useMemo(() => parseRubricMarks(assignment.rubric), [assignment.rubric]);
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
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5 sm:px-6 sm:pt-6">
        <div className="min-w-0 basis-72 grow">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{assignment.courseTitle}</p>
          <h2 className="mt-1 break-words font-display text-xl font-semibold text-primary sm:text-2xl">{assignment.title}</h2>
        </div>
        <span className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-primary" data-testid={`status-due-${assignment.targetId}`}>
          <Clock3 aria-hidden className="h-3.5 w-3.5 text-accent" /> Due: {displayDate(assignment.dueAt)}
        </span>
      </div>

      <div className="mx-5 mt-4 rounded-2xl border border-border/80 bg-secondary/35 p-4 sm:mx-6 sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><FileText aria-hidden className="h-4 w-4 text-accent" />Project overview</h3>
        <div className="mt-2">
          <ProjectMarkdown content={assignment.instructions} label="project description" testId={`student-project-description-${assignment.targetId}`} />
        </div>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
        <form onSubmit={submitWork} className="min-w-0 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`files-${assignment.targetId}`}>Project files</Label>
            <label
              htmlFor={`files-${assignment.targetId}`}
              onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) chooseFiles(event.dataTransfer.files); }}
              className={`flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors hover:border-primary/50 hover:bg-secondary/40 ${dragging ? 'border-primary bg-secondary/50' : 'border-border bg-background'}`}
            >
              <FileTypeBadges />
              <span className="mt-3 text-sm font-semibold text-primary">Choose files or a ZIP archive</span>
              <span className="mt-1 text-xs text-muted-foreground">Or drop them here · up to 5 files · 25 MB each · 40 MB total</span>
            </label>
            <input id={`files-${assignment.targetId}`} type="file" multiple accept=".zip,.pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.java,.c,.h,.cpp,.hpp,.cs,.go,.rs,.php,.rb,.sh,.sql,.ipynb,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx" className="sr-only" onChange={(event) => { chooseFiles(event.currentTarget.files); event.currentTarget.value = ''; }} disabled={busy} />
            {files.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {files.map((file, index) => (
                  <div key={`${file.name}-${file.size}-${file.lastModified}`} className="flex min-h-10 items-center gap-2 rounded-lg bg-secondary/60 px-3 text-sm">
                    {fileExtension(file.name) === '.zip' ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{fileSize(file.size)}</span>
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

        <aside className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid={`rubric-card-${assignment.targetId}`}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><ClipboardList aria-hidden className="h-4 w-4 text-accent" />Guide review rubric</h3>
            {rubricMarks.length > 0 ? (
              <>
                <p className="mb-3 mt-1 text-xs text-muted-foreground">Total: {rubricMarks.reduce((sum, c) => sum + c.marks, 0)} marks, split by criterion.</p>
                <RubricDonut criteria={rubricMarks} />
                <div className="mt-2">
                  <ProjectMarkdown content={assignment.rubric} label="review rubric" hidePreview testId={`student-project-rubric-${assignment.targetId}`} />
                </div>
              </>
            ) : (
              <div className="mt-2">
                <ProjectMarkdown content={assignment.rubric} label="review rubric" testId={`student-project-rubric-${assignment.targetId}`} />
              </div>
            )}
          </div>
          <div className="flex gap-4 rounded-2xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.04] p-4 sm:p-5">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles aria-hidden className="h-4 w-4 text-accent" />AI-assisted review</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Your files are checked against the guide’s rubric. You and your guide both see the AI review in Project submissions. It is a draft to learn from, not an official grade.</p>
            </div>
            <span aria-hidden className="hidden shrink-0 flex-col items-center gap-1 pt-1 sm:flex">
              <span className="flex h-7 w-10 items-center justify-center rounded-md border border-border bg-card"><FileText className="h-3.5 w-3.5 text-primary" /></span>
              <span className="h-2 w-px bg-border" />
              <span className="flex h-7 w-10 items-center justify-center rounded-md bg-[hsl(var(--ledger))]/15"><Sparkles className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" /></span>
              <span className="h-2 w-px bg-border" />
              <span className="flex h-7 w-10 items-center justify-center rounded-md border border-border bg-card"><MessageCircleQuestion className="h-3.5 w-3.5 text-accent" /></span>
            </span>
          </div>
        </aside>
      </div>
    </section>
  );
}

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
  const [dragging, setDragging] = useState(false);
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
    <section className="ink-card rise grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]" data-testid={`project-${e.id}`}>
      <div className="min-w-0 space-y-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">{e.hours}-hour pathway · {statusLabel(e.status)}</p>
          <h2 className="mt-1 break-words font-display text-xl font-semibold text-primary sm:text-2xl">{e.course.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Deliverable: {e.course.deliverable}</p>
        </div>
        <div>
          <HoursTrack logged={e.loggedHours} target={e.hours} />
          <p className="mt-1 text-xs text-muted-foreground">Hours logged in your logbook · modules done {p.done}/{p.mods.length}</p>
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
          <label
            htmlFor={`portfolio-files-${e.id}`}
            onDragOver={(event) => { event.preventDefault(); if (!submitted && !mode) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); if (!submitted && !mode) choosePortfolioFiles(event.dataTransfer.files); }}
            className={`flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-4 text-center transition-colors hover:border-primary/50 hover:bg-secondary/40 ${dragging ? 'border-primary bg-secondary/50' : 'border-border bg-background'} ${submitted ? 'pointer-events-none opacity-60' : ''}`}
          >
            <UploadCloud aria-hidden className="h-6 w-6 text-accent" />
            <span className="mt-1 text-sm font-semibold text-primary">Choose files or a ZIP archive</span>
            <span className="mt-1 text-xs text-muted-foreground">Or drop them here · up to five files or one ZIP · 25 MB per file · 40 MB per save</span>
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
      <div className="self-start rounded-2xl border border-border/80 bg-secondary/45 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-semibold text-primary">Ready for your mentor?</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{checks.filter((c) => c.ok).length} of {checks.length} checks done</p>
          </div>
          <ReadinessRing done={checks.filter((c) => c.ok).length} total={checks.length} />
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.l} className={`flex items-start gap-2 ${c.ok ? '' : 'text-muted-foreground'}`}>
              {c.ok ? <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" /> : <Circle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}<span><span className="sr-only">{c.ok ? 'Done: ' : 'To do: '}</span>{c.l}</span>
            </li>
          ))}
        </ul>
        {submitted ? (
          <p className="mt-5 rounded-xl bg-primary p-3 text-sm text-primary-foreground" data-testid={`status-submitted-${e.id}`}>Awaiting mentor review. This is a submission, not approval or certification.</p>
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="outline" className="min-h-11 bg-card" onClick={() => save(false)} disabled={!!mode} data-testid={`button-save-draft-${e.id}`}>{mode === 'draft' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save draft</Button>
            <Button onClick={() => save(true)} disabled={!ready || !!mode} className="min-h-11 bg-accent hover:bg-accent/90" data-testid={`button-submit-${e.id}`}>{mode === 'submit' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Submit for mentor review</Button>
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
      <header className="rise mb-6 grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0 max-w-2xl">
          <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Projects</p>
          <h1 className="font-display text-[clamp(2rem,8vw,3rem)] font-semibold leading-[1.05] text-primary md:text-5xl">Show the work, then say what you learned</h1>
          <p className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground">Finish your project work, then see your submissions and their AI reviews in one place. AI reviews are drafts to learn from, not official grades.</p>
        </div>
        <div className="hidden w-56 md:block lg:w-64"><ProjectsIllustration /></div>
      </header>
      {user && !user.isGuide && !user.isAdmin && assigned.data && <ProjectStages {...projectStages(assigned.data)} />}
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
              <SubmissionsList rows={rows} openRow={openRow} onToggle={(key) => setOpenRow((current) => current === key ? null : key)} />
            ) : (
              <Empty title="No project submissions yet" body="When you submit a guide-assigned project or a pathway reflection, you can see it and its AI review here." action={<Button type="button" variant="outline" onClick={() => setActiveTab('work')}>Go to project work</Button>} />
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
