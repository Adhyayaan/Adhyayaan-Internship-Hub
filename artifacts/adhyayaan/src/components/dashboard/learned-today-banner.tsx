import { Link } from 'wouter';
import { ArrowRight, Clapperboard, CircleCheck } from 'lucide-react';
import { useGetReelsLearnedToday } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/app';

/** Reels the student finished today (India time), or a nudge to watch one. Students only; nothing shows while it loads or if it fails. */
export function LearnedTodayBanner() {
  const { user } = useAuth();
  const canWatch = !!user && !user.isGuide && !user.isAdmin;
  const today = useGetReelsLearnedToday({ query: { enabled: canWatch } });
  if (!canWatch || !today.data || today.data.totalCount === 0) return null;
  const { reelsCompletedToday: n, reels } = today.data;
  const shown = reels.slice(0, 3);

  return (
    <section className="ink-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4" aria-labelledby="learned-today-heading" data-testid="section-learned-today">
      <span className={`grid h-11 w-11 flex-none place-items-center rounded-full ${n ? 'bg-[hsl(var(--ledger)/.12)] text-[hsl(var(--ledger))]' : 'bg-secondary text-primary'}`} aria-hidden="true">
        {n ? <CircleCheck className="h-5 w-5" /> : <Clapperboard className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="learned-today-heading" className="font-semibold text-primary" data-testid="text-learned-today">
          {n === 0 ? 'No reels watched yet today' : `You learned from ${n} ${n === 1 ? 'reel' : 'reels'} today`}
        </h2>
        {n === 0 ? (
          <p className="text-sm text-muted-foreground">A reel takes about a minute. Watch one to learn something new before you start work.</p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {shown.map((reel) => (
              <li key={reel.id} className="min-w-0 max-w-full truncate">
                <Link href={`/reels?reel=${encodeURIComponent(reel.id)}`} className="hover:text-primary hover:underline">{reel.title}</Link>
              </li>
            ))}
            {reels.length > shown.length && <li>and {reels.length - shown.length} more</li>}
          </ul>
        )}
      </div>
      <Button asChild variant={n ? 'outline' : 'default'} className="min-h-11 flex-none self-start sm:self-center" data-testid="button-learned-today-reels">
        <Link href="/reels">{n ? 'Watch another' : 'Watch a reel'}<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" /></Link>
      </Button>
    </section>
  );
}
