import { createContext, Fragment, useContext, useLayoutEffect, useRef, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, Circle, Clock3, Info, Languages, LoaderCircle, ListTree, Lock, Pencil, Send, Target } from 'lucide-react';
import { getListEnrollmentsQueryKey, useListEnrollments, useSaveStudyProgress, useTeachStudy, type CourseStudyBookLesson, type Enrollment, type StudyBookBlock, type StudyProgress, type StudyReader, type StudyOutline, type StudyOutlineModule } from '@workspace/api-client-react';
import { ShareStudy, StudyLayout } from '@/lib/study-context';
import { mergeProgress, readerKey, savedLanguage } from '@/lib/study-cache';
import { lessonOptions, outlineOptions, readerOptions } from '@/lib/study-queries';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ErrorPanel, Meter, SignInWall } from '@/components/app/bits';
import { useToast } from '@/hooks/use-toast';
import { authHref, errMsg, formatIndiaDate, useAuth, useTitle } from '@/lib/app';
import { useHere } from '@/lib/use-here';
import { BackToReel } from '@/components/reels/back-to-reel';
import { ChecklistBlock, CodeBlock, GlossaryBlock, QuizBlock, VideoBlock, defaultBlockLabels, type BlockLabels } from '@/components/study/blocks';
import { FrontMatter } from '@/components/study/front-matter';
import { AuthoredStudySection, SurveyConsentPractice } from '@/components/study/survey-html';
import { designFor, useDesignFonts, type BookDesign } from '@/components/study/designs';
import { SurveyLessonHero } from '@/components/study/designs/survey-fieldbook';
import { orderedLessons, type FlatLesson } from '@/lib/study-slides';
import { StudySlides } from '@/components/study/study-slides';
import { ReadAlong } from '@/components/study/read-along';
import { StudyLangContext, localizeDesign, studyText, useStudyText } from '@/lib/study-i18n';

type ReaderBook = StudyReader & StudyOutline;

export default function StudyPage() {
  const { courseId = '', lessonId } = useParams<{ courseId: string; lessonId?: string }>();
  const { user, isLoading } = useAuth();
  const enrollments = useListEnrollments({ query: { queryKey: getListEnrollmentsQueryKey(), enabled: !!user && !user.isGuide && !user.isAdmin } });
  const enrollment = enrollments.data?.find((entry) => entry.course.id === courseId);
  if (isLoading || enrollments.isLoading) return <ReaderSkeleton />;
  if (!user) return <SignInWall what="read the study book" />;
  if (!user.isAdmin && !user.isGuide) {
    if (enrollments.error) return <ErrorPanel error={enrollments.error} onRetry={() => enrollments.refetch()} />;
    if (!enrollment?.assignedGuide) return <><BackToReel className="mb-2" /><StudyLocked courseId={courseId} reason={enrollment ? 'guide' : 'enroll'} /></>;
  }
  return <>
    <BackToReel className="mb-2" />
    <StudyBookReader courseId={courseId} lessonId={lessonId} accountId={user.id}
      previewMode={user.isAdmin || user.isGuide} enrollment={enrollment}
      baseHref={`/study/${courseId}`} backHref={`/courses/${courseId}`} />
  </>;
}

type StudyBookReaderProps = {
  courseId: string;
  lessonId?: string;
  accountId: string;
  enrollment?: Enrollment;
  baseHref: string;
  backHref: string;
  editHref?: string;
  previewMode?: boolean;
};

const LanguagePending = createContext<string | null>(null);

export function StudyBookReader(props: StudyBookReaderProps) {
  const { courseId, accountId, enrollment } = props;
  const reader = useQuery({
    ...readerOptions(courseId, accountId, enrollment?.assignedGuide?.id),
    // Only recheck publication and progress, never poll the lesson body.
    refetchInterval: 60_000,
  });
  if (reader.error && (!reader.data || isAccessError(reader.error))) {
    return <ErrorPanel error={reader.error} onRetry={() => reader.refetch()} />;
  }
  if (!reader.data) return <ReaderSkeleton />;
  return <PublishedReader key={`${accountId}:${reader.data.editionId}`} {...props} reader={reader.data} />;
}

function isAccessError(error: unknown) {
  return [401, 403, 404].includes((error as { status?: number })?.status ?? 0);
}

function PublishedReader({ reader, courseId, lessonId, accountId, enrollment, baseHref, backHref, editHref, previewMode = false }: StudyBookReaderProps & { reader: StudyReader }) {
  const [language, setLanguage] = useState(() => savedLanguage(courseId, reader.availableLanguages));
  const [deckLessonId, setDeckLessonId] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const client = useQueryClient();
  const { toast } = useToast();
  const outline = useQuery(outlineOptions(reader, accountId, language));
  const lesson = useQuery(lessonOptions(reader, accountId, language, lessonId ?? ''));
  const book = useMemo(() => outline.data && { ...reader, ...outline.data }, [reader, outline.data]);
  const error = outline.error ?? lesson.error;
  const scroll = useRef<number | null>(null);
  useTitle(book?.title ?? 'Study book');
  const shareStudy = useContext(ShareStudy);
  useLayoutEffect(() => {
    if (previewMode || !outline.data || (lessonId && !lesson.data) || error) return;
    shareStudy({ courseId, outline: outline.data, lesson: lesson.data });
    return () => shareStudy(null);
  }, [shareStudy, courseId, previewMode, outline.data, lessonId, lesson.data, error]);

  useEffect(() => {
    if (error && 'status' in error && error.status === 409) {
      void client.invalidateQueries({ queryKey: readerKey(courseId, accountId, enrollment?.assignedGuide?.id) });
    }
  }, [error, client, courseId, accountId, enrollment?.assignedGuide?.id]);

  useEffect(() => { setDeckLessonId(null); }, [lessonId]);

  // Keep the current translation mounted until the outline, reader and visible slide are ready.
  // Ignore a late response after navigation or a different selection.
  useEffect(() => {
    if (!pending) return;
    let active = true;
    void Promise.all([
      client.fetchQuery(outlineOptions(reader, accountId, pending)),
      deckLessonId && deckLessonId !== lessonId ? client.fetchQuery(lessonOptions(reader, accountId, pending, deckLessonId)) : null,
      lessonId ? client.fetchQuery(lessonOptions(reader, accountId, pending, lessonId)) : null,
    ]).then(() => {
      if (!active) return;
      scroll.current = window.scrollY;
      try { localStorage.setItem(`adhyayaan-study-language-${courseId}`, pending); } catch { /* Session only. */ }
      setLanguage(pending);
      setPending(null);
    }, (reason) => {
      if (!active) return;
      setPending(null);
      if (reason?.status === 409 || isAccessError(reason)) {
        void client.invalidateQueries({ queryKey: ['study-reader', courseId, accountId] });
      }
      toast({ title: studyText(language).languageFailed, description: errMsg(reason), variant: 'destructive' });
    });
    return () => { active = false; };
  }, [pending, client, reader, deckLessonId, lessonId, courseId, accountId, language, toast]);

  useLayoutEffect(() => {
    if (scroll.current !== null) {
      window.scrollTo({ top: scroll.current, behavior: 'instant' });
      scroll.current = null;
    }
  }, [language]);

  useEffect(() => {
    if (!book || !lesson.data || deckLessonId || pending || error) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType?.includes('2g')) return;
    const items = orderedLessons(book);
    const index = items.findIndex((item) => item.lesson.id === lessonId);
    const next = index >= 0 && items[index + 1];
    if (!next) return;
    const timer = window.setTimeout(() => {
      void client.prefetchQuery(lessonOptions(reader, accountId, language, next.lesson.id));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [accountId, book, client, error, language, lesson.data, lessonId, pending, reader, deckLessonId]);

  const missing = lesson.error && 'status' in lesson.error && lesson.error.status === 404;
  if (outline.error || (lesson.error && !missing)) {
    return <ErrorPanel error={error} onRetry={() => {
      if (outline.error) void outline.refetch();
      if (lesson.error) void lesson.refetch();
    }} />;
  }
  if (!book || (lessonId && !lesson.data && !missing)) return <ReaderSkeleton />;
  if (!book.modules.length) return <EmptyBook courseId={courseId} />;
  const select = (value: string) => setPending(value === language ? null : value);
  const slides = <StudySlides book={book} accountId={accountId} baseHref={baseHref} lessonId={lessonId}
    deckLessonId={deckLessonId} selectLesson={setDeckLessonId} translating={!!pending}
    languageControl={<LanguageSelect languages={book.availableLanguages} language={language} onChange={select} />} />;
  return <StudyLangContext.Provider value={language}><LanguagePending.Provider value={pending}>{lessonId
    ? <LessonReader slides={slides} book={book} activeLesson={lesson.data} lessonId={lessonId} language={language} setLanguage={select} userId={previewMode ? null : accountId} enrollment={enrollment} baseHref={baseHref} editHref={editHref} previewMode={previewMode} />
    : <BookCover book={book} language={language} setLanguage={select} isSignedIn enrollment={enrollment} guideCurated={book.scope === 'guide'} baseHref={baseHref} backHref={backHref} editHref={editHref} previewMode={previewMode} />}</LanguagePending.Provider></StudyLangContext.Provider>;
}

function BookCover({ book, language, setLanguage, isSignedIn, enrollment, guideCurated, baseHref, backHref, editHref, previewMode }: { book: ReaderBook; language: string; setLanguage: (value: string) => void; isSignedIn: boolean; enrollment?: Enrollment; guideCurated: boolean; baseHref: string; backHref: string; editHref?: string; previewMode: boolean }) {
  const here = useHere();
  const t = useStudyText();
  const design = localizeDesign(designFor(book.presentation.layoutId), t);
  useDesignFonts(design);
  const items = useMemo(() => orderedLessons(book), [book]);
  const progress = useMemo(() => new Map<string, StudyProgress>(book.progress.map((entry) => [entry.lessonId, entry])), [book.progress]);
  const latest = [...book.progress].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).find((entry) => items.some((item) => item.lesson.id === entry.lessonId));
  const resume = latest ? items.find((item) => item.lesson.id === latest.lessonId) : items[0];
  const readCount = book.progress.filter((entry) => entry.read && items.some((item) => item.lesson.id === entry.lessonId)).length;
  const nextUnread = items.find((item) => !progress.get(item.lesson.id)?.read);
  const stats = {
    chapters: book.modules.length,
    chaptersDone: book.modules.filter((module) => module.lessons.length > 0 && module.lessons.every((lesson) => progress.get(lesson.id)?.read)).length,
    lessons: items.length,
    read: readCount,
    pct: items.length ? Math.round(readCount / items.length * 100) : 0,
    minutes: items.reduce((sum, item) => sum + item.lesson.minutes, 0),
    minutesLeft: items.filter((item) => !progress.get(item.lesson.id)?.read).reduce((sum, item) => sum + item.lesson.minutes, 0),
    bookmarks: items.filter((item) => progress.get(item.lesson.id)?.bookmarked).length,
    videos: items.reduce((sum, item) => sum + item.lesson.videoCount, 0),
  };
  const primaryAction = resume && <Button asChild size="lg" className="study-primary min-h-12 rounded-xl font-bold" data-testid="button-open-study-book"><Link href={`${baseHref}/${resume.lesson.id}`}>{latest ? t.resumeReading : t.startReading}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>;
  const pacingNote = previewMode ? null : enrollment
    ? <span>{t.pacingEnrolled(enrollment.hours)}</span>
    : <span>{t.readFreely} <Link href={backHref} className="font-semibold underline underline-offset-2">{t.joinPathway}</Link> {t.joinPathwayTail}</span>;
  const Cover = design.Cover;
  return (
    <main lang={language} className="study-book min-w-0" style={themeVars(book)} data-design={design.id} data-layout-id={book.presentation.layoutId} data-navigation-style={book.presentation.navigationStyle} data-display-style={book.presentation.theme.display}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-course"><ArrowLeft className="h-4 w-4 shrink-0" /><span className="truncate">{previewMode ? t.allCourseBooks : t.internshipOverview}</span></Link>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {editHref && <Button asChild type="button" variant="outline" className="min-h-11" data-testid="button-open-book-editor"><Link href={editHref}><Pencil className="mr-2 h-4 w-4" />{t.editBook}</Link></Button>}
          <LanguageSelect languages={book.availableLanguages} language={language} onChange={setLanguage} />
        </div>
      </div>

      <Cover book={book} stats={stats} primaryAction={primaryAction} contentsHref="#contents" isSignedIn={isSignedIn} previewMode={previewMode} pacingNote={pacingNote} guideCurated={guideCurated}
        nextUp={nextUnread && !previewMode ? { title: nextUnread.lesson.title, href: `${baseHref}/${nextUnread.lesson.id}` } : undefined} />

      {book.frontMatter && <FrontMatter frontMatter={book.frontMatter} title={design.beforeYouBegin} />}

      <details className="study-surface group mt-4 rounded-2xl border px-4 py-3" data-testid="text-editorial-note">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
          <Info className="h-4 w-4 shrink-0 text-accent" aria-hidden />{t.noteBeforeYouBegin}
          <span className="hidden truncate text-xs font-normal text-muted-foreground sm:inline">{t.noteHint}</span>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <p className="mt-2 whitespace-pre-line pb-1 text-sm leading-relaxed text-foreground/85">{book.editorialNote}</p>
      </details>

      <section id="contents" className="mt-7 scroll-mt-24" aria-labelledby="contents-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h2 id="contents-title" className="study-section-title font-display text-2xl font-bold text-primary">{design.contentsTitle}</h2>
          {!previewMode && <p className="text-sm text-muted-foreground">{t.pctRead(stats.pct)}</p>}
        </div>
        <ol className="study-chapters grid gap-4 md:grid-cols-2">
          {book.modules.map((module, moduleIndex) => (
            <ChapterCard key={module.id} design={design} module={module} index={moduleIndex} progress={progress} enrollment={enrollment} baseHref={baseHref}
              upNext={!previewMode && isSignedIn && !!nextUnread && module.lessons.some((lesson) => lesson.id === nextUnread.lesson.id)} />
          ))}
        </ol>
      </section>
      {!isSignedIn && <p className="mt-8 text-sm text-muted-foreground"><Link className="font-bold text-accent underline" href={authHref('login', here)}>{t.signIn}</Link> {t.signInToSaveMarks}</p>}
    </main>
  );
}

function ChapterCard({ design, module, index, progress, enrollment, baseHref, upNext }: { design: BookDesign; module: StudyOutlineModule; index: number; progress: Map<string, StudyProgress>; enrollment?: Enrollment; baseHref: string; upNext: boolean }) {
  const t = useStudyText();
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const total = module.lessons.length;
  const done = module.lessons.filter((lesson) => progress.get(lesson.id)?.read).length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const minutes = module.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const complete = total > 0 && done === total;
  return (
    <li className={`study-chapter study-surface flex h-full min-w-0 flex-col rounded-2xl border p-4 sm:p-5 ${upNext ? 'ring-2 ring-accent/30' : ''}`} aria-labelledby={`chapter-${module.id}`}>
      <div className="flex items-start gap-3">
        <span className={`study-chapter-n grid h-11 w-11 shrink-0 place-items-center rounded-xl font-display text-lg font-black ${complete ? 'bg-[hsl(var(--ledger))] text-white' : 'bg-secondary text-primary'}`} aria-hidden data-complete={complete ? 'true' : 'false'}>
          {complete ? <Check className="h-5 w-5" strokeWidth={3} /> : design.chapterLabel(index).split(/[\s_]+/).filter(Boolean).pop()?.replace(/\/$/, '') ?? String(index + 1).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold uppercase tracking-[.14em] text-accent">
            <span className="study-chapter-label">{design.chapterLabel(index)}</span>{module.extended && <span className="text-muted-foreground">{t.extended}</span>}
            {upNext && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] tracking-wider text-accent-foreground">{t.upNext}</span>}
          </p>
          <h3 id={`chapter-${module.id}`} className="mt-0.5 font-display text-lg font-bold leading-snug text-primary">{module.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t.lessonCount(total)} · {t.minutes(minutes)}</p>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-secondary/50 px-3 py-2.5" data-testid={`chapter-pacing-${module.id}`}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-foreground">{complete ? t.chapterRead : t.doneOfTotal(done, total)}</span>
          <span className="text-muted-foreground">
            {schedule ? `${t.targetWeek(weekSpan(schedule))} · ${t.byDate(formatIndiaDate(schedule.endDate))}`
              : enrollment ? t.notInPath(enrollment.hours) : `${pct}%`}
          </span>
        </div>
        <div className="mt-2"><Meter value={pct} tone="accent" /></div>
      </div>
      <ol className="mt-3 divide-y overflow-hidden rounded-xl border bg-card">
        {module.lessons.map((lesson, lessonIndex) => {
          const read = !!progress.get(lesson.id)?.read;
          return (
            <li key={lesson.id}>
              <Link href={`${baseHref}/${lesson.id}`} className="group flex min-h-14 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" data-testid={`link-lesson-${lesson.id}`}>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold ${read ? 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]' : 'bg-secondary text-primary'}`}>
                  {read ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-label={t.read} /> : lessonIndex + 1}
                </span>
                <span className="min-w-0 flex-1">
                  {design.lessonName && <span className="study-lesson-file block truncate font-mono text-[11px] text-muted-foreground">{design.lessonName(lesson.title, index, lessonIndex)}</span>}
                  <span className="block text-sm font-semibold leading-snug text-primary group-hover:text-accent">{lesson.title}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground"><Clock3 className="h-3 w-3" aria-hidden />{t.minutes(lesson.minutes)}{lesson.videoCount > 0 && ` · ${t.videoCount(lesson.videoCount)}`}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ol>
      {module.objectives.length > 0 && (
        <details className="group mt-auto pt-3">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-[hsl(var(--ledger))] [&::-webkit-details-marker]:hidden">
            <Target className="h-4 w-4" aria-hidden />{t.whatYouWillLearn(module.objectives.length)}
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-1 space-y-1.5 pl-1">
            {module.objectives.map((objective) => <li key={objective} className="flex gap-2 text-sm leading-relaxed"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden />{objective}</li>)}
          </ul>
        </details>
      )}
    </li>
  );
}

/** A thin bar at the top of the window that fills as the learner scrolls through the lesson. */
function ReadingBar() {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setPct(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
      });
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    // Reflowing a lesson changes the scroll range without a window resize.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, []);
  return <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]" aria-hidden><div className="study-reading-fill h-full origin-left bg-accent" style={{ transform: `scaleX(${pct / 100})` }} /></div>;
}

function LessonReader({ slides, book, activeLesson, lessonId, language, setLanguage, userId, enrollment, baseHref, editHref, previewMode }: { slides: ReactNode; book: ReaderBook; activeLesson?: CourseStudyBookLesson; lessonId: string; language: string; setLanguage: (value: string) => void; userId: string | null; enrollment?: Enrollment; baseHref: string; editHref?: string; previewMode: boolean }) {
  const lessons = useMemo(() => orderedLessons(book), [book]);
  const current = lessons.find((item) => item.lesson.id === lessonId);
  const t = useStudyText();
  const design = localizeDesign(designFor(book.presentation.layoutId), t);
  useDesignFonts(design);
  const { hideMenu, hideContents } = useContext(StudyLayout);
  const articleWidth = hideContents ? 'lg:max-w-none' : hideMenu ? 'xl:max-w-none' : '';
  const [tocOpen, setTocOpen] = useState(false);
  const [location, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const saveProgress = useSaveStudyProgress({ mutation: {
    onSuccess: async (saved) => {
      if (!userId) return;
      const key = readerKey(book.courseId, userId, enrollment?.assignedGuide?.id);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<StudyReader>(key, (reader) => reader && mergeProgress(reader, saved));
    },
  } });
  const progress = useMemo(() => new Map<string, StudyProgress>(book.progress.map((entry) => [entry.lessonId, entry])), [book.progress]);
  const prev = current ? lessons[current.index - 1] : undefined;
  const next = current ? lessons[current.index + 1] : undefined;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [lessonId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('[role=dialog],input,textarea,select,[contenteditable],button') || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft' && prev) navigate(`${baseHref}/${prev.lesson.id}`);
      if (event.key === 'ArrowRight' && next) navigate(`${baseHref}/${next.lesson.id}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, baseHref, navigate]);
  useEffect(() => {
    if (!userId || !activeLesson || !current) return;
    saveProgress.mutate({ courseId: book.courseId, data: { lessonId } });
    // A translation change keeps the same position and must not write again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, lessonId, book.courseId]);
  if (!current || !activeLesson) return <div className="mx-auto max-w-xl py-16 text-center"><BookOpen className="mx-auto h-8 w-8 text-accent" /><h1 className="mt-4 font-display text-3xl font-bold text-primary">{t.lessonNotFound}</h1><p className="mt-2 text-muted-foreground">{t.notInEdition}</p><Button asChild className="mt-5"><Link href={baseHref}>{t.viewContents}</Link></Button></div>;
  const { module, moduleIndex, lessonIndex } = current;
  const lesson = activeLesson;
  const marked = progress.get(lesson.id);
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const applySave = (payload: { read?: boolean; bookmarked?: boolean }, then?: () => void) => saveProgress.mutate({ courseId: book.courseId, data: { lessonId: lesson.id, ...payload } }, {
    onSuccess: () => then?.(),
    onError: (error) => toast({ title: t.saveFailed, description: errMsg(error), variant: 'destructive' }),
  });
  const canSave = !previewMode && !!userId;
  const surveyLesson = ['survey-fieldbook', 'business-ledger'].includes(design.id) && lesson.blocks.some((block) => block.type === 'html');
  const consentPractice = surveyLesson && language === 'en' && lesson.id === '01-1-l3';
  const quizIndex = lesson.blocks.findIndex((block) => block.type === 'quiz');
  const lessonActions = previewMode ? <span>{t.readOnlyPreview}</span> : userId ? <>
    <Button type="button" variant={marked?.read ? 'secondary' : 'outline'} className="min-h-10 rounded-full" onClick={() => applySave({ read: !marked?.read })} disabled={saveProgress.isPending} aria-pressed={!!marked?.read} data-testid="button-toggle-read">{marked?.read ? <Check className="mr-2 h-4 w-4" /> : <Circle className="mr-2 h-4 w-4" />}{marked?.read ? t.markedRead : t.markAsRead}</Button>
    <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => applySave({ bookmarked: !marked?.bookmarked })} disabled={saveProgress.isPending} aria-label={marked?.bookmarked ? t.removeBookmark : t.bookmarkLesson} aria-pressed={!!marked?.bookmarked} data-testid="button-toggle-bookmark">{marked?.bookmarked ? <BookmarkCheck className="h-4 w-4 text-accent" /> : <Bookmark className="h-4 w-4" />}</Button>
  </> : <Link href={authHref('login', location)} className="text-sm font-semibold text-accent underline">{t.signInToSave}</Link>;
  return <main lang={language} className={`study-book grid min-w-0 gap-7 xl:gap-9 ${hideContents ? 'grid-cols-1' : 'lg:grid-cols-[16.5rem_minmax(0,1fr)]'}`} style={themeVars(book)} data-design={design.id} data-lesson={surveyLesson ? lessonIndex + 1 : undefined} data-layout-id={book.presentation.layoutId} data-navigation-style={book.presentation.navigationStyle} data-display-style={book.presentation.theme.display}>
    <ReadingBar />
    <aside id="study-contents" className={hideContents ? 'hidden' : 'hidden lg:block'}><div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain pb-4 pr-1"><Contents design={design} book={book} lessons={lessons} current={lesson.id} progress={progress} enrollment={enrollment} baseHref={baseHref} /></div></aside>
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t.breadcrumb} className="flex min-w-0 basis-full items-center gap-1.5 text-sm text-muted-foreground sm:flex-1">
          <Link href={baseHref} className="truncate hover:text-primary">{book.title}</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="shrink-0 text-primary">{design.chapterLabel(moduleIndex)}</span>
        </nav>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {editHref && <Button asChild type="button" variant="outline" className="min-h-11" data-testid="button-open-book-editor"><Link href={editHref}><Pencil className="mr-2 h-4 w-4" />{t.editBook}</Link></Button>}
          {slides}
          <LanguageSelect languages={book.availableLanguages} language={language} onChange={setLanguage} />
          <Sheet open={tocOpen} onOpenChange={setTocOpen}><SheetTrigger asChild><Button variant="outline" aria-label={t.contents} className="min-h-11 max-sm:w-11 max-sm:px-0 lg:hidden"><ListTree className="h-4 w-4" /><span className="max-sm:sr-only">{t.contents}</span></Button></SheetTrigger><SheetContent side="left" lang={language} className="study-sheet w-[90vw] max-w-sm overflow-y-auto"><SheetHeader className="sr-only"><SheetTitle>{book.title}</SheetTitle></SheetHeader><div className="mt-6"><Contents design={design} book={book} lessons={lessons} current={lesson.id} progress={progress} enrollment={enrollment} baseHref={baseHref} onPick={() => setTocOpen(false)} /></div></SheetContent></Sheet>
        </div>
      </div>
      <article lang={language} className={`mx-auto max-w-[52rem] ${articleWidth}`} aria-labelledby="lesson-heading">
        {surveyLesson ? <>
          <SurveyLessonHero lesson={lesson} lessons={module.lessons} baseHref={baseHref} sectionLabel={design.chapterLabel(moduleIndex)} chapterTitle={module.title}
            objectives={lessonIndex === 0 ? module.objectives : undefined} actions={lessonActions} listen={<ReadAlong key={`${lesson.id}-${language}`} rootId="lesson-brief" titleId="lesson-heading" />} practiceLabel={consentPractice ? t.consentRehearsal : quizIndex >= 0 ? t.selfCheck : undefined}
            targetWeeks={schedule ? weekSpan(schedule) : undefined} />
        </> : <header className="study-lesson-head reader-paper study-surface px-5 py-6 sm:px-9 sm:py-8" data-cover-style={book.presentation.coverStyle}>
          <p className="study-lesson-kicker flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-accent">
            <span>{design.chapterLabel(moduleIndex)}</span><span aria-hidden className="text-muted-foreground">·</span><span>{t.lessonOf(design.lessonLabel(moduleIndex, lessonIndex), module.lessons.length)}</span>
          </p>
          {design.lessonName && <p className="study-lesson-file mt-1 font-mono text-xs text-muted-foreground">{design.lessonName(lesson.title, moduleIndex, lessonIndex)}</p>}
          <p className="mt-2 text-sm font-medium text-muted-foreground">{module.title}</p>
          <h1 id="lesson-heading" className="study-heading mt-1 font-display text-[clamp(1.7rem,4vw,2.4rem)] font-black leading-tight" data-testid="text-lesson-title">{lesson.title}</h1>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-foreground/80"><Clock3 className="h-3.5 w-3.5" aria-hidden />{t.minutes(lesson.minutes)}</span>
            {videoCount(lesson) > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-foreground/80">{t.videoCount(videoCount(lesson))}</span>}
            {schedule && <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--ledger-soft))] px-3 py-1 text-xs font-semibold text-[hsl(var(--ledger))]"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{t.targetWeek(weekSpan(schedule))}</span>}
            {marked?.read && <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--ledger-soft))] px-3 py-1 text-xs font-semibold text-[hsl(var(--ledger))]"><Check className="h-3.5 w-3.5" aria-hidden />{t.read}</span>}
            <span className="flex-1" />
            {lessonActions}
          </div>
        </header>}
        {lessonIndex === 0 && module.objectives.length > 0 && !surveyLesson && (<section className="mt-5 rounded-2xl border-l-4 border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft)/.65)] p-5"><h2 className="flex items-center gap-2 text-sm font-bold text-[hsl(var(--ledger))]"><Target className="h-4 w-4" aria-hidden />{t.byEndOfChapter}</h2><ul className="mt-3 space-y-2">{module.objectives.map((objective) => <li key={objective} className="flex gap-2 text-sm leading-relaxed"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" />{objective}</li>)}</ul></section>)}
        <div id={surveyLesson ? 'lesson-brief' : undefined} className="reader-prose mt-7 scroll-mt-24 space-y-7 px-1 sm:px-3">
          {lesson.blocks.map((block, index) => {
            const content = <ContentBlock block={block} index={index} labels={design.blockLabels} storageKey={`adhyayaan-check-${book.courseId}-${lesson.id}-${index}`} />;
            const key = `${lesson.id}-${language}-${index}`;
            if (consentPractice && index === 0) return <Fragment key={key}>{content}<div id="lesson-practice" className="scroll-mt-24"><SurveyConsentPractice /></div></Fragment>;
            if (surveyLesson && !consentPractice && index === quizIndex) return <div key={key} id="lesson-practice" className="scroll-mt-24">{content}</div>;
            return <Fragment key={key}>{content}</Fragment>;
          })}
        </div>
        <div className="mt-10 rounded-2xl border bg-card p-5 sm:p-7"><TeachBack courseId={book.courseId} module={module} questions={lesson.questions} language={language} userId={userId} previewMode={previewMode} /></div>
        {canSave && !marked?.read && (
          <div className="mt-8 flex flex-col items-start gap-3 rounded-2xl border border-[hsl(var(--ledger))]/30 bg-[hsl(var(--ledger-soft)/.5)] p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-finish-lesson">
            <div>
              <p className="font-semibold text-primary">{t.finished}</p>
              <p className="text-sm text-muted-foreground">{t.finishedHint}</p>
            </div>
            <Button type="button" className="min-h-11 shrink-0 rounded-xl" disabled={saveProgress.isPending} onClick={() => applySave({ read: true }, next ? () => navigate(`${baseHref}/${next.lesson.id}`) : undefined)} data-testid="button-finish-lesson">
              <Check className="mr-2 h-4 w-4" />{next ? t.markReadContinue : t.markRead}{next && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </div>
        )}
        <nav className="mt-8 grid gap-3 border-t pt-5 sm:grid-cols-2" aria-label={t.lessonNav}>
          {prev ? <Link href={`${baseHref}/${prev.lesson.id}`} className="ink-card lift group min-h-20 p-4" data-testid="link-prev-lesson"><span className="flex items-center gap-1 text-xs text-muted-foreground"><ArrowLeft className="h-3 w-3" />{t.prevLesson}</span><span className="mt-1 block font-semibold leading-snug text-primary">{prev.lesson.title}</span></Link> : <span className="hidden sm:block" />}
          {next ? <Link href={`${baseHref}/${next.lesson.id}`} className="ink-card lift group min-h-20 p-4 text-right" data-testid="link-next-lesson"><span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">{t.nextLesson}<ArrowRight className="h-3 w-3" /></span><span className="mt-1 block font-semibold leading-snug text-primary">{next.lesson.title}</span></Link> : <Link href={baseHref} className="ink-card lift flex min-h-20 items-center justify-end gap-2 p-4 text-right font-semibold text-primary"><ListTree className="h-4 w-4" />{t.backToContents}</Link>}
        </nav>
        <p className="mt-4 hidden text-center text-xs text-muted-foreground sm:block">{t.arrowKeys}</p>
      </article>
    </div>
  </main>;
}

function Contents({ design, book, lessons, current, progress, enrollment, baseHref, onPick }: { design: BookDesign; book: ReaderBook; lessons: FlatLesson[]; current: string; progress: Map<string, StudyProgress>; enrollment?: Enrollment; baseHref: string; onPick?: () => void }) {
  const t = useStudyText();
  const count = lessons.filter((item) => progress.get(item.lesson.id)?.read).length;
  return <nav aria-label={t.bookContents} data-navigation-style={book.presentation.navigationStyle} data-testid="nav-contents">
    <div className="study-surface rounded-2xl border p-4">
      <p className="text-[11px] font-bold uppercase tracking-[.18em] text-accent">{design.contentsTitle}</p>
      <Link href={baseHref} onClick={onPick} className="mt-1 block font-display text-base font-bold leading-snug text-primary hover:text-accent">{book.title}</Link>
      <div className="mt-3"><Meter value={lessons.length ? count / lessons.length * 100 : 0} tone="accent" /></div>
      <p className="mt-1.5 text-xs text-muted-foreground">{t.lessonsRead(count, lessons.length)}</p>
    </div>
    <ol className="mt-4 space-y-3">
      {book.modules.map((module, moduleIndex) => {
        const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
        const complete = module.lessons.length > 0 && module.lessons.every((lesson) => progress.get(lesson.id)?.read);
        const here = module.lessons.some((lesson) => lesson.id === current);
        return <li key={module.id}>
          <div className="flex items-start gap-2.5 px-1">
            <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold ${complete ? 'bg-[hsl(var(--ledger))] text-white' : here ? 'bg-accent text-accent-foreground' : 'bg-secondary text-primary'}`} aria-hidden>
              {complete ? <Check className="h-3 w-3" strokeWidth={3} /> : moduleIndex + 1}
            </span>
            <div className="min-w-0">
              <p className="study-toc-chapter text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{design.chapterLabel(moduleIndex)}</p>
              <p className={`text-sm leading-snug ${here ? 'font-bold text-primary' : 'font-semibold text-foreground/80'}`}>{module.title}</p>
              {schedule && <p className="mt-0.5 text-[11px] text-muted-foreground">{t.targetWeek(weekSpan(schedule))}</p>}
            </div>
          </div>
          <ul className="ml-[1.05rem] mt-1 space-y-0.5 border-l pl-2.5">
            {module.lessons.map((lesson) => {
              const on = current === lesson.id;
              const read = !!progress.get(lesson.id)?.read;
              return <li key={lesson.id}>
                <Link href={`${baseHref}/${lesson.id}`} onClick={onPick} aria-current={on ? 'page' : undefined}
                  className={`flex min-h-9 items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-primary font-semibold text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-primary'}`} data-testid={`link-toc-${lesson.id}`}>
                  {read ? <Check className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${on ? '' : 'text-[hsl(var(--ledger))]'}`} aria-label={t.read} /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-40" aria-label={t.unread} />}
                  <span>{lesson.title}</span>
                </Link>
              </li>;
            })}
          </ul>
        </li>;
      })}
    </ol>
  </nav>;
}

const weekSpan = (schedule: { startWeek: number; endWeek: number }) => schedule.startWeek === schedule.endWeek ? String(schedule.startWeek) : `${schedule.startWeek}–${schedule.endWeek}`;

function videoCount(lesson: CourseStudyBookLesson) {
  return lesson.blocks.filter((block) => block.type === 'video' && block.videoUrl).length;
}

function ContentBlock({ block, index, labels = defaultBlockLabels, storageKey }: { block: StudyBookBlock; index: number; labels?: BlockLabels; storageKey: string }) {
  const t = useStudyText();
  if (block.type === 'html' && block.html) return <AuthoredStudySection html={block.html} />;
  const heading = block.heading && <h2 className="font-display text-2xl font-bold leading-tight text-primary">{block.heading}</h2>;
  if (block.type === 'quiz') return <QuizBlock block={block} heading={heading} label={labels.quiz} />;
  if (block.type === 'glossary') return <GlossaryBlock block={block} label={labels.glossary} />;
  if (block.type === 'checklist') return <ChecklistBlock block={block} heading={heading} label={labels.checklist} storageKey={storageKey} />;
  if (block.type === 'video') return <VideoBlock block={block} label={labels.video} />;
  if (block.type === 'code') return <CodeBlock block={block} label={labels.code} />;
  if (block.type === 'callout' || block.type === 'reflection') return <aside data-content-type={block.type} data-tone={block.tone} className="study-content-block rounded-xl border-l-4 border-accent bg-secondary/70 px-5 py-4 not-prose"><p className="text-xs font-bold uppercase tracking-wider text-accent">{block.type === 'reflection' ? t.reflect : block.tone ?? t.keepInMind}</p>{heading}<div className="mt-2 space-y-2 text-base leading-relaxed">{(block.body ?? block.prompt ?? '').split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div></aside>;
  if (block.type === 'steps') return <section data-content-type="steps" className="study-content-block not-prose">{heading}<ol className="study-steps mt-3 space-y-3">{(block.steps ?? []).map((step, i) => <li key={`${index}-${i}`} className="study-step flex gap-3"><span className="study-step-n grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-primary" aria-hidden>{i + 1}</span><div className="min-w-0 pt-0.5"><p className="font-semibold text-primary">{step.title}</p><p className="mt-0.5 leading-relaxed">{step.body ?? step.description}</p></div></li>)}</ol></section>;
  if (block.type === 'list') return <section data-content-type={block.type} className="study-content-block space-y-3">{heading}{block.body && <p>{block.body}</p>}<ol className="space-y-2 pl-5">{(block.items ?? block.steps?.map((step) => `${step.title ? `${step.title}: ` : ''}${step.body ?? step.description ?? ''}`) ?? []).map((item, i) => <li key={`${index}-${i}`} className="pl-1">{item}</li>)}</ol></section>;
  if (block.type === 'table') return <section data-content-type="table" className="study-content-block not-prose min-w-0 overflow-x-auto rounded-xl border bg-card p-4">{heading}<table className="mt-3 w-full min-w-[28rem] text-left text-sm"><thead><tr>{(block.columns ?? []).map((column) => <th key={column} className="border-b px-3 py-2 font-bold text-primary">{column}</th>)}</tr></thead><tbody>{(block.rows ?? []).map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci} className="border-b px-3 py-2 align-top">{cell}</td>)}</tr>)}</tbody></table></section>;
  if (block.type === 'worked_example' || block.type === 'activity') return <section data-content-type={block.type} className="study-content-block not-prose rounded-xl border bg-[hsl(var(--ledger-soft)/.5)] p-5"><p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--ledger))]">{block.type === 'activity' ? t.practice : t.workedExample}{block.minutes ? ` · ${t.minutes(block.minutes)}` : ''}</p>{heading}<div className="mt-2 space-y-2 leading-relaxed">{(block.body ?? block.context ?? block.prompt ?? '').split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div>{block.type === 'worked_example' && (block.steps?.length ?? 0) > 0 && <ol className="mt-3 space-y-2.5">{block.steps!.map((step, i) => <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-card text-xs font-bold text-primary" aria-hidden>{i + 1}</span><div className="min-w-0"><p className="font-semibold text-primary">{step.title}</p><p className="mt-0.5 text-[15px] leading-relaxed">{step.body}</p></div></li>)}</ol>}{block.takeaway && <p className="mt-3 border-t pt-3 text-sm font-semibold">{block.takeaway}</p>}{block.deliverable && <p className="mt-2 text-sm">{t.yourOutput} {block.deliverable}</p>}</section>;
  if (block.type === 'visual') return <figure data-content-type="visual" className={`study-content-block study-visual study-visual--${block.visualKind} not-prose rounded-xl border bg-card p-4`}>
    {heading}{block.imageUrl && <img src={block.imageUrl} alt={block.altText ?? block.description ?? ''} className="mt-3 max-h-[28rem] w-full rounded-lg object-contain" loading="lazy" />}
    <figcaption className="mt-2 text-sm text-muted-foreground">{block.caption ?? block.description ?? block.altText}</figcaption>
    {block.labels && <ol className="study-diagram mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={block.altText}>{block.labels.map((label, itemIndex) => <li key={`${index}-label-${itemIndex}`} className="study-diagram-node flex min-h-14 items-center gap-3 rounded-lg border bg-background px-3 py-2 text-sm font-semibold"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary">{String(itemIndex + 1).padStart(2, '0')}</span><span>{label}</span></li>)}</ol>}
  </figure>;
  if (block.type === 'animation') return <AnimatedExplainer block={block} heading={heading} index={index} />;
  return <section data-content-type="paragraph" className="study-content-block space-y-3">{heading}{block.body && block.body.split(/\n{2,}/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}{block.prompt && <p>{block.prompt}</p>}</section>;
}

function AnimatedExplainer({ block, heading, index }: { block: StudyBookBlock; heading: ReactNode; index: number }) {
  const t = useStudyText();
  const [activeStep, setActiveStep] = useState(0);
  const steps = block.steps ?? [];
  useEffect(() => setActiveStep(0), [block.heading, steps.length]);
  const current = steps[activeStep];
  return <section data-content-type="animation" className="study-content-block study-animation not-prose rounded-xl border bg-card p-4 sm:p-5">
    {heading}
    {current ? <div className="study-animation-step mt-4 min-h-28 rounded-xl bg-secondary/65 p-4" aria-live="polite" aria-atomic="true" key={`${index}-${activeStep}`}>
      <p className="text-xs font-bold uppercase tracking-wider text-accent">{t.stepOf(activeStep + 1, steps.length)}</p>
      <h3 className="mt-1 font-display text-xl font-bold text-primary">{current.title}</h3>
      <p className="mt-2 leading-relaxed">{current.description}</p>
    </div> : <p className="mt-3 text-sm">{block.reducedMotionSummary}</p>}
    {steps.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.animationSteps}>
        {steps.map((step, stepIndex) => <button key={`${step.title}-${stepIndex}`} type="button" className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeStep === stepIndex ? 'bg-primary text-primary-foreground' : 'bg-background text-primary'}`} aria-label={t.showStep(stepIndex + 1, step.title)} aria-pressed={activeStep === stepIndex} onClick={() => setActiveStep(stepIndex)}>{stepIndex + 1}</button>)}
      </div>
      <div className="flex gap-2"><Button type="button" variant="outline" className="min-h-11" disabled={activeStep === 0} onClick={() => setActiveStep((step) => Math.max(0, step - 1))}>{t.previous}</Button><Button type="button" variant="outline" className="min-h-11" disabled={activeStep >= steps.length - 1} onClick={() => setActiveStep((step) => Math.min(steps.length - 1, step + 1))}>{t.next}</Button></div>
    </div>}
    {block.reducedMotionSummary && <p className="mt-4 border-t pt-3 text-xs leading-relaxed text-muted-foreground">{t.summary} {block.reducedMotionSummary}</p>}
  </section>;
}

function TeachBack({ courseId, module, questions, language, userId, previewMode }: { courseId: string; module: StudyOutlineModule; questions: CourseStudyBookLesson['questions']; language: string; userId: string | null; previewMode: boolean }) {
  const t = useStudyText();
  const here = useHere();
  const [level, setLevel] = useState<'understand' | 'apply' | 'analyze'>('understand');
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [verdict, setVerdict] = useState('');
  const teach = useTeachStudy();
  const { toast } = useToast();
  const prompt = questions[level];
  const submit = () => {
    if (answer.trim().length < 15 || teach.isPending) return;
    teach.mutate({ courseId, data: { moduleId: module.id, level, answer: answer.trim(), language } }, {
      onSuccess: (result) => { setFeedback(result.feedback); setVerdict(result.verdict); setAnswer(''); },
      onError: (error) => toast({ title: t.teachFailed, description: errMsg(error), variant: 'destructive' }),
    });
  };
  const stages = [{ id: 'understand' as const, label: t.stageExplain }, { id: 'apply' as const, label: t.stageApply }, { id: 'analyze' as const, label: t.stageAnalyze }];
  return <section aria-labelledby="teach-back-heading" data-testid="teach-panel"><p className="text-xs font-bold uppercase tracking-[.16em] text-accent">{t.teachKicker}</p><h2 id="teach-back-heading" className="mt-1 font-display text-2xl font-bold text-primary">{t.teachTitle}</h2><div className="mt-4 grid grid-cols-3 rounded-lg bg-secondary p-1" role="group" aria-label={t.reasoningStage}>{stages.map((stage) => <button key={stage.id} type="button" aria-pressed={level === stage.id} onClick={() => setLevel(stage.id)} className={`min-h-11 rounded-md px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${level === stage.id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>{stage.label}</button>)}</div><p className="mt-4 text-lg font-semibold leading-relaxed text-primary">{prompt}</p>
      {previewMode ? <p className="mt-4 rounded-lg bg-secondary/60 p-3 text-sm leading-relaxed text-muted-foreground">{t.teachPreview}</p> : userId ? <><label htmlFor="teach-answer" className="mt-4 block text-sm font-semibold">{t.yourReasoning}</label><textarea id="teach-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} rows={5} maxLength={4000} className="mt-2 w-full resize-y rounded-xl border bg-card p-3 text-base leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder={t.teachPlaceholder} /><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{t.charCount(answer.trim().length)}</span><Button type="button" onClick={submit} disabled={answer.trim().length < 15 || teach.isPending} className="min-h-11"><Send className="mr-2 h-4 w-4" />{teach.isPending ? t.asking : t.askReview}</Button></div></> : <p className="mt-4 text-sm text-muted-foreground"><Link href={authHref('login', here)} className="font-semibold text-accent underline">{t.signIn}</Link> {t.teachSignIn}</p>}
    {feedback && <div className="mt-5 rounded-xl border bg-secondary/60 p-4" aria-live="polite"><p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--ledger))]">{t.coaching} · {verdict}</p><p className="mt-2 whitespace-pre-line leading-relaxed">{feedback}</p></div>}
  </section>;
}

function LanguageSelect({ languages, language, onChange }: { languages: string[]; language: string; onChange: (language: string) => void }) {
  const t = useStudyText();
  const pending = useContext(LanguagePending);
  const labels: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };
  if (languages.length < 2) return null;
  return <label className="relative inline-flex min-h-11 w-32 shrink-0 items-center gap-2 rounded-xl border bg-card px-2 sm:w-36 sm:px-3 text-sm font-semibold text-primary focus-within:ring-2 focus-within:ring-ring">
    {pending ? <LoaderCircle className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden /> : <Languages className="h-4 w-4 shrink-0 text-accent" aria-hidden />}
    <span role="status" className="sr-only">{pending ? t.languageLoading : ''}</span>
    <select aria-busy={!!pending} aria-label={t.language} data-testid="select-study-language"
      className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent py-2 pr-5 focus-visible:outline-none"
      value={pending ?? language} onChange={(event) => onChange(event.target.value)}>
      {languages.map((code) => <option key={code} value={code}>{labels[code] ?? code.toUpperCase()}</option>)}
    </select>
    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted-foreground" aria-hidden />
  </label>;
}

function StudyLocked({ courseId, reason }: { courseId: string; reason: 'enroll' | 'guide' }) {
  return <section className="mx-auto max-w-xl rounded-2xl border bg-card px-6 py-12 text-center" data-testid={`status-study-locked-${reason}`}>
    <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground"><Lock className="h-5 w-5" aria-hidden /></span>
    <h1 className="mt-4 font-display text-3xl font-bold text-primary">{reason === 'enroll' ? 'Enroll to open the study book' : 'Your study book opens soon'}</h1>
    <p className="mt-3 leading-relaxed text-muted-foreground">{reason === 'enroll'
      ? 'The chapters, activities and teach-backs open once you enroll in this internship and a guide is assigned to you. The internship overview shows what the book covers.'
      : 'You are enrolled. The chapters open as soon as a guide is assigned to your internship. Until then, the internship overview shows what the book covers.'}</p>
    <Button asChild className="mt-5"><Link href={`/courses/${courseId}`}>View internship overview</Link></Button>
  </section>;
}

function EmptyBook({ courseId }: { courseId: string }) {
  return <section className="mx-auto max-w-xl rounded-2xl border bg-card px-6 py-12 text-center" data-testid="status-empty-book"><BookOpen className="mx-auto h-8 w-8 text-[hsl(var(--ledger))]" /><p className="mt-4 text-xs font-bold uppercase tracking-wider text-accent">Study book unavailable</p><h1 className="mt-2 font-display text-3xl font-bold text-primary">This course book is not ready yet</h1><p className="mt-3 leading-relaxed text-muted-foreground">Course {courseId} has no published study material yet. There are no placeholder chapters to read.</p><Button asChild variant="outline" className="mt-5"><Link href={`/courses/${courseId}`}>View internship overview</Link></Button></section>;
}

function ReaderSkeleton() {
  return <div className="mx-auto max-w-5xl space-y-5" aria-label="Loading study book"><Skeleton className="h-10 w-52" /><Skeleton className="h-64 rounded-2xl" /><div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-28" /><Skeleton className="h-28" /></div><Skeleton className="h-12" /><Skeleton className="h-52 rounded-2xl" /></div>;
}

function themeVars(book: ReaderBook): CSSProperties {
  const theme = book.presentation.theme;
  return {
    '--book-background': theme.background,
    '--book-surface': theme.surface,
    '--book-ink': theme.ink,
    '--book-accent': theme.accent,
    '--book-secondary': theme.secondary,
  } as CSSProperties;
}
