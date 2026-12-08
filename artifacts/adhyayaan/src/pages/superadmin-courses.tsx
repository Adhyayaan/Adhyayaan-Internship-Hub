import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, BookOpenText, Languages, Search, ShieldCheck, X } from 'lucide-react';
import { getGetCourseStudyBookLocaleQueryKey, getGetCourseStudyBookQueryKey, useGetCourseStudyBook, useGetCourseStudyBookLocale, useListCourses } from '@workspace/api-client-react';
import type { Course, CourseStudyBook } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { StudyBookReader } from '@/pages/study';
import { DisciplineArtwork, themeFor } from '@/components/explore/disciplines';
import { InternshipCardSkeleton, cardSummary } from '@/components/explore/internship-card';
import { DisciplineNav, FilterSelect } from '@/components/explore/filters';
import { OpsHero, num, plural } from '@/components/superadmin/parts';

const HOURS = [
  { k: 'all', l: 'Any length' },
  { k: 'short', l: 'Up to 60 h' },
  { k: 'long', l: 'Over 60 h' },
] as const;
type Hours = (typeof HOURS)[number]['k'];
const MODES = [
  { k: 'all', l: 'Any mode' },
  { k: 'online', l: 'Online' },
  { k: 'hybrid', l: 'Hybrid' },
  { k: 'lab', l: 'Lab' },
  { k: 'field', l: 'Field' },
] as const;
type Mode = (typeof MODES)[number]['k'];

/** A published course book in the Explore card style. The whole card opens the read-only book. */
function LibraryCard({ course }: { course: Course }) {
  const theme = themeFor(course.category);
  return (
    <Link href={`/superadmin/courses/${course.id}`}
      className="mm-card group flex h-full flex-col overflow-hidden rounded-[15px] border bg-white focus-visible:outline-none"
      aria-label={`${course.title}. ${course.category}. ${course.hours} hours, ${course.modules.length} modules, ${course.mode}. Open course book.`}
      data-testid={`card-superadmin-course-${course.id}`}>
      <div className="relative h-[104px] shrink-0">
        <DisciplineArtwork theme={theme} />
        <span className="absolute left-4 top-3 max-w-[70%] truncate text-[10.5px] font-bold uppercase tracking-[0.12em]" style={{ color: theme.label }}>{course.category}</span>
        <span className="absolute bottom-3 left-4 rounded-full border border-white/90 bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold" style={{ color: theme.label }}>Course {course.id}</span>
        <span className="mm-corner absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-white/90 bg-white/70" style={{ color: theme.label }} aria-hidden>
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-3 pt-3.5">
        <h2 className="text-[17px] font-bold leading-[1.3] tracking-[-0.01em] text-primary">{course.title}</h2>
        <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{cardSummary(course)}</p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Disciplines">
          {course.disciplines.slice(0, 3).map((discipline) => <li key={discipline} className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">{discipline}</li>)}
          {course.disciplines.length > 3 && <li className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">+{course.disciplines.length - 3}</li>}
        </ul>
        <dl className="mt-auto grid grid-cols-3 gap-2 pt-3 text-[11px] text-muted-foreground">
          <div><dt>Hours</dt><dd className="font-display text-lg font-extrabold leading-tight tabular-nums text-primary">{course.hours}</dd></div>
          <div><dt>Modules</dt><dd className="font-display text-lg font-extrabold leading-tight tabular-nums text-primary">{course.modules.length}</dd></div>
          <div className="min-w-0"><dt>Mode</dt><dd className="truncate pt-1 text-[13px] font-semibold text-foreground">{course.mode}</dd></div>
        </dl>
      </div>
      <div className="mm-foot mx-3 mb-3 flex items-center justify-between gap-3 rounded-[10px] px-3.5 py-2.5">
        <span className="text-[11.5px] text-[#C6C9E2]">Read-only study book</span>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white" data-testid={`link-superadmin-open-book-${course.id}`}>Open<ArrowRight className="mm-foot-arrow h-4 w-4" aria-hidden /></span>
      </div>
    </Link>
  );
}

export function SuperadminCoursesPage() {
  useTitle('Course library');
  const { user, isLoading } = useAuth();
  const courses = useListCourses();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('All');
  const [hours, setHours] = useState<Hours>('all');
  const [mode, setMode] = useState<Mode>('all');
  const searchRef = useRef<HTMLInputElement>(null);
  const all = courses.data ?? [];
  const cats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const course of all) counts.set(course.category, (counts.get(course.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [all]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all.filter((course) => (cat === 'All' || course.category === cat)
      && (hours === 'all' || (hours === 'short' ? course.hours <= 60 : course.hours > 60))
      && (mode === 'all' || course.mode.toLowerCase().includes(mode))
      && (!term || [course.id, course.title, course.description, course.category, ...course.disciplines].join(' ').toLowerCase().includes(term)));
  }, [all, search, cat, hours, mode]);
  const narrowed = !!search.trim() || cat !== 'All' || hours !== 'all' || mode !== 'all';
  const reset = () => { setSearch(''); setCat('All'); setHours('all'); setMode('all'); };
  const totalModules = all.reduce((sum, course) => sum + course.modules.length, 0);

  if (isLoading) return <div className="space-y-4" aria-busy="true"><SkeletonBlock className="h-28 rounded-2xl" /><div className="mm-grid">{[0, 1, 2, 3, 4, 5].map((n) => <InternshipCardSkeleton key={n} />)}</div></div>;
  if (!user?.isSuperadmin) return <div className="mx-auto max-w-xl"><EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>The course library is limited to platform Superadmins.</p></EmptyPanel></div>;
  return <div className="min-w-0 space-y-4" data-testid="page-superadmin-courses">
    <OpsHero
      kicker="Published learning content" icon={<BookOpenText className="h-4 w-4" />} title="Course library" testid="text-course-library-title"
      summary="The same published study books students read. Views are read-only and leave out guide-specific editions."
      stats={courses.data ? [
        { label: 'Courses', value: num(all.length) },
        { label: 'Disciplines', short: 'Fields', value: num(cats.length) },
        { label: 'Modules', value: num(totalModules) },
      ] : undefined}
    />

    <section aria-labelledby="library-heading">
      <h2 id="library-heading" className="sr-only">Published course books</h2>
      <div className="z-20 -mx-4 space-y-2.5 bg-background/92 px-4 py-2.5 backdrop-blur md:sticky md:top-[65px] md:mx-0 md:px-0" data-testid="toolbar-course-library">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-64">
            <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input ref={searchRef} type="search" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={120} placeholder="Search course, subject, category or number" aria-label="Search course library"
              className="h-11 w-full rounded-[10px] border border-border bg-white pl-10 pr-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
              data-testid="input-superadmin-course-search" />
            {search && <button type="button" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Clear search"
              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="button-clear-course-search"><X className="h-4 w-4" /></button>}
          </div>
          <div className="flex flex-wrap gap-2">
            <FilterSelect value={hours} onChange={(v) => setHours(v as Hours)} options={HOURS} label="Length" testId="select-library-hours" />
            <FilterSelect value={mode} onChange={(v) => setMode(v as Mode)} options={MODES} label="Learning mode" testId="select-library-mode" />
          </div>
        </div>
        {all.length > 0 && <DisciplineNav cats={cats} total={all.length} value={cat} onChange={setCat} />}
      </div>

      {courses.isLoading ? <div className="mm-grid mt-3" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((n) => <InternshipCardSkeleton key={n} />)}</div>
        : courses.isError ? <div className="mt-3"><ErrorPanel title="Course library is unavailable" message={errMsg(courses.error)} onRetry={() => courses.refetch()} /></div>
          : <>
            <div className="mb-3 mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite" data-testid="text-course-library-count"><strong className="font-bold tabular-nums text-primary">{filtered.length}</strong> of {plural(all.length, 'course book')}</p>
              {narrowed && <button type="button" onClick={reset} className="text-xs font-semibold text-accent hover:underline" data-testid="button-reset-library-filters">Clear filters</button>}
            </div>
            {filtered.length === 0
              ? <EmptyPanel title={narrowed ? 'No courses match' : 'No courses are available'} icon={<BookOpen className="h-6 w-6" />}><p>Try another course name, discipline or category.</p></EmptyPanel>
              : <div className="mm-grid" data-testid="grid-course-library">{filtered.map((course) => <LibraryCard key={course.id} course={course} />)}</div>}
          </>}
    </section>
  </div>;
}

export function SuperadminCoursePage() {
  const { courseId = '', lessonId } = useParams<{ courseId: string; lessonId?: string }>();
  const { user, isLoading } = useAuth();
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem(`adhyayaan-study-language-${courseId}`) ?? 'en'; } catch { return 'en'; }
  });
  useEffect(() => {
    try { localStorage.setItem(`adhyayaan-study-language-${courseId}`, language); } catch { /* Keep the selected language for this visit. */ }
  }, [courseId, language]);
  const base = useGetCourseStudyBook(courseId, { query: { queryKey: getGetCourseStudyBookQueryKey(courseId), enabled: !!courseId } });
  const localized = useGetCourseStudyBookLocale(courseId, language, {
    query: { queryKey: getGetCourseStudyBookLocaleQueryKey(courseId, language), enabled: !!courseId && language !== 'en' },
  });
  const book = (language === 'en' ? base.data : localized.data) as CourseStudyBook | undefined;
  const query = language === 'en' ? base : localized;
  useTitle(book?.title ?? 'Course book');
  if (isLoading) return <div className="space-y-5" aria-busy="true"><SkeletonBlock className="h-10 w-48" /><SkeletonBlock className="h-64 rounded-2xl" /><SkeletonBlock className="h-72 rounded-2xl" /></div>;
  if (!user?.isSuperadmin) return <EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>Published course content is limited to platform Superadmins.</p></EmptyPanel>;
  if (query.isLoading || (language !== 'en' && base.isLoading)) return <div className="space-y-5" aria-busy="true"><SkeletonBlock className="h-10 w-48" /><SkeletonBlock className="h-64 rounded-2xl" /><SkeletonBlock className="h-72 rounded-2xl" /></div>;
  if (query.isError || !book) return <div className="space-y-5">
    <Link href="/superadmin/courses" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" />Course library</Link>
    {query.isError ? <ErrorPanel title="Course book is unavailable" message={errMsg(query.error)} onRetry={() => query.refetch()} /> : <EmptyPanel title="This course has no published book" icon={<BookOpen className="h-6 w-6" />}><p>There is no shared published edition to preview yet.</p></EmptyPanel>}
  </div>;
  return <div className="space-y-4">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-1">
      <Link href="/superadmin/courses" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary" data-testid="link-superadmin-course-library"><ArrowLeft className="h-4 w-4" />Course library</Link>
      <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground"><Languages className="h-4 w-4 text-accent" />Superadmin read-only view</span>
    </div>
    <StudyBookReader
      book={book}
      lessonId={lessonId}
      language={language}
      setLanguage={setLanguage}
      userId={null}
      isSignedIn
      baseHref={`/superadmin/courses/${courseId}`}
      backHref="/superadmin/courses"
      previewMode
    />
  </div>;
}
