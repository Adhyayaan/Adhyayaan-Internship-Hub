import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { getListReelsQueryKey, listReels } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { CardSkeletons, Empty, ErrorPanel, PageHeader, SignInWall } from '@/components/app/bits';
import { ReelCard } from '@/components/reels/reel-card';
import { useAuth, useTitle } from '@/lib/app';
import { REEL_LANGUAGES, type ReelLanguageFilter } from '@/lib/reels';

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}

export default function ReelsPage() {
  useTitle('Reels');
  const { user, isLoading: authLoading } = useAuth();
  const [language, setLanguage] = useState<ReelLanguageFilter>('all');
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const reducedMotion = useReducedMotion();
  const feed = useRef<HTMLDivElement>(null);
  const canWatch = !!user && !user.isGuide && !user.isAdmin;

  const params = { language };
  const query = useInfiniteQuery({
    queryKey: [...getListReelsQueryKey(params), 'feed'],
    queryFn: ({ pageParam, signal }) => listReels({ ...params, page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage ?? undefined,
    enabled: canWatch,
  });
  const reels = query.data?.pages.flatMap((p) => p.reels) ?? [];

  // The reel mostly on screen is the active one: it plays, the others pause.
  useEffect(() => {
    const root = feed.current;
    if (!root) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
    }, { root, threshold: 0.6 });
    root.querySelectorAll<HTMLElement>('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [reels.length, language]);

  useEffect(() => {
    if (active >= reels.length - 2 && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [active, reels.length, query]);

  const go = (index: number) => {
    const target = feed.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    target?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  };
  const chooseLanguage = (code: ReelLanguageFilter) => {
    setLanguage(code);
    setActive(0);
  };

  if (authLoading) return <CardSkeletons n={1} h="h-[60dvh]" />;
  if (!user) return <SignInWall what="watch Reels" />;
  if (!canWatch) return <Empty title="Reels are for students" body="Short learning videos appear here for students on their own accounts." />;

  return (
    <div className="rl-page">
      <PageHeader kicker="Reels" title="Learn something in a minute" sub="Short videos to learn a new idea or keep you going. Sound is off until you turn it on." />
      <div className="rl-chips" role="group" aria-label="Language">
        {REEL_LANGUAGES.map((l) => (
          <Button key={l.code} type="button" size="sm" variant={language === l.code ? 'default' : 'outline'} aria-pressed={language === l.code} onClick={() => chooseLanguage(l.code)} data-testid={`button-reel-language-${l.code}`}>
            {l.label}
          </Button>
        ))}
      </div>
      {query.isLoading ? <CardSkeletons n={1} h="h-[60dvh]" />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        : reels.length === 0 ? (
          <Empty
            title={language === 'all' ? 'No reels yet' : 'No reels in this language yet'}
            body={language === 'all' ? 'New reels will appear here soon.' : 'Try another language, or watch reels in every language.'}
            action={language !== 'all' && <Button type="button" onClick={() => chooseLanguage('all')} data-testid="button-reel-show-all">Show all languages</Button>}
          />
        ) : (
          <div className="rl-stage">
            <div
              key={language} // A new feed per language starts at the top, in step with the active reel.
              ref={feed}
              className="rl-feed"
              tabIndex={0}
              aria-label="Reels. Use the up and down arrow keys to move between reels."
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); go(Math.min(active + 1, reels.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); go(Math.max(active - 1, 0)); }
              }}
              data-testid="reels-feed"
            >
              {reels.map((reel, index) => (
                <div key={reel.id} data-index={index} className="rl-slot">
                  <ReelCard reel={reel} active={index === active} autoplay={!reducedMotion} muted={muted} onToggleMute={() => setMuted((m) => !m)} />
                </div>
              ))}
            </div>
            <div className="rl-nav">
              <Button type="button" size="icon" variant="outline" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Previous reel"><ChevronUp className="h-5 w-5" /></Button>
              <Button type="button" size="icon" variant="outline" onClick={() => go(active + 1)} disabled={active >= reels.length - 1} aria-label="Next reel"><ChevronDown className="h-5 w-5" /></Button>
            </div>
          </div>
        )}
    </div>
  );
}
