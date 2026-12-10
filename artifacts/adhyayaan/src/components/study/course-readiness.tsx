import { Link } from 'wouter';
import { ArrowRight, BadgeCheck, Clapperboard, GraduationCap, Layers } from 'lucide-react';
import { getGetCourseStudyBookQueryKey, useGetCourseStudyBook } from '@workspace/api-client-react';

/**
 * "Before you start" on the internship overview, from the course book's front matter: whether the course
 * starts from scratch, what to know first, and how much teaching (lessons, videos) the book holds.
 * Renders nothing for books written before front matter existed.
 */
export function CourseReadiness({ courseId }: { courseId: string }) {
  const book = useGetCourseStudyBook(courseId, { query: { queryKey: getGetCourseStudyBookQueryKey(courseId), enabled: !!courseId, retry: false } });
  const fm = book.data?.frontMatter;
  if (!book.data || !fm) return null;
  const lessons = book.data.modules.reduce((sum, m) => sum + m.lessons.length, 0);
  const videos = book.data.modules.reduce((sum, m) => sum + m.lessons.reduce((s, l) => s + l.blocks.filter((b) => b.type === 'video').length, 0), 0);
  const fromScratch = fm.level === 'from_scratch';
  return <section className="ink-card p-5 sm:p-6" aria-labelledby="readiness-title" data-testid="section-course-readiness">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id="readiness-title" className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">Before you start</h2>
        <p className="mt-1.5 flex items-center gap-2 text-lg font-semibold text-primary"><GraduationCap className="h-5 w-5 text-[hsl(var(--ledger))]" aria-hidden />{fromScratch ? 'Starts from scratch' : 'Some background needed'}</p>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{fm.audience}</p>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4" aria-hidden />{lessons} lessons</span>
        <span className="inline-flex items-center gap-1.5"><Clapperboard className="h-4 w-4" aria-hidden />{videos} videos</span>
      </p>
    </div>
    {fm.prerequisites.length > 0 && <ul className="mt-4 grid gap-2 sm:grid-cols-2">
      {fm.prerequisites.map((p) => <li key={p.title} className="flex gap-2 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm leading-snug">
        <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" aria-hidden />
        <span><span className="font-semibold text-primary">{p.title}.</span> <span className="text-muted-foreground">{p.howToPrepare}</span></span>
      </li>)}
    </ul>}
    <Link href={`/study/${courseId}#contents`} className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent hover:underline">See everything you need and the full contents<ArrowRight className="h-4 w-4" aria-hidden /></Link>
  </section>;
}
