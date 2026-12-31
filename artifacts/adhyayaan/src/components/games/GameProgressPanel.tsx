import { getGetGameProgressQueryKey, useGetGameProgress } from '@workspace/api-client-react';
import { CardSkeletons, ErrorPanel } from '@/components/app/bits';
import { formatIndiaDate, useAuth } from '@/lib/app';
import { bestText, GAME_LABELS, levelLabel, progressByGame, resultText } from '@/lib/games/results';

/** The student's saved results: totals and best for each level, then the latest games. */
export function GameProgressPanel() {
  const { user } = useAuth();
  const canPlay = !!user && !user.isGuide && !user.isAdmin;
  const query = useGetGameProgress({ query: { queryKey: getGetGameProgressQueryKey(), enabled: canPlay } });
  if (!canPlay) return null;
  return (
    <section className="mt-10" aria-labelledby="game-progress-title" data-testid="game-progress">
      <h2 id="game-progress-title" className="mb-4 font-display text-2xl font-semibold text-primary">Your progress</h2>
      {query.isLoading ? <CardSkeletons n={3} h="h-28" />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        : !query.data?.levels.length ? <p className="ink-card p-5 text-sm text-muted-foreground">No results yet. Finish a game and your best results will show here, on the web and in the app.</p>
        : (
          <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
            <div className="grid gap-4 sm:grid-cols-2">
              {progressByGame(query.data.levels).map(({ game, levels }) => (
                <div key={game} className="ink-card p-5">
                  <h3 className="font-semibold text-primary">{GAME_LABELS[game]}</h3>
                  <ul className="mt-2 divide-y divide-border">
                    {levels.map((l) => (
                      <li key={`${l.difficulty}-${l.mode}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                        <span className="text-foreground">{levelLabel(l)}<span className="block text-xs text-muted-foreground">{l.played} played</span></span>
                        <span className="font-semibold tabular-nums text-primary">{bestText(l)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="ink-card p-5">
              <h3 className="font-semibold text-primary">Latest games</h3>
              <ul className="mt-2 divide-y divide-border">
                {query.data.recent.map((r) => (
                  <li key={r.id} className="py-2 text-sm">
                    <span className="flex justify-between gap-3"><span className="text-foreground">{GAME_LABELS[r.game]}</span><span className="shrink-0 text-xs text-muted-foreground">{formatIndiaDate(r.createdAt)}</span></span>
                    <span className="block text-xs text-muted-foreground">{levelLabel(r)} · <strong className="text-primary">{resultText(r)}</strong></span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
    </section>
  );
}
