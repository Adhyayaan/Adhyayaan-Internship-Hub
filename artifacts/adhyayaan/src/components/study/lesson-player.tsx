import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Captions, Loader2, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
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
  const playButton = useRef<HTMLButtonElement>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const revealing = useRef(false);
  // The still before play is the frame at 1 s (#t=1); the first play starts from 0 so no narration is lost.
  const [fresh, setFresh] = useState(true);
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
  const [keyboardFocus, setKeyboardFocus] = useState(false);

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

  // Only fullscreen controls overlay the video and need to fade during playback.
  const wake = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    if (fullscreen) idleTimer.current = window.setTimeout(() => setIdle(true), 2500);
  }, [fullscreen]);
  useEffect(wake, [wake]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (fresh) { setFresh(false); v.currentTime = 0; }
    if (v.paused || v.ended) void v.play().catch(() => undefined); else v.pause();
  };
  const seek = (to: number) => {
    const v = video.current;
    if (!v || !Number.isFinite(v.duration)) return;
    setFresh(false);
    v.currentTime = Math.min(Math.max(to, 0), v.duration);
    setTime(v.currentTime);
  };
  const skip = (seconds: number) => {
    const v = video.current;
    if (v) seek((fresh ? 0 : v.currentTime) + seconds);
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
    if (event.altKey || event.ctrlKey || event.metaKey || failed) return;
    const target = event.target as HTMLElement;
    const onControl = target.tagName === 'BUTTON' || target.tagName === 'INPUT';
    const key = event.key.toLowerCase();
    if (key === 'k' || (key === ' ' && !onControl)) { event.preventDefault(); toggle(); }
    else if ((key === 'arrowleft' || key === 'arrowright') && target.tagName !== 'INPUT') { event.preventDefault(); skip(key === 'arrowleft' ? -5 : 5); }
    else if (key === 'j' || key === 'l') skip(key === 'j' ? -10 : 10);
    else if (key === 'm') toggleMute();
    else if (key === 'c' && captionsUrl) setCaptionsOn((on) => !on);
    else if (key === 'f') toggleFullscreen();
    else return;
    if (fresh && !bar.current?.contains(target)) playButton.current?.focus({ preventScroll: true });
    event.stopPropagation();
    wake();
  };
  const hidden = fullscreen && playing && idle && !keyboardFocus;

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setBarHeight(el.offsetHeight));
    resize.observe(el);
    return () => resize.disconnect();
  }, [failed]);
  const pct = (value: number) => `${duration ? Math.min(100, (value / duration) * 100) : 0}%`;
  const button = 'lp-button grid h-11 min-w-0 place-items-center rounded-full hover:bg-white/10 active:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40';
  const playLabel = playing ? t.pause : t.play;
  const volumeLabel = muted ? t.unmute : t.mute;
  const screenLabel = fullscreen ? t.exitFullscreen : t.fullscreen;

  return <div ref={wrap} role="group" aria-label={title} data-idle={hidden}
    className="lp @container relative w-full select-none bg-black text-white data-[idle=true]:cursor-none"
    onContextMenu={(event) => event.preventDefault()} onKeyDown={onKey}
    onFocus={(event) => { setKeyboardFocus(event.target.matches(':focus-visible')); wake(); }}
    onBlur={() => setKeyboardFocus(false)}
    onPointerMove={fullscreen ? wake : undefined} onPointerDown={(event: PointerEvent) => {
      // A first tap in idle fullscreen reveals the controls without pausing.
      revealing.current = event.pointerType === 'touch' && hidden;
      wake();
    }}>
    <div className={fullscreen ? 'relative h-full' : 'relative aspect-video'}>
      <video ref={video} src={`${src}#t=1`} preload="metadata" playsInline draggable={false}
        disablePictureInPicture disableRemotePlayback controlsList="nodownload noremoteplayback noplaybackrate"
        className="h-full w-full" onClick={() => { if (!revealing.current) toggle(); }}
        onLoadedMetadata={showCaptions}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={(event) => {
          const v = event.currentTarget;
          setTime(fresh ? 0 : v.currentTime);
          setLoaded(bufferedEnd(v.buffered, v.currentTime));
        }}
        onProgress={(event) => setLoaded(bufferedEnd(event.currentTarget.buffered, event.currentTarget.currentTime))}
        onPlay={() => { setPlaying(true); wake(); }} onPause={() => { setPlaying(false); setIdle(false); }}
        onEnded={() => { setPlaying(false); setIdle(false); }}
        onWaiting={() => setWaiting(true)} onPlaying={() => setWaiting(false)} onCanPlay={() => setWaiting(false)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)} onError={() => setFailed(true)}>
        {captionsUrl && <track ref={trackEl} kind="captions" src={captionsUrl} srcLang={language} label={text.captions} default onLoad={showCaptions} />}
      </video>

      {failed && <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-primary p-4 text-center text-sm">
        <p>{t.error}</p>
        <button type="button" className="min-h-11 rounded-full bg-white px-5 font-bold text-primary" onClick={() => {
          setFailed(false);
          setFresh(true);
          setDuration(0);
          setTime(0);
          setLoaded(0);
          setSpeed(1);
          video.current?.load();
        }}>{text.tryAgain}</button>
      </div>}
      {!failed && waiting && playing && <span className="pointer-events-none absolute inset-0 grid place-items-center" role="status" aria-label={t.loading}>
        <Loader2 className="h-10 w-10 animate-spin motion-reduce:animate-none" aria-hidden />
      </span>}
      {!failed && !playing && fresh && <button type="button" onClick={() => {
        playButton.current?.focus({ preventScroll: true });
        toggle();
      }} aria-label={t.play}
        className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary/90 shadow-lg ring-2 ring-white/80 hover:bg-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white @md:size-16">
        <Play className="ml-1 size-6" fill="currentColor" aria-hidden />
      </button>}

      {!failed && !fresh && captionsUrl && captionsOn && cue && <div className="lp-cue pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ bottom: fullscreen && !hidden ? barHeight + 8 : 12 }} aria-hidden>
        <p className="max-w-[92%] whitespace-pre-line rounded bg-black/75 px-2 py-0.5 text-center text-[clamp(13px,3cqw,28px)] leading-snug text-white">{cue}</p>
      </div>}
    </div>

    {!failed && <div ref={bar} className={`lp-bar px-2 pb-2 @md:px-4 @md:pb-3 ${fullscreen ? 'absolute inset-x-0 bottom-0' : ''} ${hidden ? 'pointer-events-none opacity-0' : ''}`}>
      <div className="flex items-center gap-3 px-1 text-xs font-semibold tabular-nums @md:text-sm">
        <span aria-hidden>{clock(time)}</span>
        <div className="relative flex min-w-0 flex-1 items-center">
          <div className="absolute inset-x-[7px] h-1 overflow-hidden rounded-full bg-white/20">
            <div className="absolute h-full bg-white/35" style={{ width: pct(loaded) }} />
            <div className="absolute h-full bg-[hsl(var(--turmeric))]" style={{ width: pct(time) }} />
          </div>
          <input type="range" className="lp-range relative min-w-0 w-full" min={0} max={duration || 0} step={0.1} value={time}
            disabled={!duration} onChange={(event) => seek(Number(event.target.value))} aria-label={t.seek} aria-valuetext={`${clock(time)} / ${clock(duration)}`} />
        </div>
        <span className="text-white/80" aria-hidden>{clock(duration)}</span>
      </div>
      <div className="flex items-center justify-between @md:gap-1">
        <button type="button" className={button} onClick={() => skip(-10)} disabled={!duration} aria-label={t.back10} title={t.back10} aria-keyshortcuts="J">
          <SkipIcon backward />
        </button>
        <button ref={playButton} type="button" className={button} onClick={toggle} aria-label={playLabel} title={playLabel}>
          <span className="grid aspect-square w-full max-w-11 place-items-center rounded-full bg-white text-primary">
            {playing ? <Pause className="size-5" fill="currentColor" aria-hidden /> : <Play className="ml-0.5 size-5" fill="currentColor" aria-hidden />}
          </span>
        </button>
        <button type="button" className={button} onClick={() => skip(10)} disabled={!duration} aria-label={t.forward10} title={t.forward10} aria-keyshortcuts="L">
          <SkipIcon />
        </button>
        <span className="hidden flex-1 @sm:block" />
        <button type="button" className={button} onClick={toggleMute} aria-label={volumeLabel} title={volumeLabel}>
          {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
        </button>
        <button type="button" className={button} onClick={changeSpeed} aria-label={t.speed(speed)} title={t.speed(speed)}>
          <span className="min-w-8 rounded-md bg-white/10 px-1 py-0.5 text-xs font-bold tabular-nums @md:text-sm">{speed}×</span>
        </button>
        {captionsUrl && <button type="button" className={button} onClick={() => setCaptionsOn((on) => !on)} aria-label={text.captions} title={text.captions} aria-pressed={captionsOn}>
          <span className="relative"><Captions className="size-[22px]" aria-hidden />
            {captionsOn && <span className="absolute inset-x-0.5 -bottom-1 h-0.5 rounded-full bg-[hsl(var(--turmeric))]" />}
          </span>
        </button>}
        <button type="button" className={button} onClick={toggleFullscreen} aria-label={screenLabel} title={screenLabel}>
          {fullscreen ? <Minimize className="size-5" aria-hidden /> : <Maximize className="size-5" aria-hidden />}
        </button>
      </div>
    </div>}
  </div>;
}

function SkipIcon({ backward = false }: { backward?: boolean }) {
  const Arrow = backward ? RotateCcw : RotateCw;
  return <span aria-hidden className="relative grid size-7 place-items-center">
    <Arrow className="absolute size-full" strokeWidth={1.6} />
    <span className="text-[10px] font-bold leading-none">10</span>
  </span>;
}
