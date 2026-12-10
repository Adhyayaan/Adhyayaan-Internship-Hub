import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Check, CircleAlert, Languages, LoaderCircle, LockKeyhole, Pencil, Plus, Save, Send, Trash2 } from 'lucide-react';
import { getGetGuideStudyBookLocaleQueryKey, getGetGuideStudyBookQueryKey, getListGuideStudyBooksQueryKey, useCreateGuideStudyBookDraft, useGetGuideStudyBook, useGetGuideStudyBookLocale, useListGuideStudyBooks, usePublishGuideStudyBookDraft, useUpdateGuideStudyBookDraft, type CourseStudyBook, type CourseStudyBookLesson, type CourseStudyBookModule, type GuideStudyBookEditor, type GuideStudyBookSummary, type StudyBookBlock, type StudyBookDraftUpdate } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorPanel } from '@/components/app/bits';
import { useToast } from '@/hooks/use-toast';
import { errMsg, useTitle } from '@/lib/app';
import { StudyBookReader } from '@/pages/study';

export default function GuideCurriculumPage() {
  const { courseId, lessonId } = useParams<{ courseId?: string; lessonId?: string }>();
  const [location] = useLocation();
  const list = useListGuideStudyBooks<GuideStudyBookSummary[]>({ query: { queryKey: getListGuideStudyBooksQueryKey() } });
  const detail = useGetGuideStudyBook<GuideStudyBookEditor>(courseId ?? '', { query: { queryKey: getGetGuideStudyBookQueryKey(courseId ?? ''), enabled: !!courseId } });
  const [language, setLanguage] = useState('en');
  const localized = useGetGuideStudyBookLocale<GuideStudyBookEditor>(courseId ?? '', language, { query: { queryKey: getGetGuideStudyBookLocaleQueryKey(courseId ?? '', language), enabled: !!courseId && language !== 'en' } });
  const editorMode = location.endsWith('/edit');
  useTitle(courseId ? editorMode ? 'Edit course study book' : 'Guide study book' : 'Guide curriculum');
  if (!courseId) return <CurriculumList query={list} />;
  if (detail.isLoading) return <EditorSkeleton />;
  if (detail.error) return <ErrorPanel error={detail.error} onRetry={() => detail.refetch()} />;
  const editor = language === 'en' ? detail.data : localized.data;
  if (language !== 'en' && localized.isLoading) return <EditorSkeleton />;
  if (language !== 'en' && localized.error) return <ErrorPanel error={localized.error} onRetry={() => localized.refetch()} />;
  if (!editor) return <EditorSkeleton />;
  if (!editorMode) {
    const baseHref = `/guide/curriculum/${courseId}/read`;
    return <StudyBookReader book={editor.learnerEdition} lessonId={lessonId} language={language} setLanguage={setLanguage} userId={null} isSignedIn={true} baseHref={baseHref} backHref="/guide/curriculum" editHref={`/guide/curriculum/${courseId}/edit`} previewMode />;
  }
  return <CurriculumEditor key={`${courseId}:${language}`} courseId={courseId} language={language} setLanguage={setLanguage} editor={editor} />;
}

function CurriculumList({ query }: { query: ReturnType<typeof useListGuideStudyBooks<GuideStudyBookSummary[]>> }) {
  if (query.isLoading) return <div className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-12 w-1/2" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>;
  if (query.error) return <ErrorPanel error={query.error} onRetry={() => query.refetch()} />;
  const books = query.data ?? [];
  return <main className="mx-auto max-w-5xl min-w-0">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Guide workspace · study books</p><h1 className="mt-2 font-display text-4xl font-black text-primary sm:text-5xl">Curriculum, made local.</h1><p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">Adapt course material for your learners. Your published edition is visible only to learners assigned to you in that course.</p></div><span className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm"><LockKeyhole className="h-4 w-4 text-[hsl(var(--ledger))]" />Guide-scoped publishing</span></div>
    {books.length === 0 ? <section className="rounded-2xl border border-dashed bg-card px-6 py-14 text-center" data-testid="empty-guide-curricula"><BookOpen className="mx-auto h-9 w-9 text-[hsl(var(--ledger))]" /><h2 className="mt-4 font-display text-2xl font-bold text-primary">No course books are assigned yet</h2><p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">When a course is assigned to your guide account, its shared material and curation workspace will appear here.</p></section> : <div className="space-y-3">{books.map((book) => <article key={book.courseId} className="grid min-w-0 items-center gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-[1fr_auto]" data-testid={`card-guide-course-${book.courseId}`}>
      <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-accent">{book.courseId} · {book.learnerCount} assigned learners</p><h2 className="mt-1 font-display text-xl font-bold text-primary">{book.courseTitle}</h2><p className="mt-2 text-sm text-muted-foreground">Shared v{book.sharedVersion}{book.guideVersion ? book.hasDraft ? ` · Guide edition v${book.guideVersion}` : ` · Learners see your v${book.guideVersion}` : ' · Learners see the shared edition'}{book.hasDraft ? ' · Draft in progress' : ''}</p><div className="mt-2 flex flex-wrap gap-1.5">{book.languageCodes.map((code) => <span key={code} className="rounded-full bg-secondary px-2 py-1 text-xs font-semibold text-secondary-foreground">{languageName(code)}</span>)}</div></div>
      <div className="flex flex-wrap gap-2"><Button asChild className="min-h-11" data-testid={`button-guide-read-${book.courseId}`}><Link href={`/guide/curriculum/${book.courseId}`}><BookOpen className="mr-2 h-4 w-4" />Read as learner</Link></Button><Button asChild type="button" variant="outline" className="min-h-11" data-testid={`button-guide-edit-${book.courseId}`}><Link href={`/guide/curriculum/${book.courseId}/edit`}><Pencil className="mr-2 h-4 w-4" />Edit book</Link></Button></div>
    </article>)}</div>}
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
  const [modules, setModules] = useState<CourseStudyBookModule[]>(() => JSON.parse(JSON.stringify(source.modules)) as CourseStudyBookModule[]);
  const [presentationJson, setPresentationJson] = useState(() => JSON.stringify(source.presentation, null, 2));
  const [parseError, setParseError] = useState('');
  const mutationPending = createDraft.isPending || updateDraft.isPending || publishDraft.isPending;
  const dirty = title !== source.title || introduction !== source.introduction || editorialNote !== source.editorialNote || JSON.stringify(modules) !== JSON.stringify(source.modules) || presentationJson !== JSON.stringify(source.presentation, null, 2);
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
      const presentation = JSON.parse(presentationJson) as CourseStudyBook['presentation'];
      if (!Array.isArray(modules) || modules.length === 0) throw new Error('This book must keep at least one chapter.');
      if (!sameLearningStructure(source.modules, modules)) throw new Error('Chapter and lesson order, IDs, time allocations and lesson timings must remain unchanged.');
      if (modules.some((module) => module.lessons.some((lesson) => lesson.blocks.some((block) => !isSafeMediaUrl(block.imageUrl) || !isSafeMediaUrl(block.videoUrl))))) {
        throw new Error('Media links must use HTTPS or an approved /api path. HTML and script links are not allowed.');
      }
      if (!presentation || typeof presentation !== 'object' || !presentation.theme) throw new Error('Presentation needs a theme and display tokens.');
      setParseError('');
      return { languageCode: language, title: title.trim(), introduction: introduction.trim(), editorialNote: editorialNote.trim(), modules, presentation };
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Check the advanced presentation settings.');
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
  const updateModule = (moduleIndex: number, patch: { title?: string; objectives?: string[] }) => {
    setModules((current) => current.map((module, index) => index === moduleIndex ? { ...module, ...patch, id: module.id, extended: module.extended, hours60: module.hours60, hours120: module.hours120, lessons: module.lessons } : module));
  };
  const updateLesson = (moduleIndex: number, lessonIndex: number, patch: { title?: string; questions?: CourseStudyBookLesson['questions'] }) => {
    setModules((current) => current.map((module, index) => index !== moduleIndex ? module : {
      ...module,
      lessons: module.lessons.map((lesson, li) => li === lessonIndex ? { ...lesson, ...patch, id: lesson.id, minutes: lesson.minutes, blocks: lesson.blocks } : lesson),
    }));
  };
  const updateBlock = (moduleIndex: number, lessonIndex: number, blockIndex: number, patch: Partial<StudyBookBlock>) => {
    setModules((current) => current.map((module, mi) => mi !== moduleIndex ? module : {
      ...module,
      lessons: module.lessons.map((lesson, li) => li !== lessonIndex ? lesson : {
        ...lesson,
        blocks: lesson.blocks.map((block, bi) => bi === blockIndex ? { ...block, ...patch, type: block.type } : block),
      }),
    }));
  };
  const addBlock = (moduleIndex: number, lessonIndex: number, type: StudyBookBlock['type']) => {
    setModules((current) => current.map((module, mi) => mi !== moduleIndex ? module : {
      ...module,
      lessons: module.lessons.map((lesson, li) => li !== lessonIndex ? lesson : { ...lesson, blocks: [...lesson.blocks, freshBlock(type)] }),
    }));
  };
  const removeBlock = (moduleIndex: number, lessonIndex: number, blockIndex: number) => {
    setModules((current) => current.map((module, mi) => mi !== moduleIndex ? module : {
      ...module,
      lessons: module.lessons.map((lesson, li) => li !== lessonIndex ? lesson : { ...lesson, blocks: lesson.blocks.filter((_, bi) => bi !== blockIndex) }),
    }));
  };
  return <main className="mx-auto max-w-6xl min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3"><Link href="/guide/curriculum" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-curricula"><ArrowLeft className="h-4 w-4" />All course books</Link><Button asChild type="button" variant="outline" className="min-h-11" data-testid="button-view-learner-edition"><Link href={`/guide/curriculum/${courseId}/read`}><BookOpen className="mr-2 h-4 w-4" />View learner edition</Link></Button></div>
    <header className="mt-4 rounded-2xl bg-primary px-5 py-7 text-primary-foreground sm:px-8"><p className="text-xs font-bold uppercase tracking-[.18em] text-white/75">Guide curation · {courseId}</p><h1 className="mt-2 font-display text-3xl font-black sm:text-4xl">{editor.shared.title}</h1><p className="mt-2 max-w-2xl leading-relaxed text-white/80">Shape the learning path, chapter by chapter. The shared edition remains untouched until your guide draft is published.</p></header>
    <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4" aria-label="Publication state">
      <div><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Current state</p><p className="mt-1 inline-flex items-center gap-2 font-semibold text-primary">{working ? <><span className="rounded-full bg-[hsl(var(--turmeric)/.22)] px-2.5 py-1 text-sm text-primary">Draft · v{working.version}</span><span className="text-sm text-muted-foreground">Not visible to learners yet</span></> : <><span className="rounded-full bg-[hsl(var(--ledger-soft))] px-2.5 py-1 text-sm text-[hsl(var(--ledger))]">Published edition · v{editor.learnerEdition.version}</span><span className="text-sm text-muted-foreground">{editor.learnerEdition.scope === 'guide' ? 'Learners see your edition' : 'Learners see the shared edition'} · No unpublished draft</span></>}</p></div>
      <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-semibold"><Languages className="h-4 w-4 text-accent" /><span className="sr-only">Edit language code</span><select aria-label="Edit language code" className="max-w-[10rem] bg-transparent py-2" value={language} onChange={(event) => setLanguage(event.target.value)} disabled={!!working && dirty} data-testid="select-editor-language">{languages.map((code) => <option key={code} value={code}>{languageName(code)}</option>)}</select></label>
    </section>
    {working && dirty && <p className="mt-2 text-sm text-muted-foreground">Save this language edition before switching languages.</p>}
    {!working && <section className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed bg-secondary/50 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold text-primary">Start a guide-specific draft</h2><p className="mt-1 text-sm text-muted-foreground">A copy of the current learner-visible book will open for your edits. Learners do not see drafts.</p></div><Button type="button" onClick={create} disabled={mutationPending} className="min-h-11"><Plus className="mr-2 h-4 w-4" />{createDraft.isPending ? 'Creating…' : 'Create draft'}</Button></section>}
    <div className={`mt-5 space-y-5 ${!working ? 'opacity-80' : ''}`}>
      <section className="rounded-2xl border bg-card p-5 sm:p-7"><div className="mb-5"><p className="text-xs font-bold uppercase tracking-wider text-accent">01 / Book framing</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">What learners will encounter</h2></div>
        <label htmlFor="book-title" className="mb-2 block text-sm font-semibold">Book title</label><Input id="book-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={240} disabled={!working || mutationPending} className="min-h-11" data-testid="input-book-title" />
        <label htmlFor="book-intro" className="mb-2 mt-4 block text-sm font-semibold">Introduction</label><Textarea id="book-intro" value={introduction} onChange={(event) => setIntroduction(event.target.value)} rows={4} maxLength={12000} disabled={!working || mutationPending} data-testid="input-book-introduction" />
        <label htmlFor="book-note" className="mb-2 mt-4 block text-sm font-semibold">Editorial note</label><Textarea id="book-note" value={editorialNote} onChange={(event) => setEditorialNote(event.target.value)} rows={3} maxLength={4000} disabled={!working || mutationPending} data-testid="input-editorial-note" />
      </section>
      <section className="rounded-2xl border bg-card p-4 sm:p-7"><p className="text-xs font-bold uppercase tracking-wider text-accent">02 / Learning path</p><h2 className="mt-1 font-display text-2xl font-bold text-primary">Chapters, lessons and practice</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">Edit words and teaching prompts without changing the course structure. IDs, chapter order, lesson order and learning time are protected so learner progress stays connected.</p>
        <div className="mt-5 space-y-3">
          {modules.map((module, moduleIndex) => <details key={module.id} open={moduleIndex === 0} className="overflow-hidden rounded-xl border bg-background" data-testid={`editor-module-${module.id}`}>
            <summary className="cursor-pointer list-none px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex flex-wrap items-start justify-between gap-3"><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wider text-accent">Chapter {moduleIndex + 1} · {module.extended ? 'Extended track' : 'Core track'}</span><span className="mt-1 block font-display text-lg font-bold text-primary">{module.title}</span><span className="mt-1 block text-xs text-muted-foreground">{module.lessons.length} lessons · {module.hours60} hours (60h path) · {module.hours120} hours (120h path)</span></span><span className="rounded-md bg-secondary px-2 py-1 font-mono text-xs text-muted-foreground">ID {module.id}</span></span></summary>
            <div className="space-y-5 border-t p-4 sm:p-5">
              <label className="block text-sm font-semibold">Chapter title<Input value={module.title} onChange={(event) => updateModule(moduleIndex, { title: event.target.value })} disabled={!working || mutationPending} maxLength={240} className="mt-2 min-h-11" data-testid={`input-module-title-${module.id}`} /></label>
              <div><p className="text-sm font-semibold">Learning objectives</p><p className="mt-1 text-xs text-muted-foreground">Keep each objective short and action-focused.</p><div className="mt-2 space-y-2">{module.objectives.map((objective, objectiveIndex) => <label key={`${module.id}-objective-${objectiveIndex}`} className="block text-xs font-medium text-muted-foreground">Objective {objectiveIndex + 1}<Textarea value={objective} onChange={(event) => updateModule(moduleIndex, { objectives: module.objectives.map((item, index) => index === objectiveIndex ? event.target.value : item) })} rows={2} maxLength={1200} disabled={!working || mutationPending} className="mt-1 bg-card text-sm text-foreground" data-testid={`input-objective-${module.id}-${objectiveIndex}`} /></label>)}</div></div>
              <div><h3 className="font-display text-lg font-bold text-primary">Lessons</h3><div className="mt-3 space-y-3">{module.lessons.map((lesson, lessonIndex) => <details key={lesson.id} className="rounded-xl border bg-card" data-testid={`editor-lesson-${lesson.id}`}>
                <summary className="cursor-pointer list-none px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Lesson {lessonIndex + 1} · {lesson.minutes} min · {lesson.blocks.length} content blocks</span><span className="mt-1 block font-semibold text-primary">{lesson.title}</span><span className="mt-1 inline-block rounded bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted-foreground">ID {lesson.id}</span></summary>
                <div className="space-y-5 border-t p-4">
                  <label className="block text-sm font-semibold">Lesson title<Input value={lesson.title} onChange={(event) => updateLesson(moduleIndex, lessonIndex, { title: event.target.value })} disabled={!working || mutationPending} maxLength={240} className="mt-2 min-h-11" data-testid={`input-lesson-title-${lesson.id}`} /></label>
                  <div className="rounded-lg bg-secondary/50 p-3"><p className="text-sm font-semibold text-primary">Check for understanding</p><p className="mt-1 text-xs text-muted-foreground">These prompts support different levels of thinking. Lesson and chapter structure stays fixed.</p><div className="mt-3 grid gap-3">{(['understand', 'apply', 'analyze'] as const).map((level) => <label key={level} className="block text-xs font-bold capitalize text-muted-foreground">{level}<Textarea value={lesson.questions[level]} onChange={(event) => updateLesson(moduleIndex, lessonIndex, { questions: { ...lesson.questions, [level]: event.target.value } })} rows={2} maxLength={2000} disabled={!working || mutationPending} className="mt-1 bg-card text-sm font-normal text-foreground" data-testid={`input-question-${lesson.id}-${level}`} /></label>)}</div></div>
                  <div><div className="flex flex-wrap items-end justify-between gap-2"><div><h4 className="font-semibold text-primary">Lesson content</h4><p className="mt-1 text-xs text-muted-foreground">Use plain text in standard blocks. Authored sections have a separate HTML editor.</p></div></div>
                    <div className="mt-3 space-y-3">{lesson.blocks.map((block, blockIndex) => <BlockEditor key={`${lesson.id}-${blockIndex}`} block={block} index={blockIndex} disabled={!working || mutationPending} onChange={(patch) => updateBlock(moduleIndex, lessonIndex, blockIndex, patch)} onRemove={() => removeBlock(moduleIndex, lessonIndex, blockIndex)} />)}</div>
                    <AddBlockControl disabled={!working || mutationPending} onAdd={(type) => addBlock(moduleIndex, lessonIndex, type)} />
                  </div>
                </div>
              </details>)}</div></div>
            </div>
          </details>)}
        </div>
      </section>
      <details className="rounded-2xl border bg-card p-5 sm:p-7" data-testid="advanced-presentation-settings"><summary className="cursor-pointer list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="block text-xs font-bold uppercase tracking-wider text-accent">03 / Optional advanced settings</span><span className="mt-1 block font-display text-2xl font-bold text-primary">Presentation tokens</span><span className="mt-2 block text-sm leading-relaxed text-muted-foreground">For experienced editors: change the layout, cover style, navigation style and database-backed theme tokens. Leave this section closed to keep the current look.</span></summary><label htmlFor="presentation-json" className="mb-2 mt-5 block text-sm font-semibold">Advanced presentation settings · JSON</label><Textarea id="presentation-json" value={presentationJson} onChange={(event) => setPresentationJson(event.target.value)} rows={13} spellCheck={false} disabled={!working || mutationPending} className="font-mono text-xs leading-relaxed" data-testid="input-study-presentation" /></details>
    </div>
    {parseError && <p className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="status-editor-validation"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{parseError}</p>}
    <footer className="guide-editor-footer sticky bottom-0 z-10 -mx-3 mt-5 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-4">
      <p className="max-w-xl text-xs leading-relaxed text-muted-foreground"><LockKeyhole className="mr-1 inline h-3.5 w-3.5" />Publishing shares this edition only with your assigned learners in this course.</p>
      <div className="flex flex-wrap items-center justify-end gap-2">{working && dirty && <span className="max-w-40 text-xs text-muted-foreground">Save your edits before publishing.</span>}{working ? <><Button type="button" variant="outline" className="min-h-11" onClick={save} disabled={mutationPending || !dirty} data-testid="button-save-guide-draft">{updateDraft.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{updateDraft.isPending ? 'Saving…' : 'Save draft'}</Button><Button type="button" className="min-h-11" onClick={publish} disabled={mutationPending || dirty} data-testid="button-publish-guide-draft">{publishDraft.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}{publishDraft.isPending ? 'Publishing…' : 'Publish to learners'}</Button></> : <Button type="button" disabled className="min-h-11"><Check className="mr-2 h-4 w-4" />Published</Button>}</div>
    </footer>
  </main>;
}

const BLOCK_OPTIONS: { value: StudyBookBlock['type']; label: string }[] = [
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'worked_example', label: 'Worked example' },
  { value: 'activity', label: 'Activity' },
  { value: 'visual', label: 'Visual' },
  { value: 'animation', label: 'Animation' },
  { value: 'video', label: 'Video script' },
  { value: 'reflection', label: 'Reflection' },
  { value: 'callout', label: 'Callout' },
];

function freshBlock(type: StudyBookBlock['type']): StudyBookBlock {
  switch (type) {
    case 'html': return { type, html: '<section class="fieldbook-section"><h2>New section</h2><p>Add your lesson text here.</p></section>' };
    case 'paragraph': return { type, heading: 'New section', body: 'Write a clear explanation in plain language.' };
    case 'callout': return { type, tone: 'note', heading: 'Keep in mind', body: 'Add a short note for the learner.' };
    case 'list': return { type, heading: 'Key points', items: ['Add a point'] };
    case 'steps': return { type, heading: 'Steps', steps: [{ title: 'Step 1', body: 'Describe this step.' }] };
    case 'table': return { type, heading: 'Comparison', columns: ['Item', 'Details'], rows: [['Example', 'Add details']] };
    case 'worked_example': return { type, heading: 'Worked example', context: 'Describe a fictional situation.', steps: [{ title: 'Step 1', body: 'Explain the action.' }], takeaway: 'State the key lesson.' };
    case 'activity': return { type, heading: 'Try it', prompt: 'Describe a practical task for the learner.', deliverable: 'A short practice artefact', minutes: 20 };
    case 'visual': return { type, visualKind: 'process', heading: 'Process map', description: 'Describe what this diagram teaches.', altText: 'A process map', labels: ['Start', 'Next step'] };
    case 'animation': return { type, heading: 'Process walkthrough', reducedMotionSummary: 'A short summary of the steps.', steps: [{ title: 'Step 1', description: 'Describe the first step.' }] };
    case 'video': return { type, heading: 'Teacher script', transcript: 'Write the lesson script or transcript.', durationMinutes: 2 };
    case 'reflection': return { type, heading: 'Pause and reflect', prompt: 'Ask a question that helps the learner examine their approach.' };
    case 'code': return { type, language: 'text', code: 'Add a short example.', explanation: 'Explain what the example shows.' };
    case 'quiz': return { type, heading: 'Check yourself', questions: [{ prompt: 'Write a question.', options: ['Correct answer', 'Another option'], answer: 0, explanation: 'Explain why the answer is right.' }] };
    case 'glossary': return { type, heading: 'Key terms', terms: [{ term: 'Term', definition: 'A plain-language definition.' }] };
    case 'checklist': return { type, heading: 'Checklist', items: ['Add an item to tick off'] };
  }
}

function sameLearningStructure(before: CourseStudyBookModule[], after: CourseStudyBookModule[]) {
  return before.length === after.length && before.every((module, moduleIndex) => {
    const updated = after[moduleIndex];
    return module.id === updated.id
      && module.extended === updated.extended
      && module.hours60 === updated.hours60
      && module.hours120 === updated.hours120
      && module.lessons.length === updated.lessons.length
      && module.lessons.every((lesson, lessonIndex) => lesson.id === updated.lessons[lessonIndex].id && lesson.minutes === updated.lessons[lessonIndex].minutes);
  });
}

function isSafeMediaUrl(value?: string) {
  if (!value?.trim()) return true;
  const url = value.trim();
  if (/^\/api\/[A-Za-z0-9/_?=&%-]+$/.test(url)) return true;
  return /^https:\/\/[^\s]+$/i.test(url);
}

function AddBlockControl({ disabled, onAdd }: { disabled: boolean; onAdd: (type: StudyBookBlock['type']) => void }) {
  const [type, setType] = useState<StudyBookBlock['type']>('paragraph');
  return <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-3">
    <label className="min-w-[10rem] flex-1 text-xs font-semibold text-muted-foreground">Add a content block<select value={type} onChange={(event) => setType(event.target.value as StudyBookBlock['type'])} disabled={disabled} className="mt-1 min-h-11 w-full rounded-md border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="select-new-content-block">{BLOCK_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={() => onAdd(type)} data-testid="button-add-content-block"><Plus className="mr-2 h-4 w-4" />Add block</Button>
  </div>;
}

function BlockEditor({ block, index, disabled, onChange, onRemove }: { block: StudyBookBlock; index: number; disabled: boolean; onChange: (patch: Partial<StudyBookBlock>) => void; onRemove: () => void }) {
  const title = block.type === 'html' ? 'Authored HTML' : (BLOCK_OPTIONS.find((option) => option.value === block.type)?.label ?? `Existing block · ${block.type.replaceAll('_', ' ')}`);
  const textField = (field: 'heading' | 'body' | 'context' | 'takeaway' | 'prompt' | 'deliverable' | 'description' | 'altText' | 'caption' | 'reducedMotionSummary' | 'transcript' | 'explanation', label: string, value?: string, rows = 2) => (
    <label key={field} className="block min-w-0 text-xs font-semibold text-muted-foreground">{label}<Textarea value={value ?? ''} onChange={(event) => onChange({ [field]: event.target.value })} rows={rows} maxLength={8000} disabled={disabled} className="mt-1 resize-y bg-background text-sm font-normal text-foreground" data-testid={`input-block-${index}-${field}`} /></label>
  );
  const urlField = (field: 'imageUrl' | 'videoUrl' | 'captionsUrl', label: string, value?: string) => (
    <label key={field} className="block min-w-0 text-xs font-semibold text-muted-foreground">{label}<Input type="url" value={value ?? ''} onChange={(event) => onChange({ [field]: event.target.value })} maxLength={2000} disabled={disabled} placeholder="https://…" className="mt-1 min-h-11 bg-background text-sm font-normal text-foreground" data-testid={`input-block-${index}-${field}`} /></label>
  );
  const updateStep = (stepIndex: number, field: 'title' | 'body' | 'description', value: string) => {
    const steps = [...(block.steps ?? [])];
    steps[stepIndex] = { ...steps[stepIndex], [field]: value };
    onChange({ steps });
  };
  const addStep = () => onChange({ steps: [...(block.steps ?? []), block.type === 'animation'
    ? { title: 'New step', description: 'Describe the change or action.' }
    : { title: 'New step', body: 'Describe this step.' }] });
  const removeStep = (stepIndex: number) => onChange({ steps: (block.steps ?? []).filter((_, current) => current !== stepIndex) });
  return <details className="min-w-0 rounded-xl border bg-background" data-testid={`editor-block-${index}`}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wider text-accent">Block {index + 1} · {title}</span><span className="mt-1 block truncate text-sm text-primary">{block.heading || block.body || block.prompt || block.transcript || 'Add teaching content'}</span></span><span aria-hidden className="text-muted-foreground">Edit</span></summary>
    <div className="space-y-3 border-t p-3 sm:p-4">
      {block.type === 'html' && <label className="block text-xs font-semibold text-muted-foreground">
        Section HTML
        <Textarea value={block.html ?? ''} onChange={(event) => onChange({ html: event.target.value })}
          rows={10} maxLength={48000} disabled={disabled} spellCheck={false}
          className="mt-1 resize-y bg-background font-mono text-sm font-normal text-foreground" data-testid={`input-block-${index}-html`} />
      </label>}
      {block.type === 'paragraph' && <>{textField('heading', 'Optional heading', block.heading)}{textField('body', 'Paragraph text', block.body, 5)}</>}
      {block.type === 'worked_example' && <>{textField('heading', 'Example title', block.heading)}{textField('context', 'Situation or context', block.context, 3)}<div className="space-y-2"><p className="text-xs font-semibold text-muted-foreground">Worked steps</p>{(block.steps ?? []).map((step, stepIndex) => <div key={stepIndex} className="grid min-w-0 gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0 space-y-2"><Input value={step.title ?? ''} onChange={(event) => updateStep(stepIndex, 'title', event.target.value)} disabled={disabled} maxLength={240} aria-label={`Step ${stepIndex + 1} title`} className="min-h-11" /><Textarea value={step.body ?? ''} onChange={(event) => updateStep(stepIndex, 'body', event.target.value)} disabled={disabled} rows={3} maxLength={4000} aria-label={`Step ${stepIndex + 1} explanation`} /></div><Button type="button" variant="outline" className="min-h-10" onClick={() => removeStep(stepIndex)} disabled={disabled} aria-label={`Remove step ${stepIndex + 1}`}>Remove</Button></div>)}<Button type="button" variant="outline" className="min-h-10" onClick={addStep} disabled={disabled || (block.steps?.length ?? 0) >= 8}>Add worked step</Button></div>{textField('takeaway', 'Key takeaway', block.takeaway, 3)}</>}
      {block.type === 'activity' && <>{textField('heading', 'Activity title', block.heading)}{textField('prompt', 'What the learner should do', block.prompt, 4)}{textField('body', 'Instructions', block.body, 4)}{textField('deliverable', 'Expected output', block.deliverable)}{block.minutes !== undefined && <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">Time allocation: {block.minutes} minutes · preserved</p>}</>}
      {block.type === 'visual' && <>{textField('heading', 'Visual title', block.heading)}<label className="block text-xs font-semibold text-muted-foreground">Diagram type<select value={block.visualKind ?? 'process'} onChange={(event) => onChange({ visualKind: event.target.value as StudyBookBlock['visualKind'] })} disabled={disabled} className="mt-1 min-h-11 w-full rounded-md border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{(['flow', 'comparison', 'map', 'chart', 'process'] as const).map((kind) => <option key={kind} value={kind}>{kind[0].toUpperCase() + kind.slice(1)}</option>)}</select></label>{textField('description', 'What the visual teaches', block.description, 3)}{textField('altText', 'Image description for accessibility', block.altText, 3)}{urlField('imageUrl', 'Image URL', block.imageUrl)}{textField('caption', 'Caption', block.caption)}<label className="block text-xs font-semibold text-muted-foreground">Visual labels (separate with commas)<Input value={block.labels?.join(', ') ?? ''} onChange={(event) => onChange({ labels: event.target.value.split(',').map((label) => label.trim()).filter(Boolean) })} disabled={disabled} className="mt-1 min-h-11 bg-background text-sm font-normal text-foreground" data-testid={`input-block-${index}-labels`} /></label></>}
      {block.type === 'animation' && <>{textField('heading', 'Animation title', block.heading)}{textField('reducedMotionSummary', 'Still-image / reduced-motion summary', block.reducedMotionSummary, 3)}<div className="space-y-2"><p className="text-xs font-semibold text-muted-foreground">Animated steps</p>{(block.steps ?? []).map((step, stepIndex) => <div key={stepIndex} className="grid min-w-0 gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0 space-y-2"><Input value={step.title ?? ''} onChange={(event) => updateStep(stepIndex, 'title', event.target.value)} disabled={disabled} maxLength={240} aria-label={`Animation step ${stepIndex + 1} title`} className="min-h-11" /><Textarea value={step.description ?? step.body ?? ''} onChange={(event) => updateStep(stepIndex, 'description', event.target.value)} disabled={disabled} rows={3} maxLength={4000} aria-label={`Animation step ${stepIndex + 1} description`} /></div><Button type="button" variant="outline" className="min-h-10" onClick={() => removeStep(stepIndex)} disabled={disabled || (block.steps?.length ?? 0) <= 1} aria-label={`Remove animation step ${stepIndex + 1}`}>Remove</Button></div>)}<Button type="button" variant="outline" className="min-h-10" onClick={addStep} disabled={disabled || (block.steps?.length ?? 0) >= 12}>Add animation step</Button></div></>}
      {block.type === 'video' && <>{textField('heading', 'Video title', block.heading)}{urlField('videoUrl', 'Video URL', block.videoUrl)}{urlField('captionsUrl', 'Captions file URL', block.captionsUrl)}<label className="block text-xs font-semibold text-muted-foreground">Script length in minutes<Input type="number" min={0} max={30} step={1} value={block.durationMinutes ?? 2} onChange={(event) => onChange({ durationMinutes: Number(event.target.value) })} disabled={disabled} className="mt-1 min-h-11 bg-background text-sm font-normal text-foreground" /></label>{textField('transcript', 'Video script or transcript', block.transcript, 6)}</>}
      {block.type === 'reflection' && <>{textField('heading', 'Reflection title', block.heading)}{textField('prompt', 'Reflection prompt', block.prompt, 4)}{textField('body', 'Context for reflection', block.body, 4)}{textField('takeaway', 'What to carry forward', block.takeaway, 3)}</>}
      {block.type === 'callout' && <>{textField('heading', 'Callout heading', block.heading)}<label className="block text-xs font-semibold text-muted-foreground">Callout purpose<select value={block.tone ?? 'note'} onChange={(event) => onChange({ tone: event.target.value as StudyBookBlock['tone'] })} disabled={disabled} className="mt-1 min-h-11 w-full rounded-md border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{(['note', 'safety', 'ethics', 'source'] as const).map((tone) => <option key={tone} value={tone}>{tone[0].toUpperCase() + tone.slice(1)}</option>)}</select></label>{textField('body', 'Callout text', block.body, 4)}</>}
      {block.type !== 'html' && !BLOCK_OPTIONS.some((option) => option.value === block.type) && <><p className="rounded-md bg-secondary/60 p-3 text-xs leading-relaxed text-muted-foreground">This existing {block.type.replaceAll('_', ' ')} block is kept in the book. You can edit its common text fields here; its other structured data is preserved.</p>{textField('heading', 'Heading', block.heading)}{textField('body', 'Text', block.body, 4)}{textField('prompt', 'Prompt', block.prompt, 3)}{textField('takeaway', 'Takeaway', block.takeaway, 3)}</>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><p className="text-xs text-muted-foreground">{block.type === 'html' ? 'The book theme styles this markup. Use headings, paragraphs, lists and tables.' : 'Text formatting follows the book theme.'}</p><Button type="button" variant="outline" size="sm" className="min-h-10 text-destructive hover:text-destructive" onClick={onRemove} disabled={disabled} data-testid={`button-remove-block-${index}`}><Trash2 className="mr-2 h-4 w-4" />Remove block</Button></div>
    </div>
  </details>;
}

function languageName(code: string) {
  const names: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };
  return names[code] ?? code.toUpperCase();
}

function EditorSkeleton() {
  return <div className="mx-auto max-w-5xl space-y-4" aria-label="Loading curriculum editor"><Skeleton className="h-10 w-44" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>;
}
