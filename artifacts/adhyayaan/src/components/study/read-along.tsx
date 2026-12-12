import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Headphones, Loader2, LocateFixed, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { SILENCE } from '@/components/app/read-aloud';
import { detectLang, langName, speechTag, type AiLang } from '@/lib/ai-languages';
import { passages, pickIndianFemaleVoice, sentenceSpans, spokenText, type Passage } from '@/lib/read-along';
import { useStudyText } from '@/lib/study-i18n';
import './read-along.css';

/*
 * Read-along for a lesson: reads the lesson in an Indian English female voice,
 * highlights the sentence being read, and keeps it in view.
 * The server voice reads a whole passage (a heading and the paragraphs under it) in one recording, so the
 * tone flows naturally; the highlight follows the recording's position through the passage's sentences.
 * The server voice (POST /api/ai/speech: Sarvam's Indian female voice, stored once generated) is used first.
 * When it is unavailable (not configured, or the reader is not signed in as a student) the device voice is used,
 * preferring an Indian female voice.
 */

/** Blocks that are read, in page order. Only the innermost match is read, so nothing is read twice. */
const READABLE = [
  'h1', 'h2', 'h3', 'h4', 'p', 'li', 'dt', 'dd', 'figcaption', 'blockquote', 'tr',
  '.fieldbook-reach-item', '.fieldbook-perceive-you', '.fieldbook-branch-paths > div',
].join(', ');
/** Interactive or visual-only parts that would sound wrong read aloud. */
const SKIP = '.study-video, .study-code, .study-quiz, .study-checklist, .fieldbook-practice, button, svg, [aria-hidden="true"], .sr-only';
const INTERACTIVE = 'a, button, input, select, textarea, summary, label, [role="button"]';

type Item = { el: Element; range: Range; text: string; lang: AiLang; heading: boolean };
type Status = 'idle' | 'loading' | 'playing' | 'paused';
type Ui = { status: (s: Status) => void; position: (index: number, total: number) => void; note: (text: string) => void; voice: (name: string) => void };

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined;
const highlights = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : undefined;
const SERVER_VOICE = 'Indian English · female voice';
// Chrome loads device voices after the page; asking early means they are ready when a learner presses Listen.
synth?.getVoices();

/** Set once the server has no voice for this reader, so later lessons go straight to the device voice. */
let serverVoiceOff = false;
class VoiceUnavailable extends Error {}

/** The element's text as it would be said, plus where each text node sits in it, so sentences map back to the page. */
function textAndMap(el: Element) {
  let text = '';
  let pending = '';
  const map: Array<{ node: Text; start: number; end: number }> = [];
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue ?? '';
      if (!value.trim()) { if (!pending && text && !/\s$/.test(text)) text += ' '; return; }
      // Separate blocks that sit on their own line, such as a card title and its text, so they are not run together.
      if (pending && text.trim()) text += /[.!?।:;,]\s*$/.test(text) ? ' ' : pending;
      pending = '';
      map.push({ node: node as Text, start: text.length, end: text.length + value.length });
      text += value;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const child = node as Element;
    if (child.matches(SKIP)) return;
    const block = child !== el && getComputedStyle(child).display !== 'inline';
    if (block) pending ||= '. ';
    child.childNodes.forEach(visit);
    if (block) pending = child.matches('td, th') ? ', ' : '. ';
  };
  visit(el);
  return { text, map };
}

function rangeFor(map: ReturnType<typeof textAndMap>['map'], start: number, end: number) {
  const range = document.createRange();
  const first = map.find((m) => m.end > start) ?? map[0]!;
  const last = [...map].reverse().find((m) => m.start < end) ?? map[map.length - 1]!;
  range.setStart(first.node, Math.max(0, start - first.start));
  range.setEnd(last.node, Math.min(last.end - last.start, Math.max(0, end - last.start)));
  return range;
}

function collectItems(root: Element, title: Element | null): Item[] {
  const elements = [title, ...Array.from(root.querySelectorAll(READABLE))].filter((el): el is Element =>
    !!el && !el.closest(SKIP) && el.getClientRects().length > 0 && !el.querySelector(READABLE));
  const items: Item[] = [];
  for (const el of elements) {
    const { text, map } = textAndMap(el);
    if (!map.length) continue;
    for (const [start, end] of sentenceSpans(text)) {
      const spoken = spokenText(text.slice(start, end));
      if (spoken) items.push({ el, range: rangeFor(map, start, end), text: spoken, lang: detectLang(spoken), heading: el.matches('h1, h2, h3, h4') });
    }
  }
  return items;
}

/** Keeps the sentence being read between about a fifth and two thirds of the way down the screen. */
function bringIntoView(range: Range) {
  const rect = range.getBoundingClientRect();
  const height = window.innerHeight;
  if (rect.top >= height * 0.18 && rect.bottom <= height * 0.62) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: rect.top - height * 0.3, behavior: reduce ? 'auto' : 'smooth' });
}

class ReadAlongEngine {
  items: Item[] = [];
  /** The items grouped into passages, each voiced as one recording by the server voice. */
  groups: Passage[] = [];
  index = 0;
  follow = true;
  private token = 0;
  private device = serverVoiceOff;
  private audio = new Audio();
  private cache = new Map<number, Promise<string>>();
  private urls = new Set<string>();
  private aborts = new Set<AbortController>();
  private release: (() => void) | null = null;
  private current: Element | null = null;

  constructor(private ui: Ui) {
    this.audio.preload = 'auto';
  }

  /** Called inside the click, so mobile browsers allow the audio that follows. */
  unlock() {
    if (!this.device && SILENCE) { this.audio.src = SILENCE; this.audio.play().catch(() => {}); }
    this.ui.voice(this.device ? this.deviceVoiceName() : SERVER_VOICE);
  }

  play(index: number) {
    const token = ++this.token;
    this.halt();
    if (index >= this.items.length) { this.finish(); return; }
    this.index = Math.max(0, index);
    const item = this.items[this.index]!;
    this.show(item);
    void this.run(item, token);
  }

  pause() { this.token++; this.halt(); this.ui.status('paused'); }
  resume() { this.play(this.index); }

  /** The first sentence of the next block. */
  next() {
    let i = this.index + 1;
    while (i < this.items.length && this.items[i]!.el === this.items[this.index]!.el) i++;
    this.play(i);
  }

  /** The start of this block, or of the previous block when already at its start. */
  previous() {
    const el = this.items[this.index]?.el;
    let i = this.index;
    while (i > 0 && this.items[i - 1]!.el === el) i--;
    if (i === this.index && i > 0) {
      const previousEl = this.items[i - 1]!.el;
      i--;
      while (i > 0 && this.items[i - 1]!.el === previousEl) i--;
    }
    this.play(i);
  }

  jumpTo(el: Element) {
    const i = this.items.findIndex((item) => item.el === el);
    if (i >= 0) this.play(i);
  }

  refocus() {
    this.follow = true;
    const item = this.items[this.index];
    if (item) bringIntoView(item.range);
  }

  stop() {
    this.token++;
    this.halt();
    this.aborts.forEach((abort) => abort.abort());
    this.urls.forEach((url) => URL.revokeObjectURL(url));
    this.urls.clear();
    this.cache.clear();
    this.audio.removeAttribute('src');
    this.clearHighlight();
    this.ui.status('idle');
  }

  private async run(item: Item, token: number) {
    try {
      if (!this.device) {
        this.ui.status('loading');
        try {
          const g = this.groups.findIndex((p) => this.index >= p.start && this.index < p.end);
          const group = this.groups[g]!;
          const url = await this.fetchAudio(g);
          // Prepare the next passage while this one plays.
          if (g + 1 < this.groups.length) void this.fetchAudio(g + 1).catch(() => {});
          if (token !== this.token) return;
          await this.playUrl(url, token, group);
          if (token === this.token) this.play(group.end);
          return;
        } catch (error) {
          if (token !== this.token) return;
          if (!(error instanceof VoiceUnavailable)) throw error;
          serverVoiceOff = true;
          this.device = true;
          this.ui.voice(this.deviceVoiceName());
          await this.speak(item, token);
        }
      } else {
        await this.speak(item, token);
      }
      if (token === this.token) this.play(this.index + 1);
    } catch (error) {
      if (token !== this.token) return;
      this.pause();
      this.ui.note(error instanceof Error ? error.message : 'Reading stopped. Please try again.');
    }
  }

  /** The recording of passage `i`. */
  private fetchAudio(i: number): Promise<string> {
    const cached = this.cache.get(i);
    if (cached) return cached;
    const item = this.groups[i]!;
    const abort = new AbortController();
    this.aborts.add(abort);
    const request = fetch('/api/ai/speech', {
      method: 'POST', credentials: 'include', signal: abort.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: item.text, language: item.lang }),
    }).then(async (res) => {
      // Not configured, not allowed, out of credit or failing: keep reading with the device voice.
      if (!res.ok) throw new VoiceUnavailable();
      const url = URL.createObjectURL(await res.blob());
      this.urls.add(url);
      return url;
    }, (error) => { throw abort.signal.aborted ? error : new VoiceUnavailable(); })
      .finally(() => this.aborts.delete(abort));
    request.catch(() => this.cache.delete(i));
    this.cache.set(i, request);
    return request;
  }

  /** Plays a passage's recording from the current sentence, moving the highlight as the recording goes on. */
  private playUrl(url: string, token: number, group: Passage) {
    return new Promise<void>((resolve, reject) => {
      const audio = this.audio;
      const from = group.marks[this.index - group.start] ?? 0;
      const done = () => { audio.onended = null; audio.onerror = null; audio.ontimeupdate = null; audio.onloadedmetadata = null; this.release = null; };
      this.release = () => { done(); resolve(); };
      audio.onended = () => { done(); resolve(); };
      audio.onerror = () => { done(); reject(new Error('This part could not be played.')); };
      audio.ontimeupdate = () => {
        if (token !== this.token || !audio.duration) return;
        const at = audio.currentTime / audio.duration;
        let k = group.start;
        while (k + 1 < group.end && group.marks[k + 1 - group.start]! <= at) k++;
        if (k !== this.index) { this.index = k; this.show(this.items[k]!); }
      };
      const start = () => audio.play()
        .then(() => { if (token === this.token) this.ui.status('playing'); })
        .catch(() => { if (token !== this.token) return; done(); reject(new Error('Playback was blocked. Press play to continue.')); });
      audio.src = url;
      if (from > 0) audio.onloadedmetadata = () => { audio.onloadedmetadata = null; audio.currentTime = from * audio.duration; void start(); };
      else void start();
    });
  }

  private speak(item: Item, token: number) {
    return new Promise<void>((resolve, reject) => {
      if (!synth) { reject(new Error('This browser cannot read aloud.')); return; }
      const voice = pickIndianFemaleVoice(synth.getVoices(), item.lang);
      if (item.lang !== 'en' && !voice) {
        reject(new Error(`This device has no ${langName(item.lang)} voice. Add one in your system’s language or speech settings.`));
        return;
      }
      const utterance = new SpeechSynthesisUtterance(item.text);
      utterance.lang = voice?.lang.replace('_', '-') ?? (item.lang === 'en' ? 'en-IN' : speechTag(item.lang));
      if (voice) utterance.voice = voice;
      utterance.rate = 0.95;
      // Some devices accept speech but never start it; do not leave the learner waiting.
      const silent = window.setTimeout(() => {
        synth.cancel();
        reject(new Error('No voice is available on this device. Add an English (India) voice in your system’s speech settings.'));
      }, 5000);
      this.release = () => { window.clearTimeout(silent); this.release = null; resolve(); };
      utterance.onstart = () => { window.clearTimeout(silent); if (token === this.token) this.ui.status('playing'); };
      utterance.onend = () => { window.clearTimeout(silent); this.release = null; resolve(); };
      utterance.onerror = (event) => {
        window.clearTimeout(silent);
        this.release = null;
        if (event.error === 'interrupted' || event.error === 'canceled') resolve();
        else reject(new Error('Reading stopped. Please try again.'));
      };
      synth.speak(utterance);
    });
  }

  private deviceVoiceName() {
    const voice = synth && pickIndianFemaleVoice(synth.getVoices(), 'en');
    return voice ? `${voice.name} · device voice` : 'Device voice';
  }

  /** Stops the sound now, without forgetting where reading is. */
  private halt() {
    this.release?.();
    this.audio.pause();
    synth?.cancel();
  }

  private show(item: Item) {
    if (this.current !== item.el) {
      this.current?.classList.remove('read-along-current');
      item.el.classList.add('read-along-current');
      this.current = item.el;
    }
    highlights?.set('read-along', new Highlight(item.range));
    this.ui.position(this.index, this.items.length);
    if (this.follow) bringIntoView(item.range);
  }

  private clearHighlight() {
    this.current?.classList.remove('read-along-current');
    this.current = null;
    highlights?.delete('read-along');
  }

  private finish() {
    this.clearHighlight();
    this.ui.status('idle');
    this.ui.note('Finished reading this lesson.');
  }
}

/**
 * "Listen" button for the lesson, and the player bar while reading.
 * `rootId` is the lesson content; `titleId` is the lesson heading, read first.
 */
export function ReadAlong({ rootId, titleId, className = '' }: { rootId: string; titleId: string; className?: string }) {
  const t = useStudyText();
  const [status, setStatus] = useState<Status>('idle');
  const [position, setPosition] = useState({ index: 0, total: 0 });
  const [following, setFollowing] = useState(true);
  const [voice, setVoice] = useState(SERVER_VOICE);
  const [note, setNote] = useState('');
  const engineRef = useRef<ReadAlongEngine | null>(null);
  const active = status !== 'idle';

  const engine = () => engineRef.current ??= new ReadAlongEngine({ status: setStatus, position: (index, total) => setPosition({ index, total }), note: setNote, voice: setVoice });

  useEffect(() => () => engineRef.current?.stop(), []);

  // While reading: stop following when the learner scrolls, and let a click on any paragraph move reading there.
  useEffect(() => {
    if (!active) return;
    const detach = () => { if (engineRef.current?.follow) { engineRef.current.follow = false; setFollowing(false); } };
    const onKey = (event: KeyboardEvent) => {
      if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(event.key) && !(event.target as Element | null)?.closest?.('input, textarea, select, button, [contenteditable]')) detach();
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || target.closest(INTERACTIVE) || target.closest('.read-along-bar')) return;
      const root = document.getElementById(rootId);
      const el = target.closest(READABLE);
      if (!el || !(root?.contains(el) || el.id === titleId)) return;
      const items = engineRef.current?.items ?? [];
      const owner = items.find((item) => item.el === el || item.el.contains(el) || el.contains(item.el))?.el;
      if (owner) { engineRef.current!.follow = true; setFollowing(true); engineRef.current!.jumpTo(owner); }
    };
    window.addEventListener('wheel', detach, { passive: true });
    window.addEventListener('touchmove', detach, { passive: true });
    window.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('wheel', detach);
      window.removeEventListener('touchmove', detach);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [active, rootId, titleId]);

  const start = () => {
    setNote('');
    const root = document.getElementById(rootId);
    if (!root) return;
    const reader = engine();
    reader.items = collectItems(root, document.getElementById(titleId));
    reader.groups = passages(reader.items);
    if (!reader.items.length) { setNote(t.nothingToRead); return; }
    reader.follow = true;
    setFollowing(true);
    reader.unlock();
    reader.play(0);
  };

  if (typeof window === 'undefined' || (typeof Audio === 'undefined' && !synth)) return null;

  const pct = position.total ? ((position.index + 1) / position.total) * 100 : 0;
  const title = status === 'loading' ? t.preparingVoice : status === 'paused' ? t.paused : t.readingAloud;

  return <>
    <button type="button" className={`read-along-trigger ${className}`} aria-pressed={active} data-testid="button-read-along"
      onClick={() => (active ? engineRef.current?.stop() : start())}>
      {active ? <X size={16} aria-hidden /> : <Headphones size={16} aria-hidden />}
      {active ? t.stopListening : t.listen}
    </button>
    {note && !active && <p className="read-along-done" role="status">{note}</p>}
    {active && createPortal(
      <div className="read-along-bar" role="region" aria-label={t.readAloudRegion} data-testid="read-along-bar">
        <div className="read-along-info">
          <span className="read-along-wave" data-status={status} aria-hidden><span /><span /><span /></span>
          <div className="min-w-0">
            <p className="read-along-title" aria-live="polite">{title}</p>
            <p className="read-along-sub">{voice} · {t.partOf(position.index + 1, position.total)}</p>
          </div>
        </div>
        <div className="read-along-controls">
          <button type="button" onClick={() => engineRef.current?.previous()} aria-label={t.prevParagraph} title={t.prevParagraph}><SkipBack size={18} aria-hidden /></button>
          <button type="button" className="read-along-main" data-testid="button-read-along-toggle"
            onClick={() => (status === 'paused' ? engineRef.current?.resume() : engineRef.current?.pause())}
            aria-label={status === 'paused' ? t.resumeReadingAloud : t.pauseReading} title={status === 'paused' ? t.resume : t.pause}>
            {status === 'loading' ? <Loader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden />
              : status === 'paused' ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />}
          </button>
          <button type="button" onClick={() => engineRef.current?.next()} aria-label={t.nextParagraph} title={t.nextParagraph}><SkipForward size={18} aria-hidden /></button>
          <button type="button" onClick={() => engineRef.current?.stop()} aria-label={t.stopReading} title={t.stop}><X size={18} aria-hidden /></button>
        </div>
        {!following && <button type="button" className="read-along-follow" onClick={() => { engineRef.current?.refocus(); setFollowing(true); }}>
          <LocateFixed size={15} aria-hidden /> {t.backToPosition}
        </button>}
        {note && <p className="read-along-note" role="alert">{note}</p>}
        <span className="read-along-progress" aria-hidden><span style={{ width: `${pct}%` }} /></span>
      </div>,
      document.body,
    )}
  </>;
}
