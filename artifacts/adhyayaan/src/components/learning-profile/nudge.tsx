import { Link } from 'wouter';
import { ArrowRight, Clock } from 'lucide-react';
import { getGetLearningProfileQueryKey, useGetLearningProfile } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { profileNextStep } from '@/lib/learning-profile-progress';
import { fmtDate, tr } from '@/lib/learning-profile-i18n';
import { coreProfilePercent } from '@/lib/learning-profile-progress';

/**
 * Dashboard prompt for the learning profile. Existing students who only took the old assessment are invited,
 * not blocked; students with part 1 done see when part 2 is due.
 */
export function ProfileNudge() {
  const q = useGetLearningProfile({ query: { queryKey: getGetLearningProfileQueryKey() } });
  const step = profileNextStep(q.data);
  if (!q.data || !step) return null;
  const lang = 'en' as const;

  if (step.kind === 'core') {
    const pct = coreProfilePercent(q.data);
    return (
      <section aria-labelledby="today-profile" className="pn-card flex flex-wrap items-center gap-3 rounded-xl bg-primary px-4 py-3 text-primary-foreground" data-testid="nudge-profile-core">
        <span aria-hidden className="relative grid h-10 w-10 shrink-0 place-items-center">
          <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
            <circle cx="24" cy="24" r="21" fill="none" strokeWidth="3.5" className="stroke-white/15" />
            <circle cx="24" cy="24" r="21" fill="none" strokeWidth="3.5" strokeLinecap="round" pathLength={100} strokeDasharray="100" className="pn-ring stroke-[hsl(var(--turmeric))]" style={{ strokeDashoffset: 100 - pct }} />
          </svg>
          <span className="text-[11px] font-semibold tabular-nums">{pct}%</span>
        </span>
        <div className="min-w-0 grow basis-56">
          <p className="text-sm">
            <strong id="today-profile" className="font-semibold">Complete your profile.</strong>{' '}
            <span className="text-primary-foreground/75">Help Adhya understand how you learn.</span>
          </p>
          <div role="progressbar" aria-label="Learning profile completed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="pn-bar h-full origin-left rounded-full bg-[hsl(var(--turmeric))]" style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
        </div>
        <Button asChild size="sm" className="pn-cta min-h-9 bg-[hsl(var(--turmeric))] font-semibold text-primary hover:bg-[hsl(var(--turmeric))]"><Link href={step.href} data-testid="link-nudge-profile">{step.inProgress ? 'Continue' : 'Start'}<ArrowRight aria-hidden className="pn-arrow ml-1.5 h-4 w-4" /></Link></Button>
      </section>
    );
  }

  const overdue = step.dueAt ? Date.parse(step.dueAt) < Date.now() : false;
  return (
    <section aria-labelledby="today-profile" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-white px-4 py-3" data-testid="nudge-profile-full">
      <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${overdue ? 'bg-destructive/10 text-destructive' : 'bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))]'}`}><Clock className="h-5 w-5" /></span>
      <p className="min-w-0 grow basis-56 text-sm">
        <strong id="today-profile" className="font-semibold text-primary">Learning profile, part 2.</strong>{' '}
        <span className="text-muted-foreground">
          Interests, puzzles and real situations, about {step.minutes} minutes.
          {step.dueAt && <> <span className={overdue ? 'font-medium text-destructive' : ''}>{tr(lang, overdue ? 'overdue' : 'dueBy', { date: fmtDate(step.dueAt, lang) })}</span>.</>}
        </span>
      </p>
      <div className="flex gap-2">
        <Button asChild size="sm" variant="ghost" className="min-h-9"><Link href="/learning-profile">View profile</Link></Button>
        <Button asChild size="sm" className="min-h-9"><Link href={step.href} data-testid="link-nudge-profile">{step.inProgress ? 'Continue' : 'Start part 2'}<ArrowRight aria-hidden className="ml-1.5 h-4 w-4" /></Link></Button>
      </div>
    </section>
  );
}
