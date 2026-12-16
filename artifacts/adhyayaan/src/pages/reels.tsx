import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Bookmark, Check, ChevronDown, ChevronUp, CircleCheck, Languages } from 'lucide-react';
import { getGetReelQueryKey, getListReelsQueryKey, getReel, listReels, useGetReelsLearnedToday } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { CardSkeletons, Empty, ErrorPanel, SignInWall } from '@/components/app/bits';
import { ReelCard } from '@/components/reels/reel-card';
import { useAuth, useTitle } from '@/lib/app';
import { REEL_LANGUAGES, reelLanguageLabel, sharedReelId, type ReelLanguageFilter, type ReelSpeed } from '@/lib/reels';
import { toast } from '@/hooks/use-toast';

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
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState<ReelSpeed>(1);
  const [savedOnly, setSavedOnly] = useState(false);
  // Dragging the volume up turns the sound on; dragging it to zero mutes. Unmuting at zero brings the volume back up.
  const changeVolume = (next: number) => { setVolume(next); setMuted(next === 0); };
  const toggleMute = () => { if (muted && volume === 0) setVolume(0.5); setMuted((m) => !m); };
  const reducedMotion = useReducedMotion();
  const feed = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const canWatch = !!user && !user.isGuide && !user.isAdmin;

  // The flag is sent only when it is on; the server treats anything but "true" as the normal feed.
  const params = savedOnly ? { language, saved: true } : { language };
  const query = useInfiniteQuery({
    queryKey: [...getListReelsQueryKey(params), 'feed'],
    queryFn: ({ pageParam, signal }) => listReels({ ...params, page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage ?? undefined,
    enabled: canWatch,
  });
  // A shared link (/reels?reel=<id>) plays that reel first, then the usual feed.
  const [sharedId] = useState(() => sharedReelId(window.location.search));
  const shared = useQuery({
    queryKey: getGetReelQueryKey(sharedId ?? ''),
    queryFn: ({ signal }) => getReel(sharedId!, { signal }),
    enabled: canWatch && !!sharedId,
    retry: false,
  });
  useEffect(() => {
    if (shared.isError) toast({ title: 'This reel is not available', description: 'It may have been taken down. Here are the latest reels.' });
  }, [shared.isError]);
  const progress = useGetReelsLearnedToday({ query: { enabled: canWatch } });
  const feedReels = query.data?.pages.flatMap((p) => p.reels) ?? [];
  const first = language === 'all' && !savedOnly && shared.data ? shared.data : null;
  const reels = first ? [first, ...feedReels.filter((r) => r.id !== first.id)] : feedReels;

  // The reel mostly on screen is the active one: it plays, the others pause.
  useEffect(() => {
    const root = feed.current;
    if (!root) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      }
    }, { root, threshold: 0.6 });
    root.querySelectorAll<HTMLElement>('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [reels.length, language, savedOnly]);

  useEffect(() => {
    if (active >= reels.length - 2 && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [active, reels.length, query]);

  // The player fills the space from its top edge to the bottom of the window (above the phone menu bar), whatever the header heights are.
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const fit = () => {
      const nav = document.querySelector<HTMLElement>('.mobile-bottom-nav');
      const below = nav && getComputedStyle(nav).display !== 'none' ? nav.offsetHeight : 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.setProperty('--rl-h', `${Math.round(window.innerHeight - top - below - 16)}px`);
      // Padding below the page can still push it past the window; take that off too, so the page itself never scrolls.
      const extra = document.documentElement.scrollHeight - window.innerHeight;
      if (extra > 0) el.style.setProperty('--rl-h', `${Math.round(window.innerHeight - top - below - 16 - extra)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });

  const go = (index: number) => {
    const target = feed.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    target?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  };
  const chooseLanguage = (code: ReelLanguageFilter) => {
    setLanguage(code);
    setActive(0);
  };
  const toggleSaved = () => {
    setSavedOnly((on) => !on);
    setActive(0);
  };
  const savedButton = (
    <Button type="button" size="sm" variant={savedOnly ? 'default' : 'secondary'} className="rl-lang-btn" aria-pressed={savedOnly} onClick={toggleSaved} data-testid="button-reel-saved">
      <Bookmark className="h-4 w-4" aria-hidden="true" fill={savedOnly ? 'currentColor' : 'none'} /><span className="rl-saved-text">Saved</span>
    </Button>
  );

  if (authLoading) return <CardSkeletons n={1} h="h-[75dvh]" />;
  if (!user) return <SignInWall what="watch Reels" />;
  if (!canWatch) return <Empty title="Reels are for students" body="Short learning videos appear here for students on their own accounts." />;

  return (
    <div className="rl-page" ref={page}>
      <h1 className="sr-only">Reels: learn something in a minute</h1>
      {query.isLoading || (shared.isLoading && !!sharedId) ? <CardSkeletons n={1} h="h-[75dvh]" />
        : query.isError ? <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        : reels.length === 0 ? (savedOnly ? (
          <Empty
            title={language === 'all' ? 'No saved reels yet' : 'No saved reels in this language'}
            body="Tap Save on any reel to keep it here and watch it again later."
            action={<Button type="button" onClick={toggleSaved} data-testid="button-reel-back-to-all">Back to all reels</Button>}
          />
        ) : (
          <Empty
            title={language === 'all' ? 'No reels yet' : 'No reels in this language yet'}
            body={language === 'all' ? 'New reels will appear here soon.' : 'Try another language, or watch reels in every language.'}
            action={language !== 'all' && <Button type="button" onClick={() => chooseLanguage('all')} data-testid="button-reel-show-all">Show all languages</Button>}
          />
        )
        ) : (
          <div className="rl-stage">
            <div className="rl-lang">
              {progress.data && progress.data.totalCount > 0 && (
                <span className="rl-watch-count" role="status" aria-label={`${progress.data.watchedCount} of ${progress.data.totalCount} reels watched`} data-testid="text-reels-watched">
                  <CircleCheck className="h-4 w-4" aria-hidden="true" />
                  <span className="tabular-nums">{progress.data.watchedCount} / {progress.data.totalCount}</span><span className="rl-watch-word">watched</span>
                </span>
              )}
              {savedButton}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" size="sm" variant="secondary" className="rl-lang-btn" aria-label={`Language: ${reelLanguageLabel(language)}. Change language`} data-testid="button-reel-language">
                    <Languages className="h-4 w-4" aria-hidden="true" />
                    <span className="rl-lang-text">{language === 'all' ? 'All' : reelLanguageLabel(language)}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {REEL_LANGUAGES.map((l) => (
                    <DropdownMenuItem key={l.code} onSelect={() => chooseLanguage(l.code)} aria-checked={language === l.code} role="menuitemradio" data-testid={`button-reel-language-${l.code}`}>
                      <Check className={`h-4 w-4 ${language === l.code ? '' : 'invisible'}`} aria-hidden="true" />
                      {l.code === 'all' ? 'All languages' : l.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div
              key={`${language}-${savedOnly}`} // A new feed per language (or the saved list) starts at the top, in step with the active reel.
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
                  <ReelCard reel={reel} active={index === active} autoplay={!reducedMotion} muted={muted} volume={volume} onToggleMute={toggleMute} onVolumeChange={changeVolume} speed={speed} onSpeedChange={setSpeed} />
                </div>
              ))}
            </div>
            <div className="rl-nav">
              <button type="button" className="rl-nav-btn" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Previous reel" data-testid="button-reel-prev"><ChevronUp className="h-7 w-7" /></button>
              <button type="button" className="rl-nav-btn" onClick={() => go(active + 1)} disabled={active >= reels.length - 1} aria-label="Next reel" data-testid="button-reel-next"><ChevronDown className="h-7 w-7" /></button>
            </div>
          </div>
        )}
    </div>
  );
}
