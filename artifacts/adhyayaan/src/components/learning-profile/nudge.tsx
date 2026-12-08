import { Link } from 'wouter';
import { ArrowRight, Clock, Sparkles } from 'lucide-react';
import { getGetLearningProfileQueryKey, useGetLearningProfile } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { profileNextStep } from '@/pages/learning-profile';
import { fmtDate, tr } from '@/lib/learning-profile-i18n';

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
    return (
      <section aria-labelledby="today-profile" className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-white px-4 py-3" data-testid="nudge-profile-core">
        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent"><Sparkles className="h-5 w-5" /></span>
        <p className="min-w-0 grow basis-56 text-sm">
          <strong id="today-profile" className="font-semibold text-primary">
            {q.data.hasLegacyReport ? 'Try the new learning profile.' : 'Build your learning profile.'}
          </strong>{' '}
          <span className="text-muted-foreground">
            About {q.data.sittings[0]?.minutes ?? 8} minutes. Adhya, practice and study help will then explain things the way that suits you.
          </span>
        </p>
        <Button asChild size="sm" className="min-h-9"><Link href={step.href} data-testid="link-nudge-profile">{step.inProgress ? 'Continue' : 'Start'}<ArrowRight aria-hidden className="ml-1.5 h-4 w-4" /></Link></Button>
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
