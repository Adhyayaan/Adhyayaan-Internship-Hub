import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Mic, Square, Trash2, Volume2, X } from 'lucide-react';
import { MAX_VOICE_NOTE_BYTES, MAX_VOICE_NOTE_SECONDS, VOICE_NOTE_TYPES } from './voice-note-config';

function formatDuration(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

function recordingType() {
  if (typeof MediaRecorder === 'undefined') return '';
  return VOICE_NOTE_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

export function VoiceNoteRecorder({
  file,
  duration,
  onChange,
  disabled,
  testId,
  compact = false,
  onRecordingChange,
  idleIcon,
  idleClassName,
}: {
  file: File | null;
  duration: number;
  onChange: (file: File | null, duration: number) => void;
  disabled: boolean;
  testId: string;
  /** One-row chat composer: an icon-only mic button and a single-line preview. */
  compact?: boolean;
  onRecordingChange?: (recording: boolean) => void;
  /** Compact only: replaces the idle mic icon and its button styling. */
  idleIcon?: ReactNode;
  idleClassName?: string;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelRecordingRef = useRef(false);
  useEffect(() => { onRecordingChange?.(recording); }, [recording, onRecordingChange]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
  }, []);

  async function startRecording() {
    setError('');
    setElapsed(0);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser.');
      return;
    }
    const type = recordingType();
    if (!type) {
      setError('This browser cannot record a supported audio format.');
      return;
    }
    let stream: MediaStream | null = null;
    try {
      const recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream = recordingStream;
      const recorder = new MediaRecorder(recordingStream, { mimeType: type });
      streamRef.current = recordingStream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      cancelRecordingRef.current = false;
      startedAtRef.current = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        setRecording(false);
        if (cancelRecordingRef.current) {
          setElapsed(0);
          setError('');
        } else {
          const seconds = Math.max(1, Math.min(MAX_VOICE_NOTE_SECONDS, Math.round((Date.now() - startedAtRef.current) / 1000)));
          const mimeType = (recorder.mimeType || type).split(';')[0].trim().toLowerCase();
          const blob = new Blob(chunksRef.current, { type: mimeType });
          if (blob.size > MAX_VOICE_NOTE_BYTES) {
            setError('This recording is too large. Record a shorter voice note.');
          } else if (blob.size > 0) {
            const extension = mimeType === 'audio/mp4' ? 'm4a' : mimeType === 'audio/ogg' ? 'ogg' : mimeType === 'audio/wav' ? 'wav' : 'webm';
            onChange(new File([blob], `voice-note.${extension}`, { type: mimeType }), seconds);
          } else {
            setError('The recording was empty. Please try again.');
          }
        }
        recordingStream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        chunksRef.current = [];
        cancelRecordingRef.current = false;
      };
      recorder.start();
      setRecording(true);
      timerRef.current = setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(Math.min(seconds, MAX_VOICE_NOTE_SECONDS));
        if (seconds >= MAX_VOICE_NOTE_SECONDS) stopRecording();
      }, 250);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setError('Microphone access was not available. Allow microphone access and try again.');
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  function cancelRecording() {
    cancelRecordingRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  const compactRoot = compact && (recording || file) ? "flex min-w-0 flex-1 flex-wrap items-center gap-2" : "flex min-w-0 flex-wrap items-center gap-2";
  return <div className={compact ? compactRoot : "flex min-w-0 flex-wrap items-center gap-2"} data-testid={`${testId}-voice-control`}>
    {compact && !file && !recording && <button type="button" onClick={() => void startRecording()} disabled={disabled} aria-label="Record a voice note" title="Voice note" className={idleClassName ?? "grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"} data-testid={`${testId}-record`}>
      {idleIcon ?? <Mic className="h-5 w-5" />}
    </button>}
    {compact && file && previewUrl && <div className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-background pl-1 pr-3" data-testid={`${testId}-preview`}>
      <button type="button" onClick={() => { onChange(null, 0); setError(""); }} disabled={disabled} aria-label="Discard voice note" title="Discard" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50" data-testid={`${testId}-discard`}><Trash2 className="h-4 w-4" /></button>
      <audio controls preload="metadata" src={previewUrl} aria-label={`Preview voice note, ${formatDuration(duration)}`} className="h-9 min-w-0 flex-1" data-testid={`${testId}-preview-player`} />
      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(duration)}</span>
    </div>}
    {!compact && !file && !recording && <button type="button" onClick={() => void startRecording()} disabled={disabled} aria-label="Record a voice note" className="inline-flex min-h-10 items-center gap-2 rounded-full pr-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-primary disabled:opacity-50" data-testid={`${testId}-record`}>
      <span className="grid h-10 w-10 place-items-center rounded-full bg-[hsl(var(--ledger-soft))] text-[hsl(var(--ledger))] transition-colors"><Mic className="h-[18px] w-[18px]" /></span>
      <span>Voice note</span>
    </button>}
    {recording && <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-destructive/20 bg-destructive/[0.04] px-2 py-1.5" role="group" aria-label="Voice note recording controls" data-testid={`${testId}-recording-panel`}>
      <button type="button" onClick={cancelRecording} aria-label="Cancel recording" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" data-testid={`${testId}-cancel-recording`}>
        <X className="h-4 w-4" />
      </button>
      <span className="relative grid h-2.5 w-2.5 shrink-0 place-items-center" aria-hidden="true"><span className="absolute h-full w-full animate-ping rounded-full bg-destructive/40" /><span className="relative h-2 w-2 rounded-full bg-destructive" /></span>
      <span className="shrink-0 text-xs font-semibold text-destructive" role="status" data-testid={`${testId}-recording-status`}>Recording</span>
      <span className="shrink-0 font-mono text-xs tabular-nums text-foreground" aria-label={`Recorded ${formatDuration(elapsed)} of 1 minute 30 seconds`}>{formatDuration(elapsed)}<span className="text-muted-foreground"> / 1:30</span></span>
      <span className="flex min-w-4 flex-1 items-center justify-center gap-[3px]" aria-hidden="true">
        {[6, 12, 8, 18, 10, 15, 7, 13, 19, 9, 14, 6].map((height, index) => <span key={index} className="w-[3px] rounded-full bg-[hsl(var(--ledger))] animate-pulse" style={{ height: `${height}px`, animationDelay: `${index * 70}ms` }} />)}
      </span>
      <button type="button" onClick={stopRecording} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-destructive px-3 text-xs font-bold text-white transition-colors hover:bg-destructive/90" data-testid={`${testId}-stop`}>
        <Square className="h-3 w-3 fill-current" />Stop
      </button>
    </div>}
    {!compact && file && previewUrl && <div className="min-w-0 flex-1 rounded-2xl border border-[hsl(var(--ledger))]/20 bg-[hsl(var(--ledger-soft))]/35 p-2.5" data-testid={`${testId}-preview`}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[hsl(var(--ledger))] text-white"><Check className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-primary">Voice note ready to send</p><p className="text-[10px] text-muted-foreground">Preview it or remove it before sending</p></div>
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatDuration(duration)}</span>
        <button type="button" onClick={() => { onChange(null, 0); setError(''); }} disabled={disabled} aria-label="Discard voice note" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-destructive disabled:opacity-50" data-testid={`${testId}-discard`}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex min-w-0 items-center gap-2 rounded-xl bg-card px-2">
        <Volume2 className="h-4 w-4 shrink-0 text-[hsl(var(--ledger))]" />
        <audio controls preload="metadata" src={previewUrl} aria-label={`Preview voice note, ${formatDuration(duration)}`} className="h-10 min-w-0 flex-1" data-testid={`${testId}-preview-player`} />
      </div>
    </div>}
    {error && <p role="alert" className="w-full rounded-lg bg-destructive/5 px-2.5 py-2 text-xs text-destructive" data-testid={`${testId}-error`}>{error}</p>}
  </div>;
}

export function AudioNotePlayer({
  id,
  label,
  load,
}: {
  id: string;
  label: string;
  load: () => Promise<Blob>;
}) {
  const [url, setUrl] = useState('');
  const [duration, setDuration] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function loadAudio() {
    setLoading(true);
    setError('');
    try {
      const blob = await load();
      if (!blob.size) throw new Error('This voice note is empty.');
      setUrl(URL.createObjectURL(blob));
    } catch {
      setError('This voice note could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return <div className="mt-2 min-w-0 rounded-xl border border-border bg-background p-2.5" data-testid={`audio-note-${id}`}>
    {url ? <div className="flex min-w-0 items-center gap-2">
      <Volume2 className="h-4 w-4 shrink-0 text-primary" />
      <audio controls preload="metadata" src={url} onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : null)} aria-label={`Play voice note from ${label}`} className="h-10 min-w-0 flex-1" data-testid={`audio-player-${id}`} />
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground" data-testid={`audio-duration-${id}`}>{duration === null ? 'Loading duration…' : formatDuration(duration)}</span>
    </div> : <button type="button" onClick={() => void loadAudio()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-secondary disabled:opacity-60" data-testid={`button-load-audio-${id}`}>
      <Volume2 className="h-4 w-4" />{loading ? 'Loading voice note…' : 'Load voice note'}
    </button>}
    {loading && <span role="status" className="sr-only" data-testid={`audio-loading-${id}`}>Loading voice note</span>}
    {error && <p role="alert" className="mt-1 text-xs text-destructive" data-testid={`audio-error-${id}`}>{error}</p>}
  </div>;
}
