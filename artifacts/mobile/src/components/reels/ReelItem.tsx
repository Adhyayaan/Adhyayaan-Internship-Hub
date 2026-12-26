import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Share, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useEvent } from 'expo';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { VideoView, type VideoPlayer } from 'expo-video';
import { ArrowRight, BookOpen, Bookmark, CircleCheck, Gauge, Heart, MessageCircle, PenLine, Play, Share2, Volume2, VolumeX } from 'lucide-react-native';
import { likeReel, saveReel, unlikeReel, unsaveReel, type Reel } from '@workspace/api-client-react';
import { ORIGIN, apiUrl, authHeaders } from '../../lib/api';
import { REEL_SPEEDS, errMsg, formatCount, formatReelDuration, hashtagText, reelLanguageLabel, reelLinkHref, reelShareUrl, speedLabel, type LinkedResource, type ReelSpeed } from '../../shared';
import { colors, fonts, space } from '../../theme';
import { T } from '../../ui/Text';
import { ReelComments } from './ReelComments';
import { useReelTracker } from './tracker';

// Port of components/reels/reel-card.tsx. Sound and speed are shared by every reel on the screen.
// shortcut: no volume slider (the phone's volume keys do that), mute only.

const DOUBLE_TAP_MS = 280;

export const reelSource = (reel: Reel) => ({ uri: apiUrl(reel.videoUrl ?? ''), headers: authHeaders() });

type Props = {
  reel: Reel; active: boolean; height: number;
  /** One player for the whole feed: it moves to the active reel, so swiping never builds or tears down a player. */
  player: VideoPlayer;
  muted: boolean; onToggleMute: () => void; speed: ReelSpeed; onSpeedChange: (speed: ReelSpeed) => void;
};

export function ReelItem({ reel, active, height, player, muted, onToggleMute, speed, onSpeedChange }: Props) {
  const [liked, setLiked] = useState(reel.likedByMe);
  const [likeCount, setLikeCount] = useState(reel.likeCount);
  const [commentCount, setCommentCount] = useState(reel.commentCount);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [saved, setSaved] = useState(reel.savedByMe);
  const [burst, setBurst] = useState(0);
  const liking = useRef(false);
  const saving = useRef(false);
  const tracker = useReelTracker(reel);

  useEffect(() => { setLiked(reel.likedByMe); setLikeCount(reel.likeCount); }, [reel.likedByMe, reel.likeCount]);
  useEffect(() => { setCommentCount(reel.commentCount); }, [reel.commentCount]);
  useEffect(() => { setSaved(reel.savedByMe); }, [reel.savedByMe]);
  useEffect(() => { if (!active) tracker.reset(); }, [active, tracker]);
  useEffect(() => {
    if (!burst) return;
    const done = setTimeout(() => setBurst(0), 800);
    return () => clearTimeout(done);
  }, [burst]);

  // The heart changes at once; the server's answer then sets the true count. On failure it goes back.
  const setLike = async (next: boolean) => {
    if (liking.current || next === liked) return;
    liking.current = true;
    const before = { liked, likeCount };
    setLiked(next);
    setLikeCount((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      const state = next ? await likeReel(reel.id) : await unlikeReel(reel.id);
      setLiked(state.liked);
      setLikeCount(state.likeCount);
    } catch (error) {
      setLiked(before.liked);
      setLikeCount(before.likeCount);
      Alert.alert(next ? 'Could not like this reel' : 'Could not remove your like', errMsg(error));
    } finally {
      liking.current = false;
    }
  };

  const toggleSave = async () => {
    if (saving.current) return;
    saving.current = true;
    const next = !saved;
    setSaved(next);
    try {
      const state = next ? await saveReel(reel.id) : await unsaveReel(reel.id);
      setSaved(state.saved);
    } catch (error) {
      setSaved(!next);
      Alert.alert(next ? 'Could not save this reel' : 'Could not remove it from saved', errMsg(error));
    } finally {
      saving.current = false;
    }
  };

  // A share counts once the share sheet completes, not when it is closed unused.
  const share = async () => {
    try {
      const r = await Share.share({ title: reel.title, message: `${reel.caption || reel.title}\n${reelShareUrl(ORIGIN, reel.id)}` });
      if (r.action === Share.sharedAction) tracker.trackShare();
    } catch { /* Closed the share sheet. */ }
  };

  const nextSpeed = () => onSpeedChange(REEL_SPEEDS[(REEL_SPEEDS.indexOf(speed) + 1) % REEL_SPEEDS.length]!);

  return (
    <View style={[s.item, { height }]} accessibilityLabel={reel.title}>
      <View style={s.frame}>
        {active && reel.videoUrl ? (
          <ReelVideo reel={reel} player={player} tracker={tracker}
            onDoubleTap={() => { setBurst((n) => n + 1); void setLike(true); }} />
        ) : reel.posterUrl ? (
          <Image source={{ uri: apiUrl(reel.posterUrl), headers: authHeaders() }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : null}

        <View style={s.controls}>
          <Pressable onPress={onToggleMute} accessibilityRole="button" accessibilityLabel={muted ? 'Turn sound on' : 'Mute'} style={s.chip} hitSlop={6}>
            {muted ? <VolumeX size={18} color="#fff" /> : <Volume2 size={18} color="#fff" />}
          </Pressable>
          <Pressable onPress={nextSpeed} accessibilityRole="button" accessibilityLabel={`Playback speed: ${speedLabel(speed)}. Change speed`} style={[s.chip, s.speed, speed !== 1 && s.speedOn]} hitSlop={6}>
            <Gauge size={15} color={speed !== 1 ? colors.primary : '#fff'} />
            <T style={[s.speedText, speed !== 1 && { color: colors.primary }]}>{speed === 1 ? '1×' : speedLabel(speed)}</T>
          </Pressable>
        </View>
        {burst > 0 ? <View pointerEvents="none" style={s.burst}><Heart key={burst} size={96} color="#fff" fill="#fff" /></View> : null}

        <Svg pointerEvents="none" width="100%" height="55%" style={s.shade}>
          <Defs><LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#0f142d" stopOpacity="0" /><Stop offset="1" stopColor="#0f142d" stopOpacity="0.9" /></LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#shade)" />
        </Svg>
        <View pointerEvents="box-none" style={s.overlay}>
          <View style={s.metaRow}>
            <T style={s.meta}>{reelLanguageLabel(reel.language)}{reel.durationSeconds ? ` · ${formatReelDuration(reel.durationSeconds)}` : ''}</T>
            {tracker.watched ? <View style={s.watched}><CircleCheck size={13} color="#fff" /><T style={s.watchedText}>Watched</T></View> : null}
          </View>
          <T style={s.title}>{reel.title}</T>
          {reel.linkedResource ? <Bridge reelId={reel.id} resource={reel.linkedResource as LinkedResource} onOpen={tracker.trackCta} /> : null}
          {reel.caption ? <T numberOfLines={3} style={s.caption}>{reel.caption}</T> : null}
          {reel.hashtags.length > 0 ? <T numberOfLines={1} style={s.tags}>{hashtagText(reel.hashtags)}</T> : null}
        </View>

        <View style={s.actions}>
          <Action label={`${liked ? 'Unlike' : 'Like'} ${reel.title}. ${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`} onPress={() => void setLike(!liked)} text={formatCount(likeCount)} on={liked}>
            <Heart size={26} color={liked ? '#ff4d6d' : '#fff'} fill={liked ? '#ff4d6d' : 'none'} />
          </Action>
          <Action label={`Comments, ${commentCount}`} onPress={() => setCommentsOpen(true)} text={formatCount(commentCount)}>
            <MessageCircle size={26} color="#fff" />
          </Action>
          <Action label={saved ? `Remove ${reel.title} from saved` : `Save ${reel.title}`} onPress={() => void toggleSave()} text={saved ? 'Saved' : 'Save'} on={saved}>
            <Bookmark size={26} color={saved ? colors.turmeric : '#fff'} fill={saved ? colors.turmeric : 'none'} />
          </Action>
          <Action label={`Share ${reel.title}`} onPress={() => void share()} text="Share">
            <Share2 size={26} color="#fff" />
          </Action>
        </View>
      </View>
      <ReelComments reel={reel} open={commentsOpen} onClose={() => setCommentsOpen(false)} onCountChange={(d) => setCommentCount((n) => Math.max(0, n + d))} />
    </View>
  );
}

function ReelVideo({ reel, player, tracker, onDoubleTap }: {
  reel: Reel; player: VideoPlayer; tracker: ReturnType<typeof useReelTracker>; onDoubleTap: () => void;
}) {
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [progress, setProgress] = useState(0);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(tapTimer.current), []);
  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      const d = player.duration;
      if (!Number.isFinite(d) || d <= 0) return;
      setProgress(currentTime / d);
      tracker.onTime(currentTime, d);
    });
    const end = player.addListener('playToEnd', () => tracker.onEnded());
    return () => { sub.remove(); end.remove(); };
  }, [player, tracker]);

  const togglePlay = () => {
    if (status === 'error') { void player.replaceAsync(reelSource(reel)).then(() => player.play()); return; }
    if (player.playing) player.pause(); else player.play();
  };
  // One tap plays or pauses; a quick second tap likes the reel instead.
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      clearTimeout(tapTimer.current);
      lastTap.current = 0;
      onDoubleTap();
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(togglePlay, DOUBLE_TAP_MS);
  };

  return (
    <>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} surfaceType="textureView" />
      <Pressable onPress={tap} style={StyleSheet.absoluteFill} accessibilityRole="button"
        accessibilityLabel={`${reel.title} video. Tap to ${isPlaying ? 'pause' : 'play'}, double-tap to like.`}>
        {!isPlaying && status !== 'loading' ? <View style={s.center}><View style={s.playBtn}><Play size={32} color="#fff" fill="#fff" /></View></View> : null}
      </Pressable>
      {status === 'loading' || status === 'error' ? (
        <View pointerEvents="none" style={s.statusWrap}>
          <View style={s.status}>
            {status === 'loading' ? <ActivityIndicator size="small" color="#fff" /> : null}
            <T style={s.statusText}>{status === 'error' ? 'Video could not load. Tap to retry.' : 'Loading video…'}</T>
          </View>
        </View>
      ) : null}
      <View pointerEvents="none" style={s.progress}><View style={[s.progressBar, { width: `${Math.round(progress * 1000) / 10}%` }]} /></View>
    </>
  );
}

function Bridge({ reelId, resource, onOpen }: { reelId: string; resource: LinkedResource; onOpen: () => void }) {
  const Icon = resource.type === 'lesson' ? BookOpen : PenLine;
  return (
    <Pressable onPress={() => { onOpen(); router.push(reelLinkHref(resource, reelId) as Href); }} accessibilityRole="link"
      accessibilityLabel={`${resource.ctaLabel}: ${resource.title}`} style={s.bridge}>
      <Icon size={16} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <T style={s.bridgeCta}>{resource.ctaLabel}</T>
        <T numberOfLines={1} style={s.bridgeTitle}>{resource.title}</T>
      </View>
      <ArrowRight size={16} color={colors.primary} />
    </Pressable>
  );
}

function Action({ label, onPress, text, on, children }: { label: string; onPress: () => void; text: string; on?: boolean; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }} style={s.action} hitSlop={4}>
      <View style={s.actionBtn}>{children}</View>
      <T style={s.actionText}>{text}</T>
    </Pressable>
  );
}

const shadow = { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };

const s = StyleSheet.create({
  item: { paddingHorizontal: space.md, paddingBottom: space.md },
  frame: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0f1335' },
  controls: { position: 'absolute', top: space.md, left: space.md, flexDirection: 'row', gap: space.sm },
  chip: { height: 36, minWidth: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  speed: { flexDirection: 'row', gap: 4, paddingHorizontal: 10 },
  speedOn: { backgroundColor: colors.primaryForeground },
  speedText: { fontFamily: fonts.bold, fontSize: 13, color: '#fff' },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  playBtn: { width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', paddingLeft: 4 },
  statusWrap: { position: 'absolute', left: 0, right: 0, top: '62%', alignItems: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  statusText: { fontSize: 14, color: '#fff' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  overlay: { position: 'absolute', left: space.lg, right: 76, bottom: space.xl, gap: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { fontSize: 12, color: 'rgba(255,255,255,0.85)', ...shadow },
  watched: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(44,109,106,0.9)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  watchedText: { fontFamily: fonts.bold, fontSize: 11, color: '#fff' },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 25, color: '#fff', ...shadow },
  caption: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.92)', ...shadow },
  tags: { fontFamily: fonts.bold, fontSize: 13, color: 'rgba(255,255,255,0.85)', ...shadow },
  bridge: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: 'rgba(252,249,243,0.95)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bridgeCta: { fontFamily: fonts.bold, fontSize: 12, color: colors.accent },
  bridgeTitle: { fontSize: 13, color: colors.primary },
  actions: { position: 'absolute', right: space.sm, bottom: space.xl, gap: space.md, alignItems: 'center' },
  action: { alignItems: 'center', gap: 2, minWidth: 56 },
  actionBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  actionText: { fontFamily: fonts.bold, fontSize: 12, color: '#fff', ...shadow },
  progress: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.25)' },
  progressBar: { height: 3, backgroundColor: colors.accent },
});
