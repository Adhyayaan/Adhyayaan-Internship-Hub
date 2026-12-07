import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, Circle, Clock3, Info, Languages, Layers, ListTree, LockKeyhole, Pencil, Send, Target } from 'lucide-react';
import { getGetCourseStudyBookLocaleQueryKey, getGetCourseStudyBookQueryKey, getListEnrollmentsQueryKey, useGetCourseStudyBook, useGetCourseStudyBookLocale, useListEnrollments, useSaveStudyProgress, useTeachStudy, type CourseStudyBook, type CourseStudyBookLesson, type CourseStudyBookModule, type Enrollment, type StudyBookBlock, type StudyProgress } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ErrorPanel, Meter } from '@/components/app/bits';
import { useToast } from '@/hooks/use-toast';
import { authHref, errMsg, formatIndiaDate, useAuth, useTitle } from '@/lib/app';
import { useHere } from '@/lib/use-here';

type FlatLesson = { module: CourseStudyBookModule; lesson: CourseStudyBook['modules'][number]['lessons'][number]; moduleIndex: number; lessonIndex: number; index: number };
const flatten = (book: CourseStudyBook): FlatLesson[] => book.modules.flatMap((module, moduleIndex) => module.lessons.map((lesson, lessonIndex) => ({ module, lesson, moduleIndex, lessonIndex, index: 0 }))).map((item, index) => ({ ...item, index }));

export default function StudyPage() {
  const { courseId = '', lessonId } = useParams<{ courseId: string; lessonId?: string }>();
  const { user } = useAuth();
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem(`adhyayaan-study-language-${courseId}`) ?? 'en'; } catch { return 'en'; }
  });
  useEffect(() => {
    try { localStorage.setItem(`adhyayaan-study-language-${courseId}`, language); } catch { /* Keep the selected language for this visit. */ }
  }, [courseId, language]);
  const base = useGetCourseStudyBook(courseId, { query: { queryKey: getGetCourseStudyBookQueryKey(courseId), enabled: !!courseId } });
  const localized = useGetCourseStudyBookLocale(courseId, language, { query: { queryKey: getGetCourseStudyBookLocaleQueryKey(courseId, language), enabled: !!courseId && language !== 'en' } });
  const book = language === 'en' ? base.data : localized.data;
  const query = language === 'en' ? base : localized;
  useTitle(book?.title ?? 'Study book');
  const enrollments = useListEnrollments({ query: { queryKey: getListEnrollmentsQueryKey(), enabled: !!user && !user.isGuide && !user.isAdmin } });
  const enrollment = enrollments.data?.find((entry) => entry.course.id === courseId);
  if (query.isLoading || (language !== 'en' && base.isLoading)) return <ReaderSkeleton />;
  if (query.error) return <ErrorPanel error={query.error} onRetry={() => query.refetch()} />;
  if (!book) return <EmptyBook courseId={courseId} />;
  return <StudyBookReader book={book} lessonId={lessonId} language={language} setLanguage={setLanguage} userId={user?.id ?? null} isSignedIn={!!user} enrollment={enrollment} baseHref={`/study/${courseId}`} backHref={`/courses/${courseId}`} />;
}

type StudyBookReaderProps = {
  book: CourseStudyBook;
  lessonId?: string;
  language: string;
  setLanguage: (value: string) => void;
  userId: string | null;
  isSignedIn: boolean;
  enrollment?: Enrollment;
  baseHref: string;
  backHref: string;
  editHref?: string;
  previewMode?: boolean;
};

export function StudyBookReader({ book, lessonId, language, setLanguage, userId, isSignedIn, enrollment, baseHref, backHref, editHref, previewMode = false }: StudyBookReaderProps) {
  return lessonId
    ? <LessonReader book={book} lessonId={lessonId} language={language} setLanguage={setLanguage} userId={userId} enrollment={enrollment} baseHref={baseHref} editHref={editHref} previewMode={previewMode} />
    : <BookCover book={book} language={language} setLanguage={setLanguage} isSignedIn={isSignedIn} enrollment={enrollment} guideCurated={book.scope === 'guide' || book.guideCurated} baseHref={baseHref} backHref={backHref} editHref={editHref} previewMode={previewMode} />;
}

function BookCover({ book, language, setLanguage, isSignedIn, enrollment, guideCurated, baseHref, backHref, editHref, previewMode }: { book: CourseStudyBook; language: string; setLanguage: (value: string) => void; isSignedIn: boolean; enrollment?: Enrollment; guideCurated: boolean; baseHref: string; backHref: string; editHref?: string; previewMode: boolean }) {
  const here = useHere();
  const items = useMemo(() => flatten(book), [book]);
  const progress = useMemo(() => new Map<string, StudyProgress>(book.progress.map((entry) => [entry.lessonId, entry])), [book.progress]);
  const latest = [...book.progress].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).find((entry) => items.some((item) => item.lesson.id === entry.lessonId));
  const resume = latest ? items.find((item) => item.lesson.id === latest.lessonId) : items[0];
  const readCount = book.progress.filter((entry) => entry.read && items.some((item) => item.lesson.id === entry.lessonId)).length;
  const nextUnread = items.find((item) => !progress.get(item.lesson.id)?.read);
  const minutes = items.reduce((sum, item) => sum + item.lesson.minutes, 0);
  const pct = items.length ? Math.round(readCount / items.length * 100) : 0;
  const chaptersDone = book.modules.filter((module) => module.lessons.length > 0 && module.lessons.every((lesson) => progress.get(lesson.id)?.read)).length;
  const minutesLeft = items.filter((item) => !progress.get(item.lesson.id)?.read).reduce((sum, item) => sum + item.lesson.minutes, 0);
  const bookmarks = items.filter((item) => progress.get(item.lesson.id)?.bookmarked).length;
  const availableLanguages = Array.from(new Set(['en', ...book.availableLanguages]));
  const theme = book.presentation.theme;
  const [introOpen, setIntroOpen] = useState(false);
  return (
    <main className="study-book min-w-0" style={themeVars(book)} data-layout-id={book.presentation.layoutId} data-navigation-style={book.presentation.navigationStyle} data-display-style={theme.display}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-back-course"><ArrowLeft className="h-4 w-4" />{previewMode ? 'All course books' : 'Internship overview'}</Link>
        <div className="flex flex-wrap items-center gap-2">
          {editHref && <Button asChild type="button" variant="outline" className="min-h-11" data-testid="button-open-book-editor"><Link href={editHref}><Pencil className="mr-2 h-4 w-4" />Edit book</Link></Button>}
          <LanguageSelect languages={availableLanguages} language={language} onChange={setLanguage} />
        </div>
      </div>

      <header className="study-cover relative isolate overflow-hidden rounded-[1.7rem] text-white shadow-sm" data-cover-style={book.presentation.coverStyle} style={{ backgroundColor: theme.ink }}>
        <span aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-30 blur-3xl" style={{ backgroundColor: theme.secondary }} />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: theme.accent }} />
        <div className="relative grid gap-6 px-6 py-7 sm:px-9 md:py-9 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="min-w-0">
            <p className="study-accent text-xs font-bold uppercase tracking-[.19em]" style={{ color: theme.secondary }}>Study book · Course {book.courseId}</p>
            <h1 className="mt-3 max-w-3xl font-display text-[clamp(1.85rem,4.6vw,3.1rem)] font-black leading-[1.07] tracking-tight" data-testid="text-book-title">{book.title}</h1>
            <p className={`mt-4 max-w-2xl text-[15px] leading-relaxed text-white/85 sm:text-base ${introOpen ? '' : 'line-clamp-3'}`}>{book.introduction}</p>
            {book.introduction.length > 220 && (
              <button type="button" onClick={() => setIntroOpen((o) => !o)} className="mt-1 text-sm font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" aria-expanded={introOpen}>{introOpen ? 'Show less' : 'Read more'}</button>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {resume && <Button asChild size="lg" className="min-h-12 rounded-xl bg-white font-bold text-primary hover:bg-white/90" data-testid="button-open-study-book"><Link href={`${baseHref}/${resume.lesson.id}`}>{latest ? 'Resume reading' : 'Start reading'}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>}
              <a href="#contents" className="inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"><ListTree className="h-4 w-4" />Contents</a>
            </div>
            <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">
              <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4" aria-hidden />{book.modules.length} chapters</span>
              <span className="inline-flex items-center gap-1.5"><BookOpen className="h-4 w-4" aria-hidden />{items.length} lessons</span>
              <span className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4" aria-hidden />{readingTime(minutes)} of reading</span>
            </p>
            {!previewMode && (
              <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-white/75">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" style={{ color: theme.secondary }} aria-hidden />
                {enrollment
                  ? <span>Your {enrollment.hours}-hour pathway sets a target week for each chapter.</span>
                  : <span>Read freely. <Link href={backHref} className="font-semibold text-white underline underline-offset-2">Join a 60- or 120-hour pathway</Link> to get a target week for each chapter.</span>}
              </p>
            )}
            {guideCurated && <p className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm"><LockKeyhole className="h-4 w-4" /> Guide-curated edition · shown to learners assigned to this guide</p>}
          </div>
          <div className="flex flex-col justify-center gap-5 rounded-2xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur-sm" aria-label="Reading progress">
            {previewMode ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wider text-white/70">Learner view preview</p>
                <p className="mt-2 text-sm leading-relaxed text-white/85">This read-only view does not record learner progress, bookmarks or adaptive practice.</p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <Ring value={pct} color={theme.secondary} />
                  <div className="min-w-0">
                    <p className="font-display text-2xl font-black leading-none">{readCount}<span className="text-base font-medium text-white/70"> / {items.length}</span></p>
                    <p className="mt-1 text-xs text-white/75">lessons marked read</p>
                  </div>
                </div>
                <dl className="space-y-2 border-y border-white/15 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Chapters finished</dt><dd className="font-semibold">{chaptersDone} of {book.modules.length}</dd></div>
                  <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Reading left</dt><dd className="font-semibold">{minutesLeft ? readingTime(minutesLeft) : 'None'}</dd></div>
                  <div className="flex items-center justify-between gap-2"><dt className="text-white/70">Bookmarked</dt><dd className="font-semibold">{bookmarks} {bookmarks === 1 ? 'lesson' : 'lessons'}</dd></div>
                </dl>
                {nextUnread && isSignedIn && (
                  <Link href={`${baseHref}/${nextUnread.lesson.id}`} className="block rounded-xl bg-white/10 px-3 py-2.5 text-sm transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-white/60">Up next</span>
                    <span className="mt-0.5 line-clamp-2 font-semibold leading-snug">{nextUnread.lesson.title}</span>
                  </Link>
                )}
                {!nextUnread && items.length > 0 && <p className="rounded-xl bg-white/10 px-3 py-2.5 text-sm font-semibold">Every lesson is read. Well done.</p>}
                {!isSignedIn && <p className="text-xs leading-relaxed text-white/75">Sign in to keep your place and mark lessons read.</p>}
              </>
            )}
          </div>
        </div>
      </header>

      <details className="study-surface group mt-4 rounded-2xl border px-4 py-3" data-testid="text-editorial-note">
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-bold text-primary [&::-webkit-details-marker]:hidden">
          <Info className="h-4 w-4 shrink-0 text-accent" aria-hidden />A note before you begin
          <span className="hidden truncate text-xs font-normal text-muted-foreground sm:inline">· how to use this book, sources and limits</span>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <p className="mt-2 pb-1 text-sm leading-relaxed text-foreground/85">{book.editorialNote}</p>
      </details>

      <section id="contents" className="mt-7 scroll-mt-24" aria-labelledby="contents-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h2 id="contents-title" className="font-display text-2xl font-bold text-primary">Contents</h2>
          {!previewMode && <p className="text-sm text-muted-foreground">{pct}% read</p>}
        </div>
        <ol className="grid gap-4 md:grid-cols-2">
          {book.modules.map((module, moduleIndex) => (
            <ChapterCard key={module.id} module={module} index={moduleIndex} progress={progress} enrollment={enrollment} baseHref={baseHref}
              upNext={!previewMode && isSignedIn && !!nextUnread && module.lessons.some((lesson) => lesson.id === nextUnread.lesson.id)} />
          ))}
        </ol>
      </section>
      {!isSignedIn && <p className="mt-8 text-sm text-muted-foreground"><Link className="font-bold text-accent underline" href={authHref('login', here)}>Sign in</Link> to save reading marks and bookmarks. Reading is open to everyone.</p>}
    </main>
  );
}

function readingTime(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hours`;
}

function Ring({ value, color }: { value: number; color: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid h-16 w-16 shrink-0 place-items-center" role="img" aria-label={`${value}% read`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgb(255 255 255 / .18)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
      </svg>
      <span className="text-sm font-bold" aria-hidden>{value}%</span>
    </span>
  );
}

function ChapterCard({ module, index, progress, enrollment, baseHref, upNext }: { module: CourseStudyBookModule; index: number; progress: Map<string, StudyProgress>; enrollment?: Enrollment; baseHref: string; upNext: boolean }) {
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const total = module.lessons.length;
  const done = module.lessons.filter((lesson) => progress.get(lesson.id)?.read).length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const minutes = module.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0);
  const complete = total > 0 && done === total;
  return (
    <li className={`study-surface flex h-full min-w-0 flex-col rounded-2xl border p-4 sm:p-5 ${upNext ? 'ring-2 ring-accent/30' : ''}`} aria-labelledby={`chapter-${module.id}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl font-display text-lg font-black ${complete ? 'bg-[hsl(var(--ledger))] text-white' : 'bg-secondary text-primary'}`} aria-hidden>
          {complete ? <Check className="h-5 w-5" strokeWidth={3} /> : String(index + 1).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold uppercase tracking-[.14em] text-accent">
            Chapter {String(index + 1).padStart(2, '0')}{module.extended && <span className="text-muted-foreground">· Extended</span>}
            {upNext && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] tracking-wider text-accent-foreground">Up next</span>}
          </p>
          <h3 id={`chapter-${module.id}`} className="mt-0.5 font-display text-lg font-bold leading-snug text-primary">{module.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{total} {total === 1 ? 'lesson' : 'lessons'} · {minutes} min</p>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-secondary/50 px-3 py-2.5" data-testid={`chapter-pacing-${module.id}`}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-foreground">{complete ? 'Chapter read' : `${done} of ${total} read`}</span>
          <span className="text-muted-foreground">
            {schedule ? `Target: week ${schedule.startWeek}${schedule.endWeek !== schedule.startWeek ? `–${schedule.endWeek}` : ''} · by ${formatIndiaDate(schedule.endDate)}`
              : enrollment ? `Not in your ${enrollment.hours}-hour path` : `${pct}%`}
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
                  {read ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="Read" /> : lessonIndex + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-snug text-primary group-hover:text-accent">{lesson.title}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground"><Clock3 className="h-3 w-3" aria-hidden />{lesson.minutes} min</span>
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
            <Target className="h-4 w-4" aria-hidden />What you will learn ({module.objectives.length})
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
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', measure); window.removeEventListener('resize', measure); };
  }, []);
  return <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]" aria-hidden><div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${pct / 100})` }} /></div>;
}

function LessonReader({ book, lessonId, language, setLanguage, userId, enrollment, baseHref, editHref, previewMode }: { book: CourseStudyBook; lessonId: string; language: string; setLanguage: (value: string) => void; userId: string | null; enrollment?: Enrollment; baseHref: string; editHref?: string; previewMode: boolean }) {
  const lessons = useMemo(() => flatten(book), [book]);
  const current = lessons.find((item) => item.lesson.id === lessonId);
  const [tocOpen, setTocOpen] = useState(false);
  const [location, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const saveProgress = useSaveStudyProgress();
  const progress = useMemo(() => new Map<string, StudyProgress>(book.progress.map((entry) => [entry.lessonId, entry])), [book.progress]);
  const prev = current ? lessons[current.index - 1] : undefined;
  const next = current ? lessons[current.index + 1] : undefined;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [lessonId]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('input,textarea,select,[contenteditable],button') || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft' && prev) navigate(`${baseHref}/${prev.lesson.id}`);
      if (event.key === 'ArrowRight' && next) navigate(`${baseHref}/${next.lesson.id}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, baseHref, navigate]);
  useEffect(() => {
    if (!userId || !current) return;
    saveProgress.mutate({ courseId: book.courseId, data: { lessonId } }, { onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getGetCourseStudyBookQueryKey(book.courseId) });
      queryClient.invalidateQueries({ queryKey: getGetCourseStudyBookLocaleQueryKey(book.courseId, language) });
    } });
    // Saving position is intentionally one touch per visited lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, lessonId, book.courseId]);
  if (!current) return <div className="mx-auto max-w-xl py-16 text-center"><BookOpen className="mx-auto h-8 w-8 text-accent" /><h1 className="mt-4 font-display text-3xl font-bold text-primary">Lesson not found</h1><p className="mt-2 text-muted-foreground">This page is not part of the current edition.</p><Button asChild className="mt-5"><Link href={baseHref}>View contents</Link></Button></div>;
  const { module, lesson, moduleIndex, lessonIndex } = current;
  const marked = progress.get(lesson.id);
  const schedule = enrollment?.pacing.moduleSchedule.find((item) => item.moduleId === module.id);
  const applySave = (payload: { read?: boolean; bookmarked?: boolean }, then?: () => void) => saveProgress.mutate({ courseId: book.courseId, data: { lessonId: lesson.id, ...payload } }, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getGetCourseStudyBookQueryKey(book.courseId) });
      queryClient.invalidateQueries({ queryKey: getGetCourseStudyBookLocaleQueryKey(book.courseId, language) });
      then?.();
    },
    onError: (error) => toast({ title: 'Could not save your study progress', description: errMsg(error), variant: 'destructive' }),
  });
  const canSave = !previewMode && !!userId;
  return <main className="study-book grid min-w-0 gap-7 lg:grid-cols-[16.5rem_minmax(0,1fr)] xl:gap-9" style={themeVars(book)} data-layout-id={book.presentation.layoutId} data-navigation-style={book.presentation.navigationStyle} data-display-style={book.presentation.theme.display}>
    <ReadingBar />
    <aside className="hidden lg:block"><div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain pb-4 pr-1"><Contents book={book} lessons={lessons} current={lesson.id} progress={progress} enrollment={enrollment} baseHref={baseHref} /></div></aside>
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <Link href={baseHref} className="truncate hover:text-primary">{book.title}</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="shrink-0 text-primary">Chapter {moduleIndex + 1}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {editHref && <Button asChild type="button" variant="outline" className="min-h-11" data-testid="button-open-book-editor"><Link href={editHref}><Pencil className="mr-2 h-4 w-4" />Edit book</Link></Button>}
          <LanguageSelect languages={Array.from(new Set(['en', ...book.availableLanguages]))} language={language} onChange={setLanguage} />
          <Sheet open={tocOpen} onOpenChange={setTocOpen}><SheetTrigger asChild><Button variant="outline" className="min-h-11 lg:hidden"><ListTree className="mr-2 h-4 w-4" />Contents</Button></SheetTrigger><SheetContent side="left" className="w-[90vw] max-w-sm overflow-y-auto"><SheetHeader className="sr-only"><SheetTitle>{book.title}</SheetTitle></SheetHeader><div className="mt-6"><Contents book={book} lessons={lessons} current={lesson.id} progress={progress} enrollment={enrollment} baseHref={baseHref} onPick={() => setTocOpen(false)} /></div></SheetContent></Sheet>
        </div>
      </div>
      <article className="mx-auto max-w-[52rem]" aria-labelledby="lesson-heading">
        <header className="reader-paper study-surface px-5 py-6 sm:px-9 sm:py-8" data-cover-style={book.presentation.coverStyle}>
          <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-accent">
            <span>Chapter {String(moduleIndex + 1).padStart(2, '0')}</span><span aria-hidden className="text-muted-foreground">·</span><span>Lesson {lessonIndex + 1} of {module.lessons.length}</span>
          </p>
          <p className="mt-2 text-sm font-medium text-muted-foreground">{module.title}</p>
          <h1 id="lesson-heading" className="study-heading mt-1 font-display text-[clamp(1.7rem,4vw,2.4rem)] font-black leading-tight" data-testid="text-lesson-title">{lesson.title}</h1>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-foreground/80"><Clock3 className="h-3.5 w-3.5" aria-hidden />{lesson.minutes} min</span>
            {schedule && <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--ledger-soft))] px-3 py-1 text-xs font-semibold text-[hsl(var(--ledger))]"><CalendarDays className="h-3.5 w-3.5" aria-hidden />Target: week {schedule.startWeek}{schedule.endWeek !== schedule.startWeek ? `–${schedule.endWeek}` : ''}</span>}
            {marked?.read && <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--ledger-soft))] px-3 py-1 text-xs font-semibold text-[hsl(var(--ledger))]"><Check className="h-3.5 w-3.5" aria-hidden />Read</span>}
            <span className="flex-1" />
            {previewMode ? <span className="text-sm text-muted-foreground">Read-only view · progress is not recorded</span> : userId ? <>
              <Button type="button" variant={marked?.read ? 'secondary' : 'outline'} className="min-h-10 rounded-full" onClick={() => applySave({ read: !marked?.read })} disabled={saveProgress.isPending} aria-pressed={!!marked?.read} data-testid="button-toggle-read">{marked?.read ? <Check className="mr-2 h-4 w-4" /> : <Circle className="mr-2 h-4 w-4" />}{marked?.read ? 'Marked read' : 'Mark as read'}</Button>
              <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => applySave({ bookmarked: !marked?.bookmarked })} disabled={saveProgress.isPending} aria-label={marked?.bookmarked ? 'Remove bookmark' : 'Bookmark lesson'} aria-pressed={!!marked?.bookmarked} data-testid="button-toggle-bookmark">{marked?.bookmarked ? <BookmarkCheck className="h-4 w-4 text-accent" /> : <Bookmark className="h-4 w-4" />}</Button>
            </> : <Link href={authHref('login', location)} className="text-sm font-semibold text-accent underline">Sign in to save your reading</Link>}
          </div>
        </header>
        {lessonIndex === 0 && module.objectives.length > 0 && <section className="mt-5 rounded-2xl border-l-4 border-[hsl(var(--ledger))] bg-[hsl(var(--ledger-soft)/.65)] p-5"><h2 className="flex items-center gap-2 text-sm font-bold text-[hsl(var(--ledger))]"><Target className="h-4 w-4" aria-hidden />By the end of this chapter, you can</h2><ul className="mt-3 space-y-2">{module.objectives.map((objective) => <li key={objective} className="flex gap-2 text-sm leading-relaxed"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" />{objective}</li>)}</ul></section>}
        <div className="reader-prose mt-7 space-y-7 px-1 sm:px-3">{lesson.blocks.map((block, index) => <ContentBlock key={`${lesson.id}-${index}`} block={block} index={index} />)}</div>
        <div className="mt-10 rounded-2xl border bg-card p-5 sm:p-7"><TeachBack courseId={book.courseId} module={module} questions={lesson.questions} language={language} userId={userId} previewMode={previewMode} /></div>
        {canSave && !marked?.read && (
          <div className="mt-8 flex flex-col items-start gap-3 rounded-2xl border border-[hsl(var(--ledger))]/30 bg-[hsl(var(--ledger-soft)/.5)] p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-finish-lesson">
            <div>
              <p className="font-semibold text-primary">Finished this lesson?</p>
              <p className="text-sm text-muted-foreground">Mark it read to keep your reading record up to date.</p>
            </div>
            <Button type="button" className="min-h-11 shrink-0 rounded-xl" disabled={saveProgress.isPending} onClick={() => applySave({ read: true }, next ? () => navigate(`${baseHref}/${next.lesson.id}`) : undefined)} data-testid="button-finish-lesson">
              <Check className="mr-2 h-4 w-4" />{next ? 'Mark read and continue' : 'Mark read'}{next && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </div>
        )}
        <nav className="mt-8 grid gap-3 border-t pt-5 sm:grid-cols-2" aria-label="Lesson navigation">
          {prev ? <Link href={`${baseHref}/${prev.lesson.id}`} className="ink-card lift group min-h-20 p-4" data-testid="link-prev-lesson"><span className="flex items-center gap-1 text-xs text-muted-foreground"><ArrowLeft className="h-3 w-3" />Previous lesson</span><span className="mt-1 block font-semibold leading-snug text-primary">{prev.lesson.title}</span></Link> : <span className="hidden sm:block" />}
          {next ? <Link href={`${baseHref}/${next.lesson.id}`} className="ink-card lift group min-h-20 p-4 text-right" data-testid="link-next-lesson"><span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">Next lesson<ArrowRight className="h-3 w-3" /></span><span className="mt-1 block font-semibold leading-snug text-primary">{next.lesson.title}</span></Link> : <Link href={baseHref} className="ink-card lift flex min-h-20 items-center justify-end gap-2 p-4 text-right font-semibold text-primary"><ListTree className="h-4 w-4" />Back to contents</Link>}
        </nav>
        <p className="mt-4 hidden text-center text-xs text-muted-foreground sm:block">Use the left and right arrow keys to turn pages.</p>
      </article>
    </div>
  </main>;
}

function Contents({ book, lessons, current, progress, enrollment, baseHref, onPick }: { book: CourseStudyBook; lessons: FlatLesson[]; current: string; progress: Map<string, StudyProgress>; enrollment?: Enrollment; baseHref: string; onPick?: () => void }) {
  const count = lessons.filter((item) => progress.get(item.lesson.id)?.read).length;
  return <nav aria-label="Book contents" data-navigation-style={book.presentation.navigationStyle} data-testid="nav-contents">
    <div className="study-surface rounded-2xl border p-4">
      <p className="text-[11px] font-bold uppercase tracking-[.18em] text-accent">Contents</p>
      <Link href={baseHref} onClick={onPick} className="mt-1 block font-display text-base font-bold leading-snug text-primary hover:text-accent">{book.title}</Link>
      <div className="mt-3"><Meter value={lessons.length ? count / lessons.length * 100 : 0} tone="accent" /></div>
      <p className="mt-1.5 text-xs text-muted-foreground">{count} of {lessons.length} lessons read</p>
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
              <p className={`text-sm leading-snug ${here ? 'font-bold text-primary' : 'font-semibold text-foreground/80'}`}>{module.title}</p>
              {schedule && <p className="mt-0.5 text-[11px] text-muted-foreground">Target: week {schedule.startWeek}{schedule.endWeek !== schedule.startWeek ? `–${schedule.endWeek}` : ''}</p>}
            </div>
          </div>
          <ul className="ml-[1.05rem] mt-1 space-y-0.5 border-l pl-2.5">
            {module.lessons.map((lesson) => {
              const on = current === lesson.id;
              const read = !!progress.get(lesson.id)?.read;
              return <li key={lesson.id}>
                <Link href={`${baseHref}/${lesson.id}`} onClick={onPick} aria-current={on ? 'page' : undefined}
                  className={`flex min-h-9 items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-primary font-semibold text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-primary'}`} data-testid={`link-toc-${lesson.id}`}>
                  {read ? <Check className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${on ? '' : 'text-[hsl(var(--ledger))]'}`} aria-label="Read" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-40" aria-label="Unread" />}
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

function ContentBlock({ block, index }: { block: StudyBookBlock; index: number }) {
  const heading = block.heading && <h2 className="font-display text-2xl font-bold leading-tight text-primary">{block.heading}</h2>;
  if (block.type === 'callout' || block.type === 'reflection') return <aside data-content-type={block.type} className="study-content-block rounded-xl border-l-4 border-accent bg-secondary/70 px-5 py-4 not-prose"><p className="text-xs font-bold uppercase tracking-wider text-accent">{block.type === 'reflection' ? 'Reflect' : block.tone ?? 'Keep in mind'}</p>{heading}<p className="mt-2 text-base leading-relaxed">{block.body ?? block.prompt}</p></aside>;
  if (block.type === 'list' || block.type === 'steps') return <section data-content-type={block.type} className="study-content-block space-y-3">{heading}{block.body && <p>{block.body}</p>}<ol className="space-y-2 pl-5">{(block.items ?? block.steps?.map((step) => `${step.title ? `${step.title}: ` : ''}${step.body ?? step.description ?? ''}`) ?? []).map((item, i) => <li key={`${index}-${i}`} className="pl-1">{item}</li>)}</ol></section>;
  if (block.type === 'table') return <section data-content-type="table" className="study-content-block not-prose min-w-0 overflow-x-auto rounded-xl border bg-card p-4">{heading}<table className="mt-3 w-full min-w-[28rem] text-left text-sm"><thead><tr>{(block.columns ?? []).map((column) => <th key={column} className="border-b px-3 py-2 font-bold text-primary">{column}</th>)}</tr></thead><tbody>{(block.rows ?? []).map((row, ri) => <tr key={ri}>{row.map((cell, ci) => <td key={ci} className="border-b px-3 py-2 align-top">{cell}</td>)}</tr>)}</tbody></table></section>;
  if (block.type === 'worked_example' || block.type === 'activity') return <section data-content-type={block.type} className="study-content-block not-prose rounded-xl border bg-[hsl(var(--ledger-soft)/.5)] p-5"><p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--ledger))]">{block.type === 'activity' ? 'Put it into practice' : 'Worked example'}{block.minutes ? ` · ${block.minutes} min` : ''}</p>{heading}<p className="mt-2 leading-relaxed">{block.body ?? block.context ?? block.prompt}</p>{block.takeaway && <p className="mt-3 border-t pt-3 text-sm font-semibold">{block.takeaway}</p>}{block.deliverable && <p className="mt-2 text-sm">Your output: {block.deliverable}</p>}</section>;
  if (block.type === 'code') return <section data-content-type="code" className="study-content-block not-prose rounded-xl bg-primary p-5 text-primary-foreground">{heading}<pre className="mt-3 overflow-x-auto rounded-lg bg-black/15 p-4 text-sm"><code>{block.code}</code></pre>{block.explanation && <p className="mt-3 text-sm leading-relaxed">{block.explanation}</p>}</section>;
  if (block.type === 'visual') return <figure data-content-type="visual" className={`study-content-block study-visual study-visual--${block.visualKind} not-prose rounded-xl border bg-card p-4`}>
    {heading}{block.imageUrl && <img src={block.imageUrl} alt={block.altText ?? block.description ?? ''} className="mt-3 max-h-[28rem] w-full rounded-lg object-contain" loading="lazy" />}
    <figcaption className="mt-2 text-sm text-muted-foreground">{block.caption ?? block.description ?? block.altText}</figcaption>
    {block.labels && <ol className="study-diagram mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={block.altText}>{block.labels.map((label, itemIndex) => <li key={`${index}-label-${itemIndex}`} className="study-diagram-node flex min-h-14 items-center gap-3 rounded-lg border bg-background px-3 py-2 text-sm font-semibold"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary">{String(itemIndex + 1).padStart(2, '0')}</span><span>{label}</span></li>)}</ol>}
  </figure>;
  if (block.type === 'animation') return <AnimatedExplainer block={block} heading={heading} index={index} />;
  if (block.type === 'video') return <section data-content-type="video" className="study-content-block not-prose rounded-xl border bg-card p-4">{heading}{block.videoUrl && <video className="mt-3 aspect-video w-full rounded-lg bg-primary" controls preload="metadata" src={block.videoUrl}>{block.captionsUrl && <track kind="captions" src={block.captionsUrl} srcLang={block.language ?? 'en'} label="Captions" />}</video>}<p className="mt-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{block.videoUrl ? 'Teacher video · transcript available' : `Teacher script · ${block.durationMinutes} minutes`}</p>{block.transcript && <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-primary">Read the lesson script</summary><p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{block.transcript}</p></details>}</section>;
  return <section data-content-type="paragraph" className="study-content-block space-y-3">{heading}{block.body && block.body.split(/\n{2,}/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}{block.prompt && <p>{block.prompt}</p>}</section>;
}

function AnimatedExplainer({ block, heading, index }: { block: StudyBookBlock; heading: ReactNode; index: number }) {
  const [activeStep, setActiveStep] = useState(0);
  const steps = block.steps ?? [];
  useEffect(() => setActiveStep(0), [block.heading, steps.length]);
  const current = steps[activeStep];
  return <section data-content-type="animation" className="study-content-block study-animation not-prose rounded-xl border bg-card p-4 sm:p-5">
    {heading}
    {current ? <div className="study-animation-step mt-4 min-h-28 rounded-xl bg-secondary/65 p-4" aria-live="polite" aria-atomic="true" key={`${index}-${activeStep}`}>
      <p className="text-xs font-bold uppercase tracking-wider text-accent">Step {activeStep + 1} of {steps.length}</p>
      <h3 className="mt-1 font-display text-xl font-bold text-primary">{current.title}</h3>
      <p className="mt-2 leading-relaxed">{current.description}</p>
    </div> : <p className="mt-3 text-sm">{block.reducedMotionSummary}</p>}
    {steps.length > 0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Animation steps">
        {steps.map((step, stepIndex) => <button key={`${step.title}-${stepIndex}`} type="button" className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeStep === stepIndex ? 'bg-primary text-primary-foreground' : 'bg-background text-primary'}`} aria-label={`Show step ${stepIndex + 1}: ${step.title}`} aria-pressed={activeStep === stepIndex} onClick={() => setActiveStep(stepIndex)}>{stepIndex + 1}</button>)}
      </div>
      <div className="flex gap-2"><Button type="button" variant="outline" className="min-h-11" disabled={activeStep === 0} onClick={() => setActiveStep((step) => Math.max(0, step - 1))}>Previous</Button><Button type="button" variant="outline" className="min-h-11" disabled={activeStep >= steps.length - 1} onClick={() => setActiveStep((step) => Math.min(steps.length - 1, step + 1))}>Next</Button></div>
    </div>}
    {block.reducedMotionSummary && <p className="mt-4 border-t pt-3 text-xs leading-relaxed text-muted-foreground">Summary: {block.reducedMotionSummary}</p>}
  </section>;
}

function TeachBack({ courseId, module, questions, language, userId, previewMode }: { courseId: string; module: CourseStudyBookModule; questions: CourseStudyBookLesson['questions']; language: string; userId: string | null; previewMode: boolean }) {
  const [level, setLevel] = useState<'understand' | 'apply' | 'analyze'>('understand');
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const [verdict, setVerdict] = useState('');
  const teach = useTeachStudy();
  const qc = useQueryClient();
  const { toast } = useToast();
  const prompt = questions[level];
  const submit = () => {
    if (answer.trim().length < 15 || teach.isPending) return;
    teach.mutate({ courseId, data: { moduleId: module.id, level, answer: answer.trim(), language } }, {
      onSuccess: (result) => { setFeedback(result.feedback); setVerdict(result.verdict); setAnswer(''); qc.invalidateQueries({ queryKey: getGetCourseStudyBookQueryKey(courseId) }); qc.invalidateQueries({ queryKey: getGetCourseStudyBookLocaleQueryKey(courseId, language) }); },
      onError: (error) => toast({ title: 'Your teacher could not review this yet', description: errMsg(error), variant: 'destructive' }),
    });
  };
  const stages = [{ id: 'understand' as const, label: 'Explain' }, { id: 'apply' as const, label: 'Apply' }, { id: 'analyze' as const, label: 'Analyze' }];
  return <section aria-labelledby="teach-back-heading" data-testid="teach-panel"><p className="text-xs font-bold uppercase tracking-[.16em] text-accent">Practice · reflect · explain</p><h2 id="teach-back-heading" className="mt-1 font-display text-2xl font-bold text-primary">Show what you understood</h2><div className="mt-4 grid grid-cols-3 rounded-lg bg-secondary p-1" role="group" aria-label="Reasoning stage">{stages.map((stage) => <button key={stage.id} type="button" aria-pressed={level === stage.id} onClick={() => setLevel(stage.id)} className={`min-h-11 rounded-md px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${level === stage.id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>{stage.label}</button>)}</div><p className="mt-4 text-lg font-semibold leading-relaxed text-primary">{prompt}</p>
      {previewMode ? <p className="mt-4 rounded-lg bg-secondary/60 p-3 text-sm leading-relaxed text-muted-foreground">Read-only preview: this adaptive practice does not save or submit a learner attempt.</p> : userId ? <><label htmlFor="teach-answer" className="mt-4 block text-sm font-semibold">Your reasoning</label><textarea id="teach-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} rows={5} maxLength={4000} className="mt-2 w-full resize-y rounded-xl border bg-card p-3 text-base leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="Explain in your own words…" /><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{answer.trim().length}/4000 · At least 15 characters</span><Button type="button" onClick={submit} disabled={answer.trim().length < 15 || teach.isPending} className="min-h-11"><Send className="mr-2 h-4 w-4" />{teach.isPending ? 'Asking Adhya…' : 'Ask Adhya to review'}</Button></div></> : <p className="mt-4 text-sm text-muted-foreground"><Link href={authHref('login', useHere())} className="font-semibold text-accent underline">Sign in</Link> to receive feedback on your reasoning.</p>}
    {feedback && <div className="mt-5 rounded-xl border bg-secondary/60 p-4" aria-live="polite"><p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--ledger))]">Adhya’s coaching · {verdict}</p><p className="mt-2 whitespace-pre-line leading-relaxed">{feedback}</p></div>}
  </section>;
}

function LanguageSelect({ languages, language, onChange }: { languages: string[]; language: string; onChange: (language: string) => void }) {
  const labels: Record<string, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' };
  if (languages.length < 2) return null;
  return <label className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 text-sm font-semibold text-primary"><Languages className="h-4 w-4 text-accent" /><span className="sr-only">Study book language</span><select aria-label="Study book language" className="max-w-[8rem] bg-transparent py-2 focus-visible:outline-none" value={language} onChange={(event) => onChange(event.target.value)} data-testid="select-study-language">{languages.map((code) => <option key={code} value={code}>{labels[code] ?? code.toUpperCase()}</option>)}</select><ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden /></label>;
}

function EmptyBook({ courseId }: { courseId: string }) {
  return <section className="mx-auto max-w-xl rounded-2xl border bg-card px-6 py-12 text-center" data-testid="status-empty-book"><BookOpen className="mx-auto h-8 w-8 text-[hsl(var(--ledger))]" /><p className="mt-4 text-xs font-bold uppercase tracking-wider text-accent">Study book unavailable</p><h1 className="mt-2 font-display text-3xl font-bold text-primary">This course book is not ready yet</h1><p className="mt-3 leading-relaxed text-muted-foreground">Course {courseId} has no published study material yet. There are no placeholder chapters to read.</p><Button asChild variant="outline" className="mt-5"><Link href={`/courses/${courseId}`}>View internship overview</Link></Button></section>;
}

function ReaderSkeleton() {
  return <div className="mx-auto max-w-5xl space-y-5" aria-label="Loading study book"><Skeleton className="h-10 w-52" /><Skeleton className="h-64 rounded-2xl" /><div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-28" /><Skeleton className="h-28" /></div><Skeleton className="h-12" /><Skeleton className="h-52 rounded-2xl" /></div>;
}

function themeVars(book: CourseStudyBook): CSSProperties {
  const theme = book.presentation.theme;
  return {
    '--book-background': theme.background,
    '--book-surface': theme.surface,
    '--book-ink': theme.ink,
    '--book-accent': theme.accent,
    '--book-secondary': theme.secondary,
  } as CSSProperties;
}
