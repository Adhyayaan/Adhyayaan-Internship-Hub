import { useEffect, useRef, useState } from 'react';
import { Heart, MessageCircle, Pause, Play, Share2, Volume1, Volume2, VolumeX } from 'lucide-react';
import { likeReel, unlikeReel, type Reel } from '@workspace/api-client-react';
import { toast } from '@/hooks/use-toast';
import { errMsg } from '@/lib/app';
import { apiAsset, formatCount, formatReelDuration, hashtagText, reelLanguageLabel, reelShareUrl } from '@/lib/reels';
import { ReelComments } from './reel-comments';

const DOUBLE_TAP_MS = 280;

type Props = {
  reel: Reel; active: boolean; autoplay: boolean;
  /** Sound is shared by every reel on the page: muting or changing the volume on one carries to the next. */
  muted: boolean; volume: number; onToggleMute: () => void; onVolumeChange: (volume: number) => void;
};

export function ReelCard({ reel, active, autoplay, muted, volume, onToggleMute, onVolumeChange }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [liked, setLiked] = useState(reel.likedByMe);
  const [likeCount, setLikeCount] = useState(reel.likeCount);
  const [commentCount, setCommentCount] = useState(reel.commentCount);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const liking = useRef(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<number | undefined>(undefined);

  // A refetched feed brings fresh counts from the server.
  useEffect(() => { setLiked(reel.likedByMe); setLikeCount(reel.likeCount); }, [reel.likedByMe, reel.likeCount]);
  useEffect(() => { setCommentCount(reel.commentCount); }, [reel.commentCount]);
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
    if (active && autoplay) el.play().catch(() => setPlaying(false)); // A browser may still refuse; the play button remains.
    if (!active) el.pause();
  }, [active, autoplay]);

  useEffect(() => { if (video.current) video.current.volume = volume; }, [volume]);
  const level = muted ? 0 : volume;
  const SoundIcon = level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2;

  const togglePlay = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setPlaying(false));
    else el.pause();
  };

  // The phone's own share sheet where there is one; otherwise copy the link.
  const share = async () => {
    const url = reelShareUrl(window.location.origin, reel.id);
    if (navigator.share) {
      try { await navigator.share({ title: reel.title, text: reel.caption || reel.title, url }); } catch { /* Closed the share sheet. */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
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
            src={apiAsset(reel.videoUrl)}
            poster={reel.posterUrl ? apiAsset(reel.posterUrl) : undefined}
            muted={muted}
            loop
            playsInline
            preload={active ? 'auto' : 'metadata'}
            controlsList="nodownload"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => { const v = e.currentTarget; setProgress(v.duration ? v.currentTime / v.duration : 0); }}
            onClick={tapVideo}
            aria-label={`${reel.title} video. Tap to play or pause, double-tap to like.`}
          />
        )}
        <button type="button" className={`rl-center ${playing ? 'is-playing' : ''}`} onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} data-testid="button-reel-play">
          {playing ? <Pause className="h-8 w-8" fill="currentColor" /> : <Play className="ml-1 h-8 w-8" fill="currentColor" />}
        </button>
        {/* Sound, top left: the button mutes or unmutes; pointing at it (or tabbing to it) opens a volume bar. */}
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
        {burst > 0 && <Heart key={burst} aria-hidden className="rl-burst" fill="currentColor" strokeWidth={1.5} />}
        <div className="rl-overlay">
          <p className="rl-meta">{reelLanguageLabel(reel.language)}{reel.durationSeconds ? ` · ${formatReelDuration(reel.durationSeconds)}` : ''}</p>
          <h2 className="rl-title font-display">{reel.title}</h2>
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
        <button type="button" className="rl-action" onClick={() => void share()} aria-label={`Share ${reel.title}`} data-testid="button-reel-share">
          <span className="rl-btn"><Share2 className="h-6 w-6" /></span>
          <span className="rl-action-label" aria-hidden="true">Share</span>
        </button>
      </div>
      <ReelComments reel={reel} open={commentsOpen} onOpenChange={setCommentsOpen} onCountChange={(delta) => setCommentCount((n) => Math.max(0, n + delta))} />
    </article>
  );
}
