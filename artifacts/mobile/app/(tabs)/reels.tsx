import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, Pressable, StyleSheet, View, type ListViewToken } from 'react-native';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useVideoPlayer } from 'expo-video';
import { Bookmark, CircleCheck } from 'lucide-react-native';
import { getGetReelQueryKey, getListReelsQueryKey, getReel, listReels, useGetReelsLearnedToday, type Reel } from '@workspace/api-client-react';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { BackLink, Empty, ErrorPanel, Skeleton } from '../../src/ui/bits';
import { FilterSelect } from '../../src/components/explore/Filters';
import { ReelItem, reelSource } from '../../src/components/reels/ReelItem';
import { useAuth } from '../../src/lib/auth';
import { REEL_LANGUAGES, type ReelLanguageFilter, type ReelSpeed } from '../../src/shared';
import { colors, fonts, space } from '../../src/theme';

// Port of pages/reels.tsx: a vertical feed, one reel per screen; the reel mostly on screen plays, the others show their poster.

const LANGS = REEL_LANGUAGES.map((l) => ({ k: l.code, l: l.code === 'all' ? 'All languages' : l.label }));

export default function ReelsScreen() {
  const { user, isLoading: authLoading } = useAuth();
  const { reel: sharedId } = useLocalSearchParams<{ reel?: string }>();
  const [language, setLanguage] = useState<ReelLanguageFilter>('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(false); // the app plays sound; the web starts muted
  const [speed, setSpeed] = useState<ReelSpeed>(1);
  const [height, setHeight] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const list = useRef<FlatList<Reel>>(null);
  const canWatch = !!user && !user.isGuide && !user.isAdmin;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => sub.remove();
  }, []);

  // The flag is sent only when it is on; the server treats anything but "true" as the normal feed.
  const params = savedOnly ? { language, saved: true } : { language };
  const query = useInfiniteQuery({
    queryKey: [...getListReelsQueryKey(params), 'feed'],
    queryFn: ({ pageParam, signal }) => listReels({ ...params, page: pageParam }, { signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage ?? undefined,
    enabled: canWatch,
  });
  // A shared link (adhyayaan://reels?reel=<id>) plays that reel first, then the usual feed.
  const shared = useQuery({
    queryKey: getGetReelQueryKey(sharedId ?? ''),
    queryFn: ({ signal }) => getReel(sharedId!, { signal }),
    enabled: canWatch && !!sharedId,
    retry: false,
  });
  useEffect(() => {
    if (shared.isError) Alert.alert('This reel is not available', 'It may have been taken down. Here are the latest reels.');
  }, [shared.isError]);
  const progress = useGetReelsLearnedToday({ query: { enabled: canWatch } });
  const feedReels = query.data?.pages.flatMap((p) => p.reels) ?? [];
  const first = language === 'all' && !savedOnly && shared.data ? shared.data : null;
  const reels = first ? [first, ...feedReels.filter((r) => r.id !== first.id)] : feedReels;

  const player = useVideoPlayer(null, (p) => { p.loop = true; p.muted = false; p.timeUpdateEventInterval = 0.25; });
  useEffect(() => { player.muted = muted; }, [player, muted]);
  useEffect(() => { player.playbackRate = speed; }, [player, speed]);
  // The shared player loads whichever reel is on screen; the previous one's stream is released.
  const current = reels[active];
  // Tab screens stay mounted when you leave them, so the player must be paused on blur or it keeps playing.
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const resumeOnFocus = useRef(false);
  useEffect(() => {
    if (!focused) { resumeOnFocus.current = player.playing; player.pause(); }
    else if (resumeOnFocus.current) { resumeOnFocus.current = false; player.play(); }
  }, [player, focused]);
  useEffect(() => {
    if (!current?.videoUrl) { player.pause(); return; }
    let live = true;
    void player.replaceAsync(reelSource(current)).then(() => {
      if (!live) return;
      player.playbackRate = speed;
      if (reducedMotion) return;
      // Loaded after the user left: start it when they come back.
      if (focusedRef.current) player.play(); else resumeOnFocus.current = true;
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, current?.id]);

  useEffect(() => {
    if (active >= reels.length - 2 && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  }, [active, reels.length, query]);

  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const top = viewableItems.find((v) => v.isViewable);
    if (top?.index != null) setActive(top.index);
  }).current;
  const restart = useCallback(() => { setActive(0); list.current?.scrollToOffset({ offset: 0, animated: false }); }, []);
  const chooseLanguage = (code: string) => { setLanguage(code as ReelLanguageFilter); restart(); };
  const toggleSaved = () => { setSavedOnly((on) => !on); restart(); };

  if (authLoading) return <Screen><Skeleton height={520} /></Screen>;
  if (!user) return <Screen><BackLink label="Back" fallback="/" /><Empty title="Sign in to watch Reels" body="Short learning videos for students." /></Screen>;
  if (!canWatch) return <Screen><BackLink label="Back" fallback="/" /><Empty title="Reels are for students" body="Short learning videos appear here for students on their own accounts." /></Screen>;

  return (
    <Screen scroll={false}>
      <View style={s.bar}>
        <View style={s.tools}>
          {progress.data && progress.data.totalCount > 0 ? (
            <View style={s.count} accessibilityRole="text" accessibilityLabel={`${progress.data.watchedCount} of ${progress.data.totalCount} reels watched`}>
              <CircleCheck size={15} color={colors.ledger} />
              <T style={s.countText}>{progress.data.watchedCount} / {progress.data.totalCount}</T>
            </View>
          ) : null}
          <Pressable onPress={toggleSaved} accessibilityRole="button" accessibilityState={{ selected: savedOnly }} style={[s.saved, savedOnly && s.savedOn]}>
            <Bookmark size={15} color={savedOnly ? colors.primaryForeground : colors.primary} fill={savedOnly ? colors.primaryForeground : 'none'} />
            <T style={[s.savedText, savedOnly && { color: colors.primaryForeground }]}>Saved</T>
          </Pressable>
          <FilterSelect value={language} onChange={chooseLanguage} options={LANGS} label="Reel language" prefix=" " />
        </View>
      </View>
      <View style={s.fill} onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}>
        {query.isLoading || (shared.isLoading && !!sharedId) || !height ? (
          <View style={s.pad}><Skeleton height={Math.max(height - space.lg, 320)} /></View>
        ) : query.isError ? (
          <View style={s.pad}><ErrorPanel error={query.error} onRetry={() => void query.refetch()} /></View>
        ) : reels.length === 0 ? (
          <View style={s.pad}>
            {savedOnly ? (
              <Empty title={language === 'all' ? 'No saved reels yet' : 'No saved reels in this language'} body="Tap Save on any reel to keep it here and watch it again later."
                action={<Button onPress={toggleSaved}>Back to all reels</Button>} />
            ) : (
              <Empty title={language === 'all' ? 'No reels yet' : 'No reels in this language yet'}
                body={language === 'all' ? 'New reels will appear here soon.' : 'Try another language, or watch reels in every language.'}
                action={language !== 'all' ? <Button onPress={() => chooseLanguage('all')}>Show all languages</Button> : undefined} />
            )}
          </View>
        ) : (
          <FlatList
            key={`${language}-${savedOnly}`}
            ref={list}
            data={reels}
            keyExtractor={(r) => r.id}
            renderItem={({ item, index }) => (
              <ReelItem reel={item} active={index === active} player={player} height={height}
                muted={muted} onToggleMute={() => setMuted((m) => !m)} speed={speed} onSpeedChange={setSpeed} />
            )}
            pagingEnabled
            snapToInterval={height}
            decelerationRate="fast"
            showsVerticalScrollIndicator={false}
            getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            windowSize={3}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            accessibilityLabel="Reels. Swipe up or down to move between reels."
          />
        )}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  tools: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  countText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.secondary },
  savedOn: { backgroundColor: colors.primary },
  savedText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  fill: { flex: 1 },
  pad: { padding: space.lg },
});
