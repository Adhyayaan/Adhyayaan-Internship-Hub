import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

/* The Web Speech API is not in TypeScript's DOM types yet; this is the part used here. */
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type RecognitionCtor = new () => Recognition;

const Ctor: RecognitionCtor | undefined = typeof window === 'undefined' ? undefined
  : (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;

export const voiceSupported = !!Ctor;

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in the browser’s site settings, then try again.',
  'service-not-allowed': 'Microphone access is blocked. Allow it in the browser’s site settings, then try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice typing needs an internet connection.',
  'language-not-supported': 'This browser cannot type this language by voice.',
};

/**
 * Microphone button that types what the learner says into a text field.
 * Words are added after the text already there. Listening stops on a second
 * press, when `disabled` turns on (for example while sending), or on unmount.
 * Renders nothing in browsers without speech recognition.
 */
export function VoiceButton({ value, onChange, lang, disabled = false, className = '', testid }: {
  value: string;
  onChange: (next: string) => void;
  /** Answer language: 'bn' listens for Bangla, 'en' for Indian English. */
  lang: 'en' | 'bn';
  disabled?: boolean;
  className?: string;
  testid: string;
}) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const rec = useRef<Recognition | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const stop = () => { rec.current?.stop(); };
  useEffect(() => { if (disabled) rec.current?.abort(); }, [disabled]);
  useEffect(() => () => rec.current?.abort(), []);

  if (!Ctor) return null;

  const start = () => {
    setError('');
    const r = new Ctor();
    r.lang = lang === 'bn' ? 'bn-IN' : 'en-IN';
    r.continuous = true;
    r.interimResults = true;
    const base = valueRef.current.replace(/\s+$/, '');
    let finalText = '';
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      const spoken = `${finalText}${interim}`.replace(/\s+/g, ' ').trim();
      changeRef.current(base && spoken ? `${base} ${spoken}` : base || spoken);
    };
    r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') setError(ERRORS[e.error] ?? 'Voice typing stopped. Please try again.'); };
    r.onend = () => { setListening(false); rec.current = null; };
    try {
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      setError('Voice typing could not start. Please try again.');
    }
  };

  const label = listening ? 'Stop voice typing' : `Speak your question in ${lang === 'bn' ? 'Bangla' : 'English'}`;
  return (
    <span className="relative inline-flex shrink-0">
      <button type="button" onClick={listening ? stop : start} disabled={disabled && !listening} aria-pressed={listening} aria-label={label} title={label}
        className={`relative grid place-items-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${listening ? 'border-accent bg-accent text-accent-foreground' : 'border-border bg-card text-muted-foreground hover:border-accent/50 hover:text-accent'} ${className}`}
        data-testid={testid}>
        {listening && <span className="absolute inset-0 animate-ping rounded-xl bg-accent/30 motion-reduce:hidden" aria-hidden />}
        {listening ? <MicOff className="relative h-4 w-4" /> : <Mic className="h-4 w-4" />}
      </button>
      <span className="sr-only" aria-live="polite">{listening ? `Listening in ${lang === 'bn' ? 'Bangla' : 'English'}` : ''}</span>
      {error && (
        <span role="alert" className="absolute bottom-full right-0 z-10 mb-2 w-64 rounded-lg border border-destructive/30 bg-card p-2.5 text-xs text-destructive shadow-lg" data-testid={`${testid}-error`}>
          {error}
          <button type="button" onClick={() => setError('')} className="ml-1 font-semibold underline">OK</button>
        </span>
      )}
    </span>
  );
}
