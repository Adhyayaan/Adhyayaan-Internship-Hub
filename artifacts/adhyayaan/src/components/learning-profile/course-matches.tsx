import { Link } from 'wouter';
import { ArrowRight, Check, Clock, Compass, Sparkles } from 'lucide-react';
import { getGetProfileCourseMatchesQueryKey, useGetProfileCourseMatches } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const NOTE = {
  subject: { text: 'Based on your subject. Build your learning profile for matches that fit how you learn and what you enjoy.', href: '/onboarding', cta: 'Build your profile' },
  partOne: { text: 'Based on your subject, goals and part 1. Part 2 adds the kinds of work you enjoy for sharper matches.', href: '/learning-profile/test/2', cta: 'Do part 2' },
  full: { text: 'Based on your subject, goals, study time and the kinds of work you enjoy.', href: null, cta: null },
} as const;

/** "Internships that fit you": profile-based suggestions for a student who has not joined one yet. */
export function CourseMatches() {
  const q = useGetProfileCourseMatches({ query: { queryKey: getGetProfileCourseMatchesQueryKey() } });
  if (q.isError || (q.data && !q.data.items.length)) return null;
  const note = q.data ? NOTE[q.data.basedOn] : null;
  return (
    <section aria-labelledby="profile-matches" className="ink-card rise min-w-0 p-5 [animation-delay:90ms] sm:p-6" data-testid="section-course-matches">
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><Compass className="h-5 w-5" /></span>
        <div className="min-w-0 grow basis-64">
          <h2 id="profile-matches" className="font-display text-xl font-semibold text-primary sm:text-2xl">Internships that fit you</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{note?.text ?? 'Finding internships that suit you…'}</p>
        </div>
        <div className="flex gap-2">
          {note?.href && <Button asChild size="sm" variant="outline" className="min-h-9 bg-white"><Link href={note.href}>{note.cta}</Link></Button>}
          <Button asChild size="sm" variant="ghost" className="min-h-9"><Link href="/explore">All internships</Link></Button>
        </div>
      </div>
      {q.isLoading || !q.data ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-xl bg-secondary" />)}</div>
      ) : (
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {q.data.items.map(({ course, fit, reasons }, i) => (
            <li key={course.id} className={`flex flex-col rounded-xl border bg-white p-4 ${i === 0 ? 'border-accent/50 shadow-sm' : 'border-border'}`} data-testid={`match-${course.id}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${fit === 'best' ? 'bg-accent text-accent-foreground' : 'bg-secondary text-primary'}`}>
                  {fit === 'best' && <Sparkles aria-hidden className="h-3 w-3" />}{fit === 'best' ? 'Best fit' : 'Good fit'}
                </span>
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><Clock aria-hidden className="h-3.5 w-3.5" />{course.hours} h</span>
              </div>
              <h3 className="mt-2.5 font-semibold leading-snug text-primary">{course.title}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{course.category} · {course.mode}</p>
              <ul className="mt-3 space-y-1.5">
                {reasons.map((r) => (
                  <li key={r} className="flex gap-2 text-[13px] leading-snug text-foreground/85">
                    <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--ledger))]" strokeWidth={3} />{r}
                  </li>
                ))}
              </ul>
              <Link href={`/courses/${course.id}`} className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-accent hover:underline" data-testid={`link-match-${course.id}`}>
                View internship<ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">Suggestions to explore, not a decision about what you can do.</p>
    </section>
  );
}
