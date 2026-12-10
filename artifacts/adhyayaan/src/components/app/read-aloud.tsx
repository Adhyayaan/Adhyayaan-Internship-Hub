import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { detectLang, langName, speechTag, type AiLang } from '@/lib/ai-languages';

export { detectLang };

/*
 * Read-aloud for AI answers.
 * The server voice (POST /api/ai/speech, OpenRouter) is used first. When it is
 * not configured the button falls back to the device's own speech voice.
 * One answer plays at a time across the whole app.
 */

type Status = 'idle' | 'loading' | 'playing';
let current: { id: string | null; status: Status } = { id: null, status: 'idle' };
const listeners = new Set<() => void>();
const setCurrent = (id: string | null, status: Status) => { current = { id, status }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined;
const canPlayAudio = typeof window !== 'undefined' && typeof Audio !== 'undefined';
export const readAloudSupported = canPlayAudio || !!synth;

/** Set once the server says it has no voice, so later presses go straight to the device voice. */
let serverVoiceOff = false;
let session: { stop: () => void } | null = null;

/** Markdown as it would be said: no symbols, list items and headings end as sentences. */
export function speakable(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|\*|_(?=\S)|(?<=\S)_/g, '')
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => (/[.!?।:;]$/.test(l) ? l : `${l}${/[\u0900-\u09FF]/.test(l) ? '।' : '.'}`))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whole sentences grouped into pieces. The first piece is short so playback starts quickly. */
export function pieces(text: string, first = 240, rest = 700) {
  const sentences = text.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) ?? [text];
  const out: string[] = [];
  let buf = '';
  const limit = () => (out.length ? rest : first);
  for (const s of sentences) {
    if (buf && (buf + s).length > limit()) { out.push(buf.trim()); buf = ''; }
    if (s.length > limit()) {
      for (let i = 0; i < s.length; i += rest) out.push(s.slice(i, i + rest).trim());
      continue;
    }
    buf += s;
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

class VoiceUnavailable extends Error {}

/** A 50 ms silent WAV, played inside the click so mobile browsers allow the real audio that follows. */
export const SILENCE = (() => {
  if (typeof window === 'undefined') return '';
  const rate = 8000, samples = 400, bytes = new Uint8Array(44 + samples * 2);
  const v = new DataView(bytes.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, samples * 2, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
})();

/** Plays an answer with the server voice. Resolves when finished or stopped; rejects VoiceUnavailable when the server has no voice. */
function playServer(id: string, text: string, lang: AiLang, audio: HTMLAudioElement, signal: AbortSignal) {
  const parts = pieces(text);
  const urls: string[] = [];
  const fetchPiece = async (i: number) => {
    const res = await fetch('/api/ai/speech', {
      method: 'POST', credentials: 'include', signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: parts[i], language: lang }),
    });
    if (res.status === 503) throw new VoiceUnavailable();
    if (!res.ok) {
      const body = await res.json().catch(() => null) as { error?: string } | null;
      throw new Error(body?.error ?? 'The voice could not be generated right now.');
    }
    const url = URL.createObjectURL(await res.blob());
    urls.push(url);
    return url;
  };
  const playUrl = (url: string) => new Promise<void>((resolve, reject) => {
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error('This answer could not be played.')); };
    const cleanup = () => { audio.removeEventListener('ended', done); audio.removeEventListener('error', fail); signal.removeEventListener('abort', done); };
    audio.addEventListener('ended', done);
    audio.addEventListener('error', fail);
    signal.addEventListener('abort', done);
    audio.src = url;
    audio.play().catch((e: unknown) => { if (!signal.aborted) { cleanup(); reject(e instanceof Error ? e : new Error('Playback was blocked.')); } });
  });

  return (async () => {
    try {
      let next = fetchPiece(0);
      for (let i = 0; i < parts.length; i++) {
        const url = await next;
        if (signal.aborted) return;
        // Prepare the following piece while this one plays.
        if (i + 1 < parts.length) { next = fetchPiece(i + 1); next.catch(() => {}); }
        setCurrent(id, 'playing');
        await playUrl(url);
        if (signal.aborted) return;
      }
    } finally {
      urls.forEach((u) => URL.revokeObjectURL(u));
    }
  })();
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: AiLang) {
  const prefer = lang === 'bn' ? ['bn-IN', 'bn-BD', 'bn'] : lang === 'hi' ? ['hi-IN', 'hi'] : ['en-IN', 'en-GB', 'en-US', 'en'];
  for (const tag of prefer) {
    const matches = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(tag.toLowerCase()));
    if (matches.length) return matches.find((v) => /google|natural|neural|premium|enhanced/i.test(v.name)) ?? matches[0];
  }
  return undefined;
}

/** The device voice, used when the server voice is not configured. */
function playDevice(id: string, text: string, lang: AiLang, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (!synth) { reject(new Error('This browser cannot read aloud.')); return; }
    const voice = pickVoice(synth.getVoices(), lang);
    if (lang !== 'en' && !voice) { reject(new Error(`This device has no ${langName(lang)} voice. Add one in your system’s language or speech settings, then try again.`)); return; }
    synth.cancel();
    const parts = pieces(text, 220, 220); // Chrome cuts off long utterances
    signal.addEventListener('abort', () => { synth.cancel(); resolve(); });
    setCurrent(id, 'playing');
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang ?? speechTag(lang);
      if (voice) u.voice = voice;
      if (i === parts.length - 1) u.onend = () => resolve();
      u.onerror = (e) => { if (e.error === 'interrupted' || e.error === 'canceled') resolve(); else reject(new Error('Reading stopped. Please try again.')); };
      synth.speak(u);
    });
  });
}

/**
 * "Listen" button for an AI answer. Shows "Preparing…" while the first piece is
 * generated and becomes a Stop button while reading. Starting another answer
 * stops this one, and so does leaving the page or closing the panel.
 */
export function ReadAloudButton({ text, lang, className = '', testid }: { text: string; lang?: AiLang; className?: string; testid: string }) {
  const id = useId();
  const state = useSyncExternalStore(subscribe, () => current, () => current);
  const mine = state.id === id ? state.status : 'idle';
  const [note, setNote] = useState('');

  useEffect(() => () => { if (current.id === id) session?.stop(); }, [id]);

  if (!readAloudSupported) return null;

  const start = () => {
    setNote('');
    session?.stop();
    const spoken = speakable(text);
    const language = lang ?? detectLang(spoken);
    const abort = new AbortController();
    const audio = new Audio();
    audio.preload = 'auto';
    if (!serverVoiceOff && SILENCE) { audio.src = SILENCE; audio.play().catch(() => {}); }
    const me = {
      stop: () => {
        abort.abort();
        audio.pause();
        audio.removeAttribute('src');
        synth?.cancel();
        if (session === me) session = null;
        if (current.id === id) setCurrent(null, 'idle');
      },
    };
    session = me;
    setCurrent(id, 'loading');

    const run = async () => {
      try {
        if (!serverVoiceOff) {
          try { await playServer(id, spoken, language, audio, abort.signal); return; }
          catch (e) { if (!(e instanceof VoiceUnavailable)) throw e; serverVoiceOff = true; }
        }
        await playDevice(id, spoken, language, abort.signal);
      } catch (e) {
        if (!abort.signal.aborted) setNote(e instanceof Error ? e.message : 'This answer could not be read aloud.');
      } finally {
        if (session === me) me.stop();
      }
    };
    void run();
  };

  const label = mine === 'idle' ? `Read this answer aloud` : 'Stop reading aloud';
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={mine === 'idle' ? start : () => session?.stop()} aria-pressed={mine !== 'idle'} aria-label={label} title={label}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mine === 'idle' ? 'border-border bg-card text-muted-foreground hover:border-accent/50 hover:text-accent' : 'border-accent bg-accent text-accent-foreground'} ${className}`}
        data-testid={testid} data-status={mine}>
        {mine === 'loading' ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Preparing…<Square className="h-3 w-3 fill-current" /></>
          : mine === 'playing' ? <><SoundBars /><Square className="h-3 w-3 fill-current" />Stop</>
            : <><Volume2 className="h-3.5 w-3.5" />Listen</>}
      </button>
      <span className="sr-only" aria-live="polite">{mine === 'loading' ? 'Preparing audio' : mine === 'playing' ? 'Reading aloud' : ''}</span>
      {note && (
        <span role="alert" className="absolute left-0 top-full z-10 mt-1.5 w-64 rounded-lg border border-border bg-card p-2.5 text-xs text-muted-foreground shadow-lg" data-testid={`${testid}-note`}>
          {note} <button type="button" onClick={() => setNote('')} className="font-semibold text-primary underline">OK</button>
        </span>
      )}
    </span>
  );
}

function SoundBars() {
  return (
    <span className="flex h-3 items-end gap-px" aria-hidden>
      {[0, 1, 2].map((i) => <span key={i} className="w-0.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" style={{ height: `${[60, 100, 75][i]}%`, animationDelay: `${i * 150}ms` }} />)}
    </span>
  );
}
