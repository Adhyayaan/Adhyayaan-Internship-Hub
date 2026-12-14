/**
 * Letter voice for Dual N-Back.
 *
 * First choice: bundled natural-voice clips, trimmed and levelled for consistent playback on every trial.
 * Fallback: the best voice the device offers (natural or online voices first), with a warm-up so the first
 * letter is not late.
 */
import { LETTERS } from './engine';

export type VoiceSource = 'natural' | 'device' | 'none';

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
const clips = new Map<string, AudioBuffer>();
let loading: Promise<VoiceSource> | null = null;
let source: VoiceSource = 'none';
let deviceVoice: SpeechSynthesisVoice | null = null;
let playing: AudioBufferSourceNode | null = null;

function audio() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    try { ctx = new Ctor(); } catch { return null; }
    // A gentle compressor keeps every letter at the same perceived loudness without clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.15;
    gain = ctx.createGain();
    gain.connect(comp).connect(ctx.destination);
  }
  return ctx;
}

/** Cuts silence from both ends (keeping a few ms), adds tiny fades and normalises the peak. */
export function tidy(samples: Float32Array, sampleRate: number, threshold = 0.008) {
  let start = 0, end = samples.length - 1;
  while (start < samples.length && Math.abs(samples[start]!) < threshold) start++;
  while (end > start && Math.abs(samples[end]!) < threshold) end--;
  if (start >= end) return new Float32Array(0);
  const pad = Math.round(sampleRate * 0.02);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad * 4);
  const out = samples.slice(start, end + 1);
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  const scale = peak > 0 ? Math.min(2, 0.8 / peak) : 1;
  const fade = Math.min(Math.round(sampleRate * 0.006), Math.floor(out.length / 4));
  for (let i = 0; i < out.length; i++) {
    const edge = Math.min(1, i / fade, (out.length - 1 - i) / fade);
    out[i] = out[i]! * scale * (fade ? edge : 1);
  }
  return out;
}

async function fetchClip(ac: AudioContext, letter: string) {
  const res = await fetch(new URL(`./audio/${letter}.wav`, import.meta.url), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(String(res.status));
  const decoded = await ac.decodeAudioData(await res.arrayBuffer());
  const trimmed = tidy(decoded.getChannelData(0), decoded.sampleRate);
  if (!trimmed.length) throw new Error('silent clip');
  const buf = ac.createBuffer(1, trimmed.length, decoded.sampleRate);
  buf.copyToChannel(trimmed, 0);
  return buf;
}

function pickDeviceVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online|premium|enhanced/i.test(v.name) ? 8 : 0) + (/google/i.test(v.name) ? 6 : 0) +
    (/^en[-_]IN/i.test(v.lang) ? 3 : /^en[-_](GB|US)/i.test(v.lang) ? 2 : 0) + (v.localService ? 0 : 1);
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}
const deviceSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** Preloads the bundled voice and prepares the device voice if clips cannot play. */
export function prepareVoice(): Promise<VoiceSource> {
  if (loading) return loading;
  loading = (async () => {
    const ac = audio();
    if (ac) {
      try {
        const bufs = await Promise.all(LETTERS.map((l) => fetchClip(ac, l)));
        LETTERS.forEach((l, i) => clips.set(l, bufs[i]!));
        return (source = 'natural');
      } catch { /* Use the device when Web Audio or a clip is unavailable. */ }
    }
    if (deviceSpeech()) {
      deviceVoice = pickDeviceVoice();
      if (!deviceVoice) {
        await new Promise<void>((resolve) => {
          const done = () => { deviceVoice = pickDeviceVoice(); resolve(); };
          window.speechSynthesis.addEventListener?.('voiceschanged', done, { once: true });
          window.setTimeout(done, 1200);
        });
      }
      return (source = 'device');
    }
    return (source = 'none');
  })();
  return loading;
}

export const voiceSource = () => source;
export const canSpeak = () => deviceSpeech() || !!audio();

/** Call from a click: browsers only start audio after the user does something. */
export function unlockAudio() {
  const ac = audio();
  if (ac?.state === 'suspended') void ac.resume().catch(() => {});
  if (source === 'device' && deviceSpeech()) {
    // A silent warm-up utterance wakes the speech engine so the first real letter is on time.
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
}

export function sayLetter(letter: string, volume: number) {
  stopVoice();
  const clip = clips.get(letter);
  const ac = ctx;
  if (clip && ac && gain) {
    if (ac.state === 'suspended') void ac.resume().catch(() => {});
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), ac.currentTime);
    const src = ac.createBufferSource();
    src.buffer = clip;
    src.connect(gain);
    playing = src;
    src.onended = () => {
      src.disconnect();
      if (playing === src) playing = null;
    };
    src.start();
    return;
  }
  if (!deviceSpeech()) return;
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(letter);
  if (deviceVoice) { u.voice = deviceVoice; u.lang = deviceVoice.lang; } else u.lang = 'en-IN';
  u.rate = 0.95;
  u.pitch = 1;
  u.volume = Math.max(0, Math.min(1, volume));
  synth.speak(u);
}

export function stopVoice() {
  if (playing) {
    playing.stop();
    playing = null;
  }
  if (deviceSpeech()) window.speechSynthesis.cancel();
}
