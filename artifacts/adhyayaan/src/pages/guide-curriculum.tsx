import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Check, ChevronRight, CircleAlert, Languages, LoaderCircle, LockKeyhole, Plus, Save, Send } from 'lucide-react';
import { getGetGuideStudyBookLocaleQueryKey, getGetGuideStudyBookQueryKey, getListGuideStudyBooksQueryKey, useCreateGuideStudyBookDraft, useGetGuideStudyBook, useGetGuideStudyBookLocale, useListGuideStudyBooks, usePublishGuideStudyBookDraft, useUpdateGuideStudyBookDraft, type CourseStudyBook, type GuideStudyBookEditor, type GuideStudyBookSummary, type StudyBookDraftUpdate } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorPanel } from '@/components/app/bits';
import { useToast } from '@/hooks/use-toast';
import { errMsg, useTitle } from '@/lib/app';

export default function GuideCurriculumPage() {
  const { courseId } = useParams<{ courseId?: string }>();
  const list = useListGuideStudyBooks<GuideStudyBookSummary[]>({ query: { queryKey: getListGuideStudyBooksQueryKey() } });
  const detail = useGetGuideStudyBook<GuideStudyBookEditor>(courseId ?? '', { query: { queryKey: getGetGuideStudyBookQueryKey(courseId ?? ''), enabled: !!courseId } });
  const [language, setLanguage] = useState('en');
  const localized = useGetGuideStudyBookLocale<GuideStudyBookEditor>(courseId ?? '', language, { query: { queryKey: getGetGuideStudyBookLocaleQueryKey(courseId ?? '', language), enabled: !!courseId && language !== 'en' } });
  useTitle(courseId ? 'Guide curriculum editor' : 'Guide curriculum');
  if (!courseId) return <CurriculumList query={list} />;
  if (detail.isLoading) return <EditorSkeleton />;
  if (detail.error) return <ErrorPanel error={detail.error} onRetry={() => detail.refetch()} />;
  const editor = language === 'en' ? detail.data : localized.data;
  if (language !== 'en' && localized.isLoading) return <EditorSkeleton />;
  if (language !== 'en' && localized.error) return <ErrorPanel error={localized.error} onRetry={() => localized.refetch()} />;
  if (!editor) return <EditorSkeleton />;
  return <CurriculumEditor key={`${courseId}:${language}`} courseId={courseId} language={language} setLanguage={setLanguage} editor={editor} />;
}

function CurriculumList({ query }: { query: ReturnType<typeof useListGuideStudyBooks<GuideStudyBookSummary[]>> }) {
  if (query.isLoading) return <div className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-12 w-1/2" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>;
  if (query.error) return <ErrorPanel error={query.error} onRetry={() => query.refetch()} />;
  const books = query.data ?? [];
  return <main className="mx-auto max-w-5xl min-w-0">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Guide workspace · study books</p><h1 className="mt-2 font-display text-4xl font-black text-primary sm:text-5xl">Curriculum, made local.</h1><p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">Adapt course material for your learners. Your published edition is visible only to learners assigned to you in that course.</p></div><span className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm"><LockKeyhole className="h-4 w-4 text-[hsl(var(--ledger))]" />Guide-scoped publishing</span></div>
    {books.length === 0 ? <section className="rounded-2xl border border-dashed bg-card px-6 py-14 text-center" data-testid="empty-guide-curricula"><BookOpen className="mx-auto h-9 w-9 text-[hsl(var(--ledger))]" /><h2 className="mt-4 font-display text-2xl font-bold text-primary">No course books are assigned yet</h2><p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">When a course is assigned to your guide account, its shared material and curation workspace will appear here.</p></section> : <div className="space-y-3">{books.map((book) => <Link key={book.courseId} href={`/guide/curriculum/${book.courseId}`} className="group grid min-h-28 min-w-0 items-center gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-[hsl(var(--ledger))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[1fr_auto]" data-testid={`card-guide-course-${book.courseId}`}>
      <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-accent">{book.courseId} · {book.learnerCount} assigned learners</p><h2 className="mt-1 font-display text-xl font-bold text-primary">{book.courseTitle}</h2><p className="mt-2 text-sm text-muted-foreground">Shared v{book.sharedVersion}{book.guideVersion ? ` · Published by you v${book.guideVersion}` : ' · No published guide edition'}{book.hasDraft ? ' · Draft in progress' : ''}</p><div className="mt-2 flex flex-wrap gap-1.5">{book.languageCodes.map((code) => <span key={code} className="rounded-full bg-secondary px-2 py-1 text-xs font-semibold text-secondary-foreground">{languageName(code)}</span>)}</div></div>
      <span className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground group-hover:bg-[hsl(var(--ledger))]">Open editor <ChevronRight className="h-4 w-4" /></span>
    </Link>)}</div>}
  </main>;
}

function CurriculumEditor({ courseId, language, setLanguage, editor }: { courseId: string; language: string; setLanguage: (value: string) => void; editor: GuideStudyBookEditor }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const createDraft = useCreateGuideStudyBookDraft();
  const updateDraft = useUpdateGuideStudyBookDraft();
  const publishDraft = usePublishGuideStudyBookDraft();
  const working = editor.workingCopy;
  const source = working ?? editor.shared;
  const [title, setTitle] = useState(source.title);
  const [introduction, setIntroduction] = useState(source.introduction);
  const [editorialNote, setEditorialNote] = useState(source.editorialNote);
  const [modulesJson, setModulesJson] = useState(() => JSON.stringify(source.modules, null, 2));
  const [presentationJson, setPresentationJson] = useState(() => JSON.stringify(source.presentation, null, 2));
  const [parseError, setParseError] = useState('');
  const mutationPending = createDraft.isPending || updateDraft.isPending || publishDraft.isPending;
  const dirty = title !== source.title || introduction !== source.introduction || editorialNote !== source.editorialNote || modulesJson !== JSON.stringify(source.modules, null, 2) || presentationJson !== JSON.stringify(source.presentation, null, 2);
  const languages = useMemo(() => Array.from(new Set([...editor.availableLanguages, ...editor.shared.availableLanguages, language])), [editor.availableLanguages, editor.shared.availableLanguages, language]);
  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: getGetGuideStudyBookQueryKey(courseId) }),
      qc.invalidateQueries({ queryKey: getGetGuideStudyBookLocaleQueryKey(courseId, language) }),
      qc.invalidateQueries({ queryKey: getListGuideStudyBooksQueryKey() }),
    ]);
  };
  const create = () => createDraft.mutate({ courseId }, { onSuccess: async () => {
    await invalidate();
    toast({ title: 'Draft created', description: 'Your working copy is ready to edit.' });
  }, onError: (error) => toast({ title: 'Could not create draft', description: errMsg(error), variant: 'destructive' }) });
  const parsePayload = (): StudyBookDraftUpdate | null => {
    try {
      const modules = JSON.parse(modulesJson) as CourseStudyBook['modules'];
      const presentation = JSON.parse(presentationJson) as CourseStudyBook['presentation'];
      if (!Array.isArray(modules) || modules.length === 0) throw new Error('Add at least one module.');
      if (!presentation || typeof presentation !== 'object' || !presentation.theme) throw new Error('Presentation needs a theme and display tokens.');
      setParseError('');
      return { languageCode: language, title: title.trim(), introduction: introduction.trim(), editorialNote: editorialNote.trim(), modules, presentation };
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Check the JSON for a formatting error.');
      return null;
    }
  };
  const save = () => {
    const payload = parsePayload();
    if (!payload) return;
    if (!payload.title || !payload.introduction || !payload.editorialNote) { setParseError('Title, introduction and editorial note are required.'); return; }
    updateDraft.mutate({ courseId, data: payload }, { onSuccess: async () => {
      await invalidate();
      toast({ title: 'Draft saved', description: 'Your edits are now stored in this guide’s working copy.' });
    }, onError: (error) => toast({ title: 'Draft was not saved', description: errMsg(error), variant: 'destructive' }) });
  };
  const publish = () => {
    if (!working) return;
    publishDraft.mutate({ courseId }, { onSuccess: async () => {
      await invalidate();
      toast({ title: 'Guide edition published', description: 'Only learners assigned to you in this course can see it.' });
    }, onError: (error) => toast({ title: 'Could not publish this draft', description: errMsg(error), variant: 'destructive' }) });
  };
  return <main className="mx-auto max-w-6xl min-w-0">
    <Link href="/guide/curriculum" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-curricula"><ArrowLeft className="h-4 w-4" />All course books</Link>
    <header className="mt-4 rounded-2xl bg-primary px-5 py-7 text-primary-foreground sm:px-8"><p className="text-xs font-bold uppercase tracking-[.18em] text-white/75">Guide curation · {courseId}</p><h1 className="mt-2 font-display text-3xl font-black sm:text-4xl">{editor.shared.title}</h1><p className="mt-2 max-w-2xl leading-relaxed text-white/80">Shape the learning path, chapter by chapter. The shared edition remains untouched until your guide draft is published.</p></header>
    <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4" aria-label="Publication state">
      <div><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Current state</p><p className="mt-1 inline-flex items-center gap-2 font-semibold text-primary">{working ? <><span className="rounded-full bg-[hsl(var(--turmeric)/.22)] px-2.5 py-1 text-sm text-primary">Draft · v{working.version}</span><span className="text-sm text-muted-foreground">Not visible to learners yet</span></> : <><span className="rounded-full bg-[hsl(var(--ledger-soft))] px-2.5 py-1 text-sm text-[hsl(var(--ledger))]">Published edition · shared v{editor.shared.version}</span><span className="text-sm text-muted-foreground">No unpublished draft</span></>}</p></div>
      <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-semibold"><Languages className="h-4 w-4 text-accent" /><span className="sr-only">Edit language code</span><select aria-label="Edit language code" className="max-w-[10rem] bg-transparent py-2" value={language} onChange={(event) => setLanguage(event.target.value)} data-testid="select-editor-language">{languages.map((code) => <option key={code} value={code}>{languageName(code)}</option>)}</select></label>
    </section>
    {!working && <section className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed bg-secondary/50 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-primary">Start a guide-specific draft</h2><p className="mt-1 text-sm text-muted-foreground">A copy of the shared book will open for your edits. Learners do not see drafts.</p></div><Button type="button" onClick={create} disabled={mutationPending} className="min-h-11"><Plus className="mr-2 h-4 w-4" />{createDraft.isPending ? 'Creating…' : 'Create draft'}</Button></section>}
    <div className={`mt-5 space-y-5 ${!working ? 'opacity-80' : ''}`}>
      <section className="rounded-2xl border bg-card p-5 sm:p-7"><div className="mb-5"><p className="text-xs font-bold uppercase tracking-wider text-accent">01 / Book framing</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">What learners will encounter</h2></div>
        <label htmlFor="book-title" className="mb-2 block text-sm font-semibold">Book title</label><Input id="book-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={240} disabled={!working || mutationPending} className="min-h-11" data-testid="input-book-title" />
        <label htmlFor="book-intro" className="mb-2 mt-4 block text-sm font-semibold">Introduction</label><Textarea id="book-intro" value={introduction} onChange={(event) => setIntroduction(event.target.value)} rows={4} maxLength={12000} disabled={!working || mutationPending} data-testid="input-book-introduction" />
        <label htmlFor="book-note" className="mb-2 mt-4 block text-sm font-semibold">Editorial note</label><Textarea id="book-note" value={editorialNote} onChange={(event) => setEditorialNote(event.target.value)} rows={3} maxLength={4000} disabled={!working || mutationPending} data-testid="input-editorial-note" />
      </section>
      <section className="rounded-2xl border bg-card p-5 sm:p-7"><p className="text-xs font-bold uppercase tracking-wider text-accent">02 / Teaching material</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">Chapters, lesson blocks and questions</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">Edit the structured course content as JSON. Keep lesson and module IDs stable so learner progress remains connected. Each lesson supports typed blocks and understand, apply and analyze questions.</p>
        <label htmlFor="modules-json" className="mb-2 mt-5 block text-sm font-semibold">Course modules <span className="font-normal text-muted-foreground">({source.modules.length} chapters)</span></label><Textarea id="modules-json" value={modulesJson} onChange={(event) => setModulesJson(event.target.value)} rows={24} spellCheck={false} disabled={!working || mutationPending} className="font-mono text-xs leading-relaxed" data-testid="input-course-modules" />
      </section>
      <section className="rounded-2xl border bg-card p-5 sm:p-7"><p className="text-xs font-bold uppercase tracking-wider text-accent">03 / Presentation</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">Visual language</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Choose the layout, cover and navigation pattern that fits this subject; the database-backed theme controls are saved with the edition.</p><label htmlFor="presentation-json" className="mb-2 mt-4 block text-sm font-semibold">Presentation and theme tokens</label><Textarea id="presentation-json" value={presentationJson} onChange={(event) => setPresentationJson(event.target.value)} rows={13} spellCheck={false} disabled={!working || mutationPending} className="font-mono text-xs leading-relaxed" data-testid="input-study-presentation" /></section>
    </div>
    {parseError && <p className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="status-editor-validation"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{parseError}</p>}
    <footer className="sticky bottom-0 z-10 -mx-3 mt-5 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-3 py-4 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-4">
      <p className="max-w-xl text-xs leading-relaxed text-muted-foreground"><LockKeyhole className="mr-1 inline h-3.5 w-3.5" />Publishing shares this edition only with your assigned learners in this course.</p>
      <div className="flex flex-wrap items-center justify-end gap-2">{working && dirty && <span className="max-w-40 text-xs text-muted-foreground">Save your edits before publishing.</span>}{working ? <><Button type="button" variant="outline" className="min-h-11" onClick={save} disabled={mutationPending || !dirty} data-testid="button-save-guide-draft">{updateDraft.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{updateDraft.isPending ? 'Saving…' : 'Save draft'}</Button><Button type="button" className="min-h-11" onClick={publish} disabled={mutationPending || dirty} data-testid="button-publish-guide-draft">{publishDraft.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}{publishDraft.isPending ? 'Publishing…' : 'Publish to learners'}</Button></> : <Button type="button" disabled className="min-h-11"><Check className="mr-2 h-4 w-4" />Published</Button>}</div>
    </footer>
  </main>;
}

function languageName(code: string) {
  const names: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };
  return names[code] ?? code.toUpperCase();
}

function EditorSkeleton() {
  return <div className="mx-auto max-w-5xl space-y-4" aria-label="Loading curriculum editor"><Skeleton className="h-10 w-44" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>;
}
