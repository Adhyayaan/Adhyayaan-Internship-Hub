import { useState } from 'react';
import { Link } from 'wouter';
import { AlertCircle, Archive, Check, Circle, Clock3, FileText, Loader2, Send, Sparkles, UploadCloud, X } from 'lucide-react';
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

function AssignedProjectCard({ assignment, onViewSubmission }: { assignment: StudentProjectAssignment; onViewSubmission: () => void }) {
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
  const latest = assignment.latestSubmission;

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
      toast({ title: 'Project submitted', description: 'Your guide can review the files and AI feedback draft. The AI result is not a final grade.' });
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
        {latest ? (
          <div className="flex flex-col items-start justify-center gap-3 rounded-2xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.04] p-5" data-testid={`status-project-submitted-${assignment.targetId}`}>
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[hsl(var(--ledger))]/10 text-[hsl(var(--ledger))]"><Check className="h-5 w-5" /></span>
              <div>
                <p className="font-semibold text-primary">Final submission received</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Submitted {displayDate(latest.submittedAt)}. This project allows one final submission; you can review its files and status in Project Submissions.</p>
              </div>
            </div>
            <Button type="button" variant="outline" onClick={onViewSubmission} className="min-h-11" data-testid={`button-view-project-submission-${assignment.targetId}`}>
              <FileText className="mr-2 h-4 w-4" />View Project Submissions
            </Button>
          </div>
        ) : <form onSubmit={submitWork} className="space-y-4">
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
            {latest ? 'Submit an updated version' : 'Submit project'}
          </Button>
        </form>}

        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-secondary/35 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><ClipboardListIcon />How your guide will review it</h3>
            <div className="mt-2">
              <ProjectMarkdown content={assignment.rubric} label="review rubric" testId={`student-project-rubric-${assignment.targetId}`} />
            </div>
          </div>
          <div className="rounded-xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.035] p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles className="h-4 w-4 text-accent" />AI-assisted review</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Your files are checked against the guide’s rubric. The AI feedback is shared with your guide for review; it is not an official grade or certification.</p>
            {latest && (
              <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-medium text-foreground/80">
                {latest.evaluationStatus === 'pending' ? 'Your submission is being reviewed.' : latest.evaluationStatus === 'ready' ? 'AI review is ready for your guide.' : 'Your guide can retry the AI review.'}
              </p>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function ClipboardListIcon() {
  return <FileText className="h-4 w-4 text-accent" />;
}

function SubmittedGuideProject({ assignment }: { assignment: StudentProjectAssignment }) {
  const submission = assignment.latestSubmission;
  if (!submission) return null;
  const reviewLabel = submission.evaluationStatus === 'pending'
    ? 'AI review in progress'
    : submission.evaluationStatus === 'ready'
      ? 'AI review ready for your guide'
      : 'Guide can retry AI review';
  return (
    <article className="ink-card min-w-0 overflow-hidden" data-testid={`submission-guide-project-${assignment.targetId}`}>
      <header className="flex flex-col gap-3 border-b border-border/80 bg-secondary/35 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">{assignment.courseTitle}</p>
          <h3 className="mt-1 break-words font-display text-lg font-semibold text-primary">{assignment.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">Submitted {displayDate(submission.submittedAt)}{submission.version > 1 ? ` · Version ${submission.version}` : ''}</p>
        </div>
        <div className="flex w-fit max-w-full items-center gap-2 rounded-full bg-[hsl(var(--ledger))]/10 px-3 py-1.5 text-xs font-semibold text-primary">
          <Check className="h-3.5 w-3.5 text-[hsl(var(--ledger))]" />Final submission
        </div>
      </header>
      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(240px,.8fr)]">
        <div className="min-w-0 space-y-4">
          {submission.reflection && <details className="rounded-xl border border-border bg-card p-3">
            <summary className="min-h-8 cursor-pointer text-sm font-semibold text-primary">Your reflection</summary>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-foreground/85">{submission.reflection}</p>
          </details>}
          {submission.projectUrl && validUrl(submission.projectUrl) && (
            <a href={submission.projectUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 max-w-full items-center gap-2 break-all rounded-lg border border-border bg-card px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline">
              Open project link
            </a>
          )}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Submitted files · {submission.files.length}</h4>
            {submission.files.length ? <ul className="mt-2 space-y-2">
              {submission.files.map((file) => <li key={file.id}>
                <a href={file.downloadUrl} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm hover:bg-secondary">
                  {file.isArchive ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                  <span className="min-w-0 flex-1 truncate font-medium text-primary">{file.fileName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                </a>
              </li>)}
            </ul> : <p className="mt-2 text-sm text-muted-foreground">No files were attached.</p>}
          </div>
        </div>
        <aside className="flex min-w-0 flex-col justify-center rounded-xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger))]/[0.04] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Review status</p>
          <p className="mt-2 font-semibold text-primary">{reviewLabel}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Your submitted files are saved. AI feedback is for your guide to review; it is not an official grade.</p>
        </aside>
      </div>
    </article>
  );
}

function SubmittedPathwayReflection({ enrollment }: { enrollment: Enrollment }) {
  return (
    <article className="ink-card min-w-0 overflow-hidden" data-testid={`submission-pathway-${enrollment.id}`}>
      <header className="flex flex-col gap-3 border-b border-border/80 bg-secondary/35 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[.16em] text-accent">Pathway reflection · {enrollment.hours}-hour internship</p>
          <h3 className="mt-1 break-words font-display text-lg font-semibold text-primary">{enrollment.course.title}</h3>
        </div>
        <span className="w-fit rounded-full bg-[hsl(var(--ledger))]/10 px-3 py-1.5 text-xs font-semibold text-primary">Awaiting mentor review</span>
      </header>
      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(240px,.8fr)]">
        <div className="min-w-0 space-y-4">
          {enrollment.reflection && <details className="rounded-xl border border-border bg-card p-3">
            <summary className="min-h-8 cursor-pointer text-sm font-semibold text-primary">Your reflection</summary>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-foreground/85">{enrollment.reflection}</p>
          </details>}
          {enrollment.projectUrl && validUrl(enrollment.projectUrl) && (
            <a href={enrollment.projectUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 max-w-full items-center gap-2 break-all rounded-lg border border-border bg-card px-3 text-sm font-semibold text-primary underline-offset-4 hover:underline">Open project link</a>
          )}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Submitted files · {enrollment.portfolioFiles.length}</h4>
            {enrollment.portfolioFiles.length ? <ul className="mt-2 space-y-2">
              {enrollment.portfolioFiles.map((file) => <li key={file.id}>
                <a href={file.downloadUrl} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm hover:bg-secondary">
                  {file.isArchive ? <Archive className="h-4 w-4 shrink-0 text-accent" /> : <FileText className="h-4 w-4 shrink-0 text-accent" />}
                  <span className="min-w-0 flex-1 truncate font-medium text-primary">{file.fileName}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(file.size / (1024 * 1024)).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                </a>
              </li>)}
            </ul> : <p className="mt-2 text-sm text-muted-foreground">No files were attached.</p>}
          </div>
        </div>
        <aside className="flex min-w-0 flex-col justify-center rounded-xl bg-secondary/55 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Submission status</p>
          <p className="mt-2 font-semibold text-primary">Your mentor will review this work</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">This is a submission, not approval or certification.</p>
        </aside>
      </div>
    </article>
  );
}

function ProjectCard({ e }: { e: Enrollment }) {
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
  const q = useListEnrollments({ query: { enabled: !!user, queryKey: getListEnrollmentsQueryKey() } });
  const assigned = useListStudentProjectAssignments({
    query: {
      enabled: !!user && !user.isGuide && !user.isAdmin,
      refetchInterval: (query) => query.state.data?.some((project) =>
        project.latestSubmission?.evaluationStatus === 'pending') ? 12_000 : false,
    },
  });
  const guideSubmissions = assigned.data?.filter((project) => !!project.latestSubmission) ?? [];
  const pathwaySubmissions = q.data?.filter((enrollment) =>
    ['submitted', 'completed', 'approved'].includes(enrollment.status.toLowerCase())
    && (!!enrollment.projectUrl.trim() || !!enrollment.reflection.trim() || enrollment.portfolioFiles.length > 0),
  ) ?? [];
  const submissionCount = guideSubmissions.length + pathwaySubmissions.length;

  return (
    <div>
      <PageHeader kicker="Projects" title="Show the work, then say what you learned" sub="Manage project work and review every submission in one place. AI review notes are for your guide and are not an official grade." />
      {isLoading ? <CardSkeletons n={1} h="h-80" /> : !user ? <SignInWall what="manage your projects" /> : q.isLoading ? <CardSkeletons n={1} h="h-80" /> : q.error ? <ErrorPanel error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty title="No project yet" body="Projects belong to a pathway. Enroll first, then return here." action={<Button asChild data-testid="button-empty-explore"><Link href="/explore">Explore internships</Link></Button>} />
      ) : (
        <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'work' | 'submissions')} className="space-y-5" data-testid="tabs-student-projects">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-xl bg-secondary/70 p-1">
            <TabsTrigger value="work" className="min-h-11 gap-2 rounded-lg text-xs sm:text-sm" data-testid="tab-project-work">
              <UploadCloud className="h-4 w-4" />Project work
              {assigned.data?.length ? <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] tabular-nums">{assigned.data.length}</span> : null}
            </TabsTrigger>
            <TabsTrigger value="submissions" className="min-h-11 gap-2 rounded-lg text-xs sm:text-sm" data-testid="tab-project-submissions">
              <FileText className="h-4 w-4" />Project submissions
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] tabular-nums">{submissionCount}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="work" className="space-y-8">
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Assigned by your guide</p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-primary">Project briefs</h2>
                </div>
                {assigned.data?.length ? <span className="text-sm text-muted-foreground">{assigned.data.length} assigned</span> : null}
              </div>
              {assigned.isLoading ? <CardSkeletons n={1} h="h-72" /> : assigned.error ? (
                <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} />
              ) : assigned.data?.length ? (
                <div className="space-y-5">{assigned.data.map((assignment) => <AssignedProjectCard key={assignment.targetId} assignment={assignment} onViewSubmission={() => setActiveTab('submissions')} />)}</div>
              ) : (
                <div className="ink-card flex items-start gap-3 p-4">
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                  <div><p className="font-semibold text-primary">No guide-assigned projects yet</p><p className="mt-1 text-sm text-muted-foreground">When your guide assigns work, the brief and file submission form will appear here.</p></div>
                </div>
              )}
            </section>
            <section className="space-y-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Portfolio</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-primary">Pathway reflection</h2>
              </div>
              <div className="space-y-6">{q.data.map((e) => <ProjectCard key={e.id} e={e} />)}</div>
            </section>
          </TabsContent>

          <TabsContent value="submissions" className="space-y-5">
            <section className="ink-card p-4 sm:p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">Your submission record</p>
              <h2 className="mt-1 font-display text-xl font-semibold text-primary">Project submissions</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">See the files, links and reflections you sent to your guide. Guide-assigned projects accept one final submission.</p>
            </section>
            {assigned.isLoading ? <CardSkeletons n={1} h="h-56" /> : assigned.error ? (
              <ErrorPanel error={assigned.error} onRetry={() => assigned.refetch()} />
            ) : submissionCount ? (
              <div className="space-y-5">
                {guideSubmissions.length > 0 && <section className="space-y-3" aria-labelledby="guide-submissions-heading">
                  <h3 id="guide-submissions-heading" className="font-display text-lg font-semibold text-primary">Guide-assigned projects</h3>
                  {guideSubmissions.map((assignment) => <SubmittedGuideProject key={assignment.targetId} assignment={assignment} />)}
                </section>}
                {pathwaySubmissions.length > 0 && <section className="space-y-3" aria-labelledby="pathway-submissions-heading">
                  <h3 id="pathway-submissions-heading" className="font-display text-lg font-semibold text-primary">Pathway reflections</h3>
                  {pathwaySubmissions.map((enrollment) => <SubmittedPathwayReflection key={enrollment.id} enrollment={enrollment} />)}
                </section>}
              </div>
            ) : (
              <Empty title="No project submissions yet" body="When you submit a guide-assigned project or a pathway reflection, you can review its details here." action={<Button type="button" variant="outline" onClick={() => setActiveTab('work')}>Go to project work</Button>} />
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
