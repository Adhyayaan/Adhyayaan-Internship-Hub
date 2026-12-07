import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import type { Enrollment } from '@workspace/api-client-react';
import { formatHours, statusLabel } from '@/lib/app';
import { DisciplineArtwork, themeFor } from './disciplines';

/** Compact continuation card for one enrolled pathway. Only real progress is shown: modules done (pacing) and hours logged. */
export function EnrolledPathwayCard({ e }: { e: Enrollment }) {
  const theme = themeFor(e.course.category);
  const pct = Math.max(0, Math.min(100, Math.round(e.pacing.completedPercent)));
  const hourPct = e.hours ? Math.min(100, Math.round((e.loggedHours / e.hours) * 100)) : 0;
  return (
    <article className="mm-card flex min-w-0 flex-col gap-3 rounded-[15px] border bg-white p-3 sm:flex-row sm:items-center sm:gap-4 sm:pr-4" data-testid={`card-enrolled-${e.course.id}`}>
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
      <div className="relative h-14 w-14 shrink-0 self-start overflow-hidden rounded-xl sm:h-[96px] sm:w-[96px] sm:self-center"><DisciplineArtwork theme={theme} size="mini" /></div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="rounded-md bg-[hsl(var(--ledger-soft))] px-1.5 py-0.5 font-semibold text-[hsl(var(--ledger))]" data-testid={`text-enrollment-status-${e.course.id}`}>{statusLabel(e.status)}</span>
          <span className="text-muted-foreground">{e.hours}-hour pathway</span>
        </p>
        <h3 className="mt-1 line-clamp-2 text-base font-bold leading-snug text-primary">
          <Link href={`/courses/${e.course.id}`} className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`link-enrolled-${e.course.id}`}>{e.course.title}</Link>
        </h3>
        <div className="mt-2 grid max-w-md grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <div className="min-w-0">
            <p className="tabular-nums"><strong className="font-bold text-foreground">{pct}%</strong> modules done</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${pct}% of modules done`}><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
          </div>
          <div className="min-w-0">
            <p className="tabular-nums"><strong className="font-bold text-foreground">{formatHours(e.loggedHours)}</strong> / {e.hours} h logged</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${formatHours(e.loggedHours)} of ${e.hours} hours logged`}><div className="h-full rounded-full bg-[hsl(var(--ledger))]" style={{ width: `${hourPct}%` }} /></div>
          </div>
        </div>
      </div>
      </div>
      <Link href={`/study/${e.course.id}`} className="mm-press inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[#20245E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#2a2f72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto" data-testid={`button-continue-${e.course.id}`}>
        Continue learning<ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </article>
  );
}
