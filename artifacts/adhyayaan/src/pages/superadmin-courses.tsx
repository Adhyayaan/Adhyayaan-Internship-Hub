import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, ArrowRight, BookOpen, BookOpenText, Languages, Search, ShieldCheck } from 'lucide-react';
import { getGetCourseStudyBookLocaleQueryKey, getGetCourseStudyBookQueryKey, useGetCourseStudyBook, useGetCourseStudyBookLocale, useListCourses } from '@workspace/api-client-react';
import type { CourseStudyBook } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyPanel, ErrorPanel, SkeletonBlock } from '@/components/assessment/parts';
import { errMsg, useAuth, useTitle } from '@/lib/app';
import { StudyBookReader } from '@/pages/study';

export function SuperadminCoursesPage() {
  useTitle('Course library');
  const { user, isLoading } = useAuth();
  const courses = useListCourses();
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (courses.data ?? []).filter((course) => !term
      || course.title.toLowerCase().includes(term)
      || course.category.toLowerCase().includes(term)
      || course.disciplines.some((discipline) => discipline.toLowerCase().includes(term)));
  }, [courses.data, search]);
  if (isLoading) return <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8" aria-busy="true">{[0, 1, 2, 3].map((n) => <SkeletonBlock key={n} className="h-40" />)}</div>;
  if (!user?.isSuperadmin) return <EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>The course library is limited to platform Superadmins.</p></EmptyPanel>;
  return <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
    <header className="rise flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-accent"><span className="h-px w-6 bg-accent" />Published learning content</p>
        <h1 className="font-display mt-2 text-3xl font-black leading-tight text-primary sm:text-4xl">Course library</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">Browse the same published course books students use. These views are read-only and do not include guide-specific editions.</p>
      </div>
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-primary">
        <BookOpenText className="h-4 w-4 text-[hsl(var(--ledger))]" />
        {courses.data?.length ?? 0} course pathways
      </div>
    </header>
    <label className="relative block w-full sm:max-w-md">
      <span className="sr-only">Search course library</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={search} onChange={(event) => setSearch(event.target.value)} maxLength={120} placeholder="Search course, subject or category" className="h-11 pl-9" data-testid="input-superadmin-course-search" />
    </label>
    {courses.isLoading ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3, 4, 5].map((n) => <SkeletonBlock key={n} className="h-48" />)}</div>
      : courses.isError ? <ErrorPanel title="Course library is unavailable" message={errMsg(courses.error)} onRetry={() => courses.refetch()} />
        : filtered.length === 0 ? <EmptyPanel title={search ? 'No courses match your search' : 'No courses are available'} icon={<BookOpen className="h-6 w-6" />}><p>Try another course name, discipline or category.</p></EmptyPanel>
          : <section className="grid gap-4 md:grid-cols-2" aria-label="Published course books">
            {filtered.map((course) => <article key={course.id} className="ink-card lift flex min-w-0 flex-col p-5" data-testid={`card-superadmin-course-${course.id}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><BookOpen className="h-5 w-5" /></span>
                <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-primary">{course.hours} hours</span>
              </div>
              <p className="mt-4 text-xs font-bold uppercase tracking-wider text-accent">{course.category} · {course.id}</p>
              <h2 className="mt-1 font-display text-xl font-bold leading-snug text-primary">{course.title}</h2>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{course.description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {course.disciplines.slice(0, 3).map((discipline) => <span key={discipline} className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">{discipline}</span>)}
                {course.disciplines.length > 3 && <span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">+{course.disciplines.length - 3}</span>}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <span className="text-xs text-muted-foreground">{course.modules.length} course modules</span>
                <Button asChild className="min-h-11" data-testid={`link-superadmin-open-book-${course.id}`}>
                  <Link href={`/superadmin/courses/${course.id}`}>Open course book<ArrowRight className="ml-2 h-4 w-4" /></Link>
                </Button>
              </div>
            </article>)}
          </section>}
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
  if (isLoading) return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8" aria-busy="true"><SkeletonBlock className="h-10 w-48" /><SkeletonBlock className="h-64 rounded-2xl" /><SkeletonBlock className="h-72 rounded-2xl" /></div>;
  if (!user?.isSuperadmin) return <EmptyPanel title="Superadmin access required" icon={<ShieldCheck className="h-6 w-6" />}><p>Published course content is limited to platform Superadmins.</p></EmptyPanel>;
  if (query.isLoading || (language !== 'en' && base.isLoading)) return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8" aria-busy="true"><SkeletonBlock className="h-10 w-48" /><SkeletonBlock className="h-64 rounded-2xl" /><SkeletonBlock className="h-72 rounded-2xl" /></div>;
  if (query.isError || !book) return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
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
