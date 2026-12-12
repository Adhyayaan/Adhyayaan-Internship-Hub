import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Captions, Loader2, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useStudyLang, useStudyText } from '@/lib/study-i18n';
import { bufferedEnd, clock, nextSpeed } from '@/lib/video-player';

type IOSVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Lesson video with the book's own controls. The browser's controls are left off because they carry a download
 * menu; the right-click menu, picture-in-picture and casting are off too. The server also refuses the video URL
 * unless a media element asks for it.
 */
export function LessonPlayer({ src, captionsUrl, title }: { src: string; captionsUrl?: string; title: string }) {
  const text = useStudyText();
  const language = useStudyLang();
  const t = text.player;
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<IOSVideo>(null);
  const trackEl = useRef<HTMLTrackElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const pointer = useRef('mouse');
  // The still before play is the frame at 1 s (#t=1); the first play starts from 0 so no narration is lost.
  const fresh = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [idle, setIdle] = useState(false);

  // Captions are drawn by the player, above its control bar, so they never sit under it. The track stays hidden;
  // only iPhone's own full screen (which cannot show page elements) uses the browser's captions.
  const [cue, setCue] = useState('');
  const [barHeight, setBarHeight] = useState(0);
  const showCaptions = useCallback(() => {
    const track = video.current?.textTracks[0];
    if (track) track.mode = 'hidden';
  }, []);
  useEffect(() => {
    const el = trackEl.current, v = video.current;
    if (!el || !v) return;
    const track = el.track;
    track.mode = 'hidden';
    const onCue = () => setCue(Array.from(track.activeCues ?? []).map((c) => (c as VTTCue).text).join('\n'));
    const nativeOn = () => { track.mode = captionsOn ? 'showing' : 'hidden'; };
    const nativeOff = () => { track.mode = 'hidden'; };
    track.addEventListener('cuechange', onCue);
    v.addEventListener('webkitbeginfullscreen', nativeOn);
    v.addEventListener('webkitendfullscreen', nativeOff);
    return () => { track.removeEventListener('cuechange', onCue); v.removeEventListener('webkitbeginfullscreen', nativeOn); v.removeEventListener('webkitendfullscreen', nativeOff); };
  }, [captionsUrl, captionsOn]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => { document.removeEventListener('fullscreenchange', onChange); window.clearTimeout(idleTimer.current); };
  }, []);

  // Controls fade while the lesson plays and nothing moves; any pointer movement, tap or key brings them back.
  const wake = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2500);
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (fresh.current) { fresh.current = false; v.currentTime = 0; }
    if (v.paused || v.ended) void v.play().catch(() => undefined); else v.pause();
  };
  const seek = (to: number) => {
    const v = video.current;
    fresh.current = false;
    if (v && Number.isFinite(v.duration)) v.currentTime = Math.min(Math.max(to, 0), v.duration);
  };
  const toggleMute = () => { if (video.current) video.current.muted = !video.current.muted; };
  const changeSpeed = () => { const next = nextSpeed(speed); if (video.current) video.current.playbackRate = next; setSpeed(next); };
  const toggleFullscreen = () => {
    const el = wrap.current, v = video.current;
    if (!el || !v) return;
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    // iPhone Safari cannot put a page element full screen, only the video itself.
    if (el.requestFullscreen) void el.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
    else v.webkitEnterFullscreen?.();
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const onControl = target.tagName === 'BUTTON' || target.tagName === 'INPUT';
    const key = event.key.toLowerCase();
    if ((key === ' ' || key === 'k') && !onControl) { event.preventDefault(); toggle(); }
    else if ((key === 'arrowleft' || key === 'arrowright') && target.tagName !== 'INPUT') { event.preventDefault(); seek(time + (key === 'arrowleft' ? -5 : 5)); }
    else if (key === 'm') toggleMute();
    else if (key === 'c' && captionsUrl) setCaptionsOn((on) => !on);
    else if (key === 'f') toggleFullscreen();
    else return;
    wake();
  };
  const onVideoClick = () => {
    // On a touch screen the first tap only brings the controls back.
    if (pointer.current === 'touch' && playing && idle) { wake(); return; }
    toggle();
  };

  const hidden = playing && idle;

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setBarHeight(el.offsetHeight));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  const pct = (value: number) => `${duration ? Math.min(100, (value / duration) * 100) : 0}%`;
  const button = 'grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white';

  return <div ref={wrap} role="group" aria-label={title} data-idle={hidden ? 'true' : 'false'}
    className="lp @container group relative aspect-video w-full select-none overflow-hidden bg-primary text-primary-foreground data-[idle=true]:cursor-none"
    onContextMenu={(event) => event.preventDefault()} onKeyDown={onKey}
    onPointerMove={wake} onPointerDown={(event: PointerEvent) => { pointer.current = event.pointerType; wake(); }}>
    <video ref={video} src={`${src}#t=1`} preload="metadata" playsInline draggable={false}
      disablePictureInPicture disableRemotePlayback controlsList="nodownload noremoteplayback noplaybackrate"
      className="h-full w-full" onClick={onVideoClick}
      onLoadedMetadata={(event) => { setDuration(event.currentTarget.duration); showCaptions(); }}
      onDurationChange={(event) => setDuration(event.currentTarget.duration)}
      onTimeUpdate={(event) => { setTime(event.currentTarget.currentTime); setLoaded(bufferedEnd(event.currentTarget.buffered, event.currentTarget.currentTime)); }}
      onProgress={(event) => setLoaded(bufferedEnd(event.currentTarget.buffered, event.currentTarget.currentTime))}
      onPlay={() => { setPlaying(true); wake(); }} onPause={() => { setPlaying(false); setIdle(false); }}
      onEnded={() => { setPlaying(false); setIdle(false); }}
      onWaiting={() => setWaiting(true)} onPlaying={() => setWaiting(false)} onCanPlay={() => setWaiting(false)}
      onVolumeChange={(event) => setMuted(event.currentTarget.muted)} onError={() => setFailed(true)}>
      {captionsUrl && <track ref={trackEl} kind="captions" src={captionsUrl} srcLang={language} label={text.captions} default onLoad={showCaptions} />}
    </video>

    {failed && <p role="alert" className="absolute inset-0 grid place-items-center bg-primary/90 p-6 text-center text-sm">{t.error}</p>}
    {!failed && waiting && playing && <span className="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-label={t.loading}>
      <Loader2 className="h-10 w-10 animate-spin motion-reduce:animate-none" aria-hidden />
    </span>}
    {!failed && !playing && <button type="button" onClick={toggle} aria-label={t.play}
      className="absolute left-1/2 top-[38%] grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center sm:top-[42%] sm:h-16 sm:w-16 rounded-full bg-[var(--book-accent,hsl(var(--accent)))] text-white shadow-lg ring-4 ring-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
      <Play className="ml-1 h-6 w-6 sm:h-7 sm:w-7" fill="currentColor" aria-hidden />
    </button>}

    {captionsUrl && captionsOn && cue && <div className="lp-cue pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ bottom: hidden || failed ? 12 : barHeight + 8 }} aria-hidden>
      <p className="max-w-[92%] whitespace-pre-line rounded bg-black/75 px-2 py-0.5 text-center text-[clamp(13px,3cqw,28px)] leading-snug text-white">{cue}</p>
    </div>}
    {!failed && <div ref={bar} className={`lp-bar absolute inset-x-0 bottom-0 bg-primary/90 px-2 pb-1 pt-1 group-has-[:focus-visible]:opacity-100 ${hidden ? 'opacity-0' : 'opacity-100'}`}>
      <div className="relative flex h-6 items-center px-1">
        <div className="absolute inset-x-1 h-1.5 rounded-full bg-white/25" />
        <div className="absolute left-1 h-1.5 rounded-full bg-white/45" style={{ width: `calc(${pct(loaded)} - .5rem)` }} />
        <div className="absolute left-1 h-1.5 rounded-full bg-[var(--book-accent,hsl(var(--accent)))]" style={{ width: `calc(${pct(time)} - .5rem)` }} />
        <input type="range" className="lp-range relative w-full" min={0} max={duration || 0} step={0.1} value={time}
          onChange={(event) => seek(Number(event.target.value))} aria-label={t.seek} aria-valuetext={`${clock(time)} / ${clock(duration)}`} />
      </div>
      <div className="flex items-center gap-0.5">
        <button type="button" className={button} onClick={toggle} aria-label={playing ? t.pause : t.play}>
          {playing ? <Pause className="h-5 w-5" fill="currentColor" aria-hidden /> : <Play className="h-5 w-5" fill="currentColor" aria-hidden />}
        </button>
        <button type="button" className={`${button} hidden sm:grid`} onClick={() => seek(time - 10)} aria-label={t.back10}><RotateCcw className="h-5 w-5" aria-hidden /></button>
        <span className="px-2 font-mono text-xs tabular-nums sm:text-sm" aria-hidden>{clock(time)} / {clock(duration)}</span>
        <span className="flex-1" />
        <button type="button" className={`${button} w-auto min-w-11 px-2 font-mono text-sm font-semibold`} onClick={changeSpeed} aria-label={t.speed(speed)}>{speed}×</button>
        {captionsUrl && <button type="button" className={`${button} ${captionsOn ? '' : 'opacity-60'}`} onClick={() => setCaptionsOn((on) => !on)} aria-label={text.captions} aria-pressed={captionsOn}>
          <Captions className="h-5 w-5" aria-hidden />
        </button>}
        <button type="button" className={button} onClick={toggleMute} aria-label={muted ? t.unmute : t.mute}>
          {muted ? <VolumeX className="h-5 w-5" aria-hidden /> : <Volume2 className="h-5 w-5" aria-hidden />}
        </button>
        <button type="button" className={button} onClick={toggleFullscreen} aria-label={fullscreen ? t.exitFullscreen : t.fullscreen}>
          {fullscreen ? <Minimize className="h-5 w-5" aria-hidden /> : <Maximize className="h-5 w-5" aria-hidden />}
        </button>
      </div>
    </div>}
  </div>;
}
