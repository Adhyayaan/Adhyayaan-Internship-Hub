import { useEffect, useRef, useState } from 'react';
import { FileText, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { Reel } from '@workspace/api-client-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { apiAsset, formatReelDuration, hashtagText, reelLanguageLabel } from '@/lib/reels';

type Props = { reel: Reel; active: boolean; autoplay: boolean; muted: boolean; onToggleMute: () => void };

export function ReelCard({ reel, active, autoplay, muted, onToggleMute }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active && autoplay) el.play().catch(() => setPlaying(false)); // A browser may still refuse; the play button remains.
    if (!active) el.pause();
  }, [active, autoplay]);

  const togglePlay = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setPlaying(false));
    else el.pause();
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
            onClick={togglePlay}
            aria-label={`${reel.title} video`}
          />
        )}
        <div className="rl-overlay">
          <p className="rl-meta">{reelLanguageLabel(reel.language)}{reel.durationSeconds ? ` · ${formatReelDuration(reel.durationSeconds)}` : ''}</p>
          <h2 className="rl-title font-display">{reel.title}</h2>
          {reel.caption && <p className="rl-caption">{reel.caption}</p>}
          {reel.hashtags.length > 0 && <p className="rl-tags">{hashtagText(reel.hashtags)}</p>}
        </div>
        <div className="rl-progress" aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>
      </div>
      <div className="rl-actions">
        <button type="button" className="rl-action" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} data-testid="button-reel-play">
          <span className="rl-btn">{playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}</span>
          <span className="rl-action-label" aria-hidden="true">{playing ? 'Pause' : 'Play'}</span>
        </button>
        <button type="button" className="rl-action" onClick={onToggleMute} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} data-testid="button-reel-sound">
          <span className="rl-btn">{muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}</span>
          <span className="rl-action-label" aria-hidden="true">{muted ? 'Sound off' : 'Sound on'}</span>
        </button>
        <button type="button" className="rl-action" onClick={() => setTranscriptOpen(true)} aria-label="Read the transcript" data-testid="button-reel-transcript">
          <span className="rl-btn"><FileText className="h-6 w-6" /></span>
          <span className="rl-action-label" aria-hidden="true">Transcript</span>
        </button>
      </div>
      <Sheet open={transcriptOpen} onOpenChange={setTranscriptOpen}>
        <SheetContent side="bottom" className="max-h-[70dvh] overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{reel.title}</SheetTitle>
            <SheetDescription>Transcript · {reelLanguageLabel(reel.language)}</SheetDescription>
          </SheetHeader>
          <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-foreground" lang={reel.language}>{reel.transcript}</p>
        </SheetContent>
      </Sheet>
    </article>
  );
}
