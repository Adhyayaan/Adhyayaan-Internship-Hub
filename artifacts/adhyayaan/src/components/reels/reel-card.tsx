import { useEffect, useRef, useState } from 'react';
import { Bookmark, CircleCheck, Gauge, Heart, MessageCircle, Pause, Play, Share2, Volume1, Volume2, VolumeX } from 'lucide-react';
import { likeReel, saveReel, unlikeReel, unsaveReel, type Reel } from '@workspace/api-client-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/app';
import { apiAsset } from '@/lib/reels-asset';
import { REEL_SPEEDS, formatCount, formatReelDuration, hashtagText, reelLanguageLabel, reelShareUrl, speedLabel, type ReelSpeed } from '@/lib/reels';
import { useReelTracker } from '@/lib/use-reel-tracker';
import { ReelActionBridge } from './reel-action-bridge';
import { ReelComments } from './reel-comments';

const DOUBLE_TAP_MS = 280;

type Props = {
  reel: Reel; active: boolean; autoplay: boolean;
  /** Sound is shared by every reel on the page: muting or changing the volume on one carries to the next. */
  muted: boolean; volume: number; onToggleMute: () => void; onVolumeChange: (volume: number) => void;
  /** Playback speed is shared the same way. */
  speed: ReelSpeed; onSpeedChange: (speed: ReelSpeed) => void;
};

export function ReelCard({ reel, active, autoplay, muted, volume, onToggleMute, onVolumeChange, speed, onSpeedChange }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [progress, setProgress] = useState(0);
  const resumeAt = useRef(0);
  const [liked, setLiked] = useState(reel.likedByMe);
  const [likeCount, setLikeCount] = useState(reel.likeCount);
  const [commentCount, setCommentCount] = useState(reel.commentCount);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [saved, setSaved] = useState(reel.savedByMe);
  const saving = useRef(false);
  const [burst, setBurst] = useState(0);
  const liking = useRef(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<number | undefined>(undefined);
  const tracker = useReelTracker(reel);

  // A refetched feed brings fresh counts from the server.
  useEffect(() => { setLiked(reel.likedByMe); setLikeCount(reel.likeCount); }, [reel.likedByMe, reel.likeCount]);
  useEffect(() => { setCommentCount(reel.commentCount); }, [reel.commentCount]);
  useEffect(() => { setSaved(reel.savedByMe); }, [reel.savedByMe]);
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);
  useEffect(() => {
    if (!burst) return;
    const done = window.setTimeout(() => setBurst(0), 800);
    return () => window.clearTimeout(done);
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
      toast({ title: next ? 'Could not like this reel' : 'Could not remove your like', description: errMsg(error), variant: 'destructive' });
    } finally {
      liking.current = false;
    }
  };

  // Saving works like liking: the bookmark changes at once and goes back if the server refuses.
  const toggleSave = async () => {
    if (saving.current) return;
    saving.current = true;
    const next = !saved;
    setSaved(next);
    try {
      const state = next ? await saveReel(reel.id) : await unsaveReel(reel.id);
      setSaved(state.saved);
      toast({ title: state.saved ? 'Saved' : 'Removed from saved', description: state.saved ? 'Find it any time under Saved, at the top of Reels.' : undefined });
    } catch (error) {
      setSaved(!next);
      toast({ title: next ? 'Could not save this reel' : 'Could not remove it from saved', description: errMsg(error), variant: 'destructive' });
    } finally {
      saving.current = false;
    }
  };

  // One tap plays or pauses; a quick second tap likes the reel instead, with a heart, as on Instagram.
  const tapVideo = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      window.clearTimeout(tapTimer.current);
      lastTap.current = 0;
      setBurst((n) => n + 1);
      void setLike(true);
      return;
    }
    lastTap.current = now;
    tapTimer.current = window.setTimeout(togglePlay, DOUBLE_TAP_MS);
  };

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!active) {
      window.clearTimeout(tapTimer.current);
      lastTap.current = 0;
      el.pause();
      if (el.currentSrc) el.load(); // Release the stream when this reel leaves view.
      setPlaying(false);
      setBuffering(false);
      setPlaybackError(false);
      tracker.reset();
    } else if (autoplay) {
      void el.play().catch(() => {}); // Some browsers require a tap. Media events drive the playback UI.
    }
  }, [active, autoplay]);

  useEffect(() => { if (video.current) video.current.volume = volume; }, [volume]);
  // defaultPlaybackRate keeps the speed when the video reloads or loops.
  useEffect(() => { const el = video.current; if (el) { el.defaultPlaybackRate = speed; el.playbackRate = speed; } }, [speed]);
  const level = muted ? 0 : volume;
  const SoundIcon = level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2;

  const togglePlay = () => {
    const el = video.current;
    if (!el || !active) return;
    if (el.error) {
      setPlaybackError(false);
      el.load();
    }
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  };

  // The phone's own share sheet where there is one; otherwise copy the link.
  // A share counts once the sheet completes or the link is copied, not when the sheet is closed unused.
  const share = async () => {
    const url = reelShareUrl(window.location.origin, reel.id);
    if (navigator.share) {
      try { await navigator.share({ title: reel.title, text: reel.caption || reel.title, url }); tracker.trackShare(); } catch { /* Closed the share sheet. */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      tracker.trackShare();
      toast({ title: 'Link copied', description: 'Anyone with a student account can open this reel.' });
    } catch {
      toast({ title: 'Could not copy the link', description: url, variant: 'destructive' });
    }
  };

  return (
    <article className="rl-item" aria-label={reel.title} data-testid={`reel-${reel.id}`}>
      <div className="rl-frame">
        {reel.videoUrl && (
          <video
            ref={video}
            className="rl-video"
            src={active ? apiAsset(reel.videoUrl) : undefined}
            poster={reel.posterUrl ? apiAsset(reel.posterUrl) : undefined}
            muted={muted}
            loop
            playsInline
            preload={active ? 'auto' : 'none'}
            controlsList="nodownload"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              el.playbackRate = speed;
              el.volume = volume;
              if (resumeAt.current > 0 && resumeAt.current < el.duration) el.currentTime = resumeAt.current;
            }}
            onPlay={() => setPlaying(true)}
            onPlaying={() => { setBuffering(false); setPlaybackError(false); }}
            onWaiting={(e) => { if (active && !e.currentTarget.paused) setBuffering(true); }}
            onPause={() => { setPlaying(false); setBuffering(false); }}
            onError={() => { if (active) { setPlaybackError(true); setPlaying(false); setBuffering(false); } }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (!active || !Number.isFinite(v.duration) || v.duration <= 0) return;
              resumeAt.current = v.currentTime;
              setProgress(v.currentTime / v.duration);
              tracker.onTimeUpdate(v);
            }}
            onEnded={() => { if (active) tracker.onEnded(); }}
            onClick={tapVideo}
            aria-label={`${reel.title} video. Tap to play or pause, double-tap to like.`}
          />
        )}
        <button type="button" className={`rl-center ${playing ? 'is-playing' : ''}`} onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} data-testid="button-reel-play">
          {playing ? <Pause className="h-8 w-8" fill="currentColor" /> : <Play className="ml-1 h-8 w-8" fill="currentColor" />}
        </button>
        {active && (buffering || playbackError) && (
          <p role="status" className="pointer-events-none absolute inset-x-4 top-[65%] z-10 mx-auto w-fit rounded-lg bg-black/75 px-3 py-2 text-center text-sm text-white">
            {playbackError ? 'Video could not load. Press Play to retry.' : 'Loading video…'}
          </p>
        )}
        {/* Top left: sound (the button mutes; pointing at it opens a volume bar), then playback speed. */}
        <div className="rl-controls">
        <div className="rl-sound" data-testid="reel-sound">
          <button type="button" className="rl-sound-btn" onClick={onToggleMute} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Mute'} data-testid="button-reel-sound">
            <SoundIcon className="h-5 w-5" />
          </button>
          <input
            type="range" className="rl-volume" min={0} max={1} step={0.05} value={level}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            style={{ '--rl-vol': `${Math.round(level * 100)}%` } as React.CSSProperties}
            aria-label="Volume" aria-valuetext={`${Math.round(level * 100)}%`} data-testid="input-reel-volume"
          />
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button type="button" className={`rl-speed ${speed !== 1 ? 'is-changed' : ''}`} aria-label={`Playback speed: ${speedLabel(speed)}. Change speed`} data-testid="button-reel-speed">
              <Gauge className="h-4 w-4" aria-hidden="true" /><span>{speed === 1 ? '1×' : speedLabel(speed)}</span>
            </button>
          </DropdownMenuTrigger>
          {/* Arrow keys move through the speeds here, not to the next reel. */}
          <DropdownMenuContent align="start" className="min-w-[9rem]" onKeyDown={(e) => e.stopPropagation()} data-testid="menu-reel-speed">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Playback speed</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={String(speed)} onValueChange={(value) => onSpeedChange(Number(value) as ReelSpeed)}>
              {REEL_SPEEDS.map((s) => (
                <DropdownMenuRadioItem key={s} value={String(s)} className="tabular-nums" data-testid={`button-reel-speed-${s}`}>{speedLabel(s)}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
        {burst > 0 && <Heart key={burst} aria-hidden className="rl-burst" fill="currentColor" strokeWidth={1.5} />}
        <div className="rl-overlay">
          <p className="rl-meta">
            {reelLanguageLabel(reel.language)}{reel.durationSeconds ? ` · ${formatReelDuration(reel.durationSeconds)}` : ''}
            {tracker.watched && <span className="rl-watched" data-testid="badge-reel-watched"><CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />Watched</span>}
          </p>
          <h2 className="rl-title font-display">{reel.title}</h2>
          {reel.linkedResource && <ReelActionBridge reelId={reel.id} resource={reel.linkedResource} onOpen={tracker.trackCta} />}
          {reel.caption && <p className="rl-caption">{reel.caption}</p>}
          {reel.hashtags.length > 0 && <p className="rl-tags">{hashtagText(reel.hashtags)}</p>}
        </div>
        <div className="rl-progress" aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>
      </div>
      <div className="rl-actions">
        <button type="button" className="rl-action" onClick={() => void setLike(!liked)} aria-pressed={liked} aria-label={`${liked ? 'Unlike' : 'Like'} ${reel.title}. ${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`} data-testid="button-reel-like">
          <span className={`rl-btn ${liked ? 'is-liked' : ''}`}><Heart className="h-6 w-6" fill={liked ? 'currentColor' : 'none'} /></span>
          <span className="rl-action-label tabular-nums" aria-hidden="true" data-testid="text-reel-like-count">{formatCount(likeCount)}</span>
        </button>
        <button type="button" className="rl-action" onClick={() => setCommentsOpen(true)} aria-haspopup="dialog" aria-label={`Comments, ${commentCount}`} data-testid="button-reel-comments">
          <span className="rl-btn"><MessageCircle className="h-6 w-6" /></span>
          <span className="rl-action-label tabular-nums" aria-hidden="true" data-testid="text-reel-comment-count">{formatCount(commentCount)}</span>
        </button>
        <button type="button" className="rl-action" onClick={() => void toggleSave()} aria-pressed={saved} aria-label={saved ? `Remove ${reel.title} from saved` : `Save ${reel.title}`} data-testid="button-reel-save">
          <span className={`rl-btn ${saved ? 'is-saved' : ''}`}><Bookmark className="h-6 w-6" fill={saved ? 'currentColor' : 'none'} /></span>
          <span className="rl-action-label" aria-hidden="true">{saved ? 'Saved' : 'Save'}</span>
        </button>
        <button type="button" className="rl-action" onClick={() => void share()} aria-label={`Share ${reel.title}`} data-testid="button-reel-share">
          <span className="rl-btn"><Share2 className="h-6 w-6" /></span>
          <span className="rl-action-label" aria-hidden="true">Share</span>
        </button>
      </div>
      <ReelComments reel={reel} open={commentsOpen} onOpenChange={setCommentsOpen} onCountChange={(delta) => setCommentCount((n) => Math.max(0, n + delta))} />
    </article>
  );
}
