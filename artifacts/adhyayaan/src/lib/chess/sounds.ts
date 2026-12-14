/** Short synthesised move sounds (no audio files to download). */
export type SoundName = 'move' | 'capture' | 'check' | 'castle' | 'end';

let ctx: AudioContext | null = null;
function audio() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(ac: AudioContext, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

/** A wooden "tock": a short noise burst through a band-pass filter. */
function knock(ac: AudioContext, at: number, freq: number, gain: number) {
  const len = Math.floor(ac.sampleRate * 0.05);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 4;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(at);
}

export function playSound(name: SoundName) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  switch (name) {
    case 'move': knock(ac, t, 900, 1.4); break;
    case 'capture': knock(ac, t, 650, 1.8); knock(ac, t + 0.06, 1100, 1.1); break;
    case 'castle': knock(ac, t, 900, 1.3); knock(ac, t + 0.11, 820, 1.3); break;
    case 'check': knock(ac, t, 900, 1.2); tone(ac, t + 0.02, 880, 0.18, 0.08, 'triangle'); break;
    case 'end': tone(ac, t, 523, 0.25, 0.09); tone(ac, t + 0.16, 659, 0.25, 0.09); tone(ac, t + 0.32, 784, 0.45, 0.09); break;
  }
}
