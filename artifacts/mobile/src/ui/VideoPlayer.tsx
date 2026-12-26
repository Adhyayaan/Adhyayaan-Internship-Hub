import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Captions, PlayCircle, RotateCw, VideoOff } from 'lucide-react-native';
import { apiUrl, authHeaders } from '../lib/api';
import { colors, fonts, radius, space } from '../theme';
import { T } from './Text';
import { cueAt, parseVtt, type Cue } from './vtt';

/**
 * Native video player for the app's own media (lesson videos, reels). The video loads only after a tap, sends the
 * app's sign-in headers, and draws captions from a WebVTT file over the picture.
 */
export function VideoPlayer({ src, captionsUrl, title, meta, aspect = 16 / 9, autoPlay = false, loop = false, poster }: {
  src: string;
  captionsUrl?: string | null;
  title: string;
  meta?: string;
  aspect?: number;
  /** Start without the tap-to-play cover (reels). */
  autoPlay?: boolean;
  loop?: boolean;
  poster?: ReactNode;
}) {
  const [started, setStarted] = useState(autoPlay);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setStarted(autoPlay); }, [src, autoPlay]);

  if (!started) {
    return (
      <Pressable onPress={() => setStarted(true)} accessibilityRole="button" accessibilityLabel={`Play video: ${title}`} style={[s.frame, { aspectRatio: aspect }, s.cover]}>
        {poster}
        <PlayCircle size={52} color={colors.primaryForeground} />
        <T style={s.title}>{title}</T>
        {meta ? <T style={s.meta}>{meta}</T> : null}
      </Pressable>
    );
  }
  return <Player key={`${src}-${attempt}`} src={src} captionsUrl={captionsUrl} title={title} aspect={aspect} loop={loop} onRetry={() => setAttempt((a) => a + 1)} />;
}

function Player({ src, captionsUrl, title, aspect, loop, onRetry }: { src: string; captionsUrl?: string | null; title: string; aspect: number; loop: boolean; onRetry: () => void }) {
  const player = useVideoPlayer({ uri: apiUrl(src), headers: authHeaders() }, (p) => {
    p.loop = loop;
    p.timeUpdateEventInterval = 0.25;
    p.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const cues = useCaptions(captionsUrl);
  const [captionsOn, setCaptionsOn] = useState(true);
  const cue = captionsOn ? cueAt(cues, time.currentTime) : '';

  if (status === 'error') {
    return (
      <View style={[s.frame, { aspectRatio: aspect }, s.cover]} accessibilityRole="alert">
        <VideoOff size={32} color={colors.primaryForeground} />
        <T style={s.meta}>The video could not be played. Check your connection and try again.</T>
        <Pressable onPress={onRetry} accessibilityRole="button" style={s.retry}><RotateCw size={14} color={colors.primary} /><T style={s.retryText}>Try again</T></Pressable>
      </View>
    );
  }
  return (
    <View style={[s.frame, { aspectRatio: aspect }]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }} allowsPictureInPicture={false}
        surfaceType="textureView" accessibilityLabel={title} />
      {status === 'loading' ? <View pointerEvents="none" style={s.loading}><ActivityIndicator color={colors.primaryForeground} /></View> : null}
      {cue ? <View pointerEvents="none" style={s.cueWrap}><T style={s.cue}>{cue}</T></View> : null}
      {cues.length ? (
        <Pressable onPress={() => setCaptionsOn((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: captionsOn }} accessibilityLabel="Captions"
          hitSlop={8} style={[s.cc, captionsOn && s.ccOn]}>
          <Captions size={16} color={captionsOn ? colors.primary : colors.primaryForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

function useCaptions(url?: string | null): Cue[] {
  const [cues, setCues] = useState<Cue[]>([]);
  useEffect(() => {
    if (!url) { setCues([]); return; }
    let live = true;
    // The app's fetch adds the sign-in headers for our own server.
    fetch(apiUrl(url)).then((r) => (r.ok ? r.text() : '')).then((t) => { if (live) setCues(parseVtt(t)); }).catch(() => { if (live) setCues([]); });
    return () => { live = false; };
  }, [url]);
  return cues;
}

const s = StyleSheet.create({
  frame: { width: '100%', backgroundColor: '#141a45', borderRadius: radius.lg, overflow: 'hidden' },
  cover: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.lg, backgroundColor: colors.primary },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.primaryForeground, textAlign: 'center' },
  meta: { fontSize: 13, lineHeight: 18, color: '#fcf9f3bf', textAlign: 'center' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  cueWrap: { position: 'absolute', left: space.md, right: space.md, bottom: 56, alignItems: 'center' },
  cue: { fontSize: 15, lineHeight: 21, color: '#fff', backgroundColor: '#000000b3', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4, overflow: 'hidden', textAlign: 'center' },
  cc: { position: 'absolute', top: space.sm, right: space.sm, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000066' },
  ccOn: { backgroundColor: colors.primaryForeground },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primaryForeground, borderRadius: 999, paddingHorizontal: 14, minHeight: 36 },
  retryText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
});
