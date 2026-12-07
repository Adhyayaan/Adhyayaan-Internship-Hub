import type { CSSProperties } from 'react';
import { Link } from 'wouter';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { Course } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { fmtINR } from '@/lib/app';
import { DisciplineArtwork, themeFor } from './disciplines';

/**
 * Catalogue descriptions open with "Build practical skills through <title>." which repeats the
 * card title. Show the rest of the authored description; fall back to the full text otherwise.
 */
export function cardSummary(course: Pick<Course, 'title' | 'description'>) {
  const d = course.description.trim();
  const lead = `build practical skills through ${course.title.trim().toLowerCase()}.`;
  if (d.toLowerCase().startsWith(lead)) {
    const rest = d.slice(lead.length).trim();
    if (rest) return rest;
  }
  return d;
}

/** "Modern Minimal" internship card: pastel discipline artwork, title, hours and mode, navy footer. One link, no nested controls. */
export function InternshipCard({ course, enterIndex }: { course: Course; enterIndex?: number }) {
  const theme = themeFor(course.category);
  const fee = fmtINR(course.price);
  const style = enterIndex !== undefined ? ({ animationDelay: `${enterIndex * 45}ms` } as CSSProperties) : undefined;
  return (
    <Link href={`/courses/${course.id}`}
      className={`mm-card group flex h-full flex-col overflow-hidden rounded-[15px] border bg-white focus-visible:outline-none ${enterIndex !== undefined ? 'mm-enter' : ''}`}
      style={style}
      aria-label={`${course.title}. ${course.category}. ${course.hours} hours recommended, ${course.mode}. Indicative fee ${fee}. Explore internship.`}
      data-testid={`card-course-${course.id}`}>
      <div className="relative h-[140px] shrink-0">
        <DisciplineArtwork theme={theme} />
        <span className="absolute left-4 top-3.5 max-w-[70%] truncate text-[10.5px] font-bold uppercase tracking-[0.12em]" style={{ color: theme.label }}>{course.category}</span>
        <span className="mm-corner absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-white/90 bg-white/70" style={{ color: theme.label }} aria-hidden>
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>
      <div className="flex flex-1 flex-col p-[18px] pb-3">
        <h3 className="text-[18px] font-bold leading-[1.3] tracking-[-0.01em] text-primary">{course.title}</h3>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{cardSummary(course)}</p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <p className="flex items-baseline gap-1.5">
            <span className="font-display text-[30px] font-extrabold leading-none tabular-nums text-primary">{course.hours}</span>
            <span className="text-[13px] font-medium text-muted-foreground">hours</span>
          </p>
          <p className="text-right text-[13px] font-medium text-foreground">{course.mode}</p>
        </div>
      </div>
      <div className="mm-foot mx-3 mb-3 flex items-center justify-between gap-3 rounded-[10px] px-3.5 py-3">
        <p className="min-w-0">
          <span className="block text-[17px] font-bold leading-tight tabular-nums text-white">{fee}</span>
          <span className="block text-[11.5px] text-[#C6C9E2]">Indicative fee</span>
        </p>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">Explore<ArrowRight className="mm-foot-arrow h-4 w-4" aria-hidden /></span>
      </div>
    </Link>
  );
}

export function InternshipCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-[15px] border border-border bg-white" aria-hidden>
      <Skeleton className="h-[140px] rounded-none bg-secondary" />
      <div className="space-y-2 p-[18px]">
        <Skeleton className="h-5 w-4/5 bg-secondary" />
        <Skeleton className="h-3.5 w-full bg-secondary" />
        <Skeleton className="h-3.5 w-2/3 bg-secondary" />
        <div className="flex items-end justify-between pt-4"><Skeleton className="h-8 w-24 bg-secondary" /><Skeleton className="h-4 w-14 bg-secondary" /></div>
      </div>
      <Skeleton className="mx-3 mb-3 h-[60px] rounded-[10px] bg-secondary" />
    </div>
  );
}
