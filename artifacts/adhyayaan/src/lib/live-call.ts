/*
 * A live voice conversation with the realtime model over WebRTC.
 * The server only issues a short-lived key (POST /api/ai/live/sessions);
 * audio goes straight between the browser and the voice service.
 *
 * Two things keep the conversation sane on phones and laptop speakers:
 * - The browser decides when Adhya answers. The voice service writes down each learner turn, and only
 *   a turn with real words gets a reply (see live-turns.ts). Noise and the speaker's own echo are dropped.
 * - Without earphones the microphone is held while Adhya speaks, so her own voice cannot cut her off or
 *   be answered. The learner interrupts with a button instead.
 */

import { normalise, soundsUnfinished, judgeTurn, type TurnLanguage } from './live-turns';

export type LiveStatus = 'connecting' | 'listening' | 'you' | 'thinking' | 'speaking' | 'closing' | 'ended';
export type LiveLine = { id: string; role: 'user' | 'assistant'; text: string; final: boolean; failed?: boolean; /** Adhya was interrupted before finishing this line. */ cut?: boolean; /** A "thinking out loud" preamble, not a real reply. */ aside?: boolean };
export type EndReason = 'user' | 'time' | 'lost' | 'error';

type Session = { clientSecret: string; callUrl: string; maxSeconds: number };
type Handlers = { onChange: () => void; onEnd: (reason: EndReason, message?: string) => void };
export type CallOptions = {
  /** Earphones: the learner can talk over Adhya. Otherwise the mic is held while she speaks. */
  earphones: boolean;
  language: TurnLanguage;
  /** An audio context created during the learner's tap, so phones allow sound. */
  audioContext?: AudioContext | null;
};

export const liveSupported = typeof window !== 'undefined'
  && typeof RTCPeerConnection !== 'undefined'
  && !!navigator.mediaDevices?.getUserMedia;

/** iPhones and iPads: analysing the remote voice there can mute or reroute it, so it is skipped. */
const appleMobile = typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Creates (and starts) an audio context; call it inside the tap that starts the call. */
export function unlockAudio(): AudioContext | null {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}

/** Asks for the microphone. Throws an Error with a message the learner can act on. */
export async function openMic() {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    throw new Error(name === 'NotAllowedError' || name === 'SecurityError'
      ? 'Microphone access is blocked. Allow it in the browser’s site settings, then try again.'
      : name === 'NotFoundError' ? 'No microphone was found. Connect one, then try again.'
        : name === 'NotReadableError' ? 'Another app is using the microphone. Close it, then try again.'
          : 'The microphone could not be opened. Please try again.');
  }
}

const WARN_BEFORE = 60;
const CLOSING_GRACE = 25;
/** Room tail after Adhya stops before the mic opens again, so the last word does not echo back. */
const ECHO_TAIL_MS = 350;
/** If a turn's transcript never arrives, answer anyway after this long. */
const TRANSCRIPT_WAIT_MS = 6000;
/** If Adhya has not started a reply this long after being asked, give the microphone back. */
const REPLY_WAIT_MS = 10_000;
/** How long the learner may pause before Adhya answers; longer when the last words trail off ("…and"). */
const PAUSE_MS = 1300;
const UNFINISHED_PAUSE_MS = 2600;

type RealtimeEvent = {
  type: string;
  item?: { id?: string; type?: string; role?: string; phase?: string };
  item_id?: string;
  delta?: string;
  transcript?: string;
  audio_start_ms?: number;
  audio_end_ms?: number;
  response?: { status?: string };
  error?: { message?: string; code?: string };
};

export class LiveCall {
  status: LiveStatus = 'connecting';
  lines: LiveLine[] = [];
  muted = false;
  startedAt = 0;
  /** A short message for the learner ("I didn't catch that"). */
  hint: string | null = null;
  /** The phone blocked Adhya's voice until the learner taps. */
  needsTap = false;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private ctx: AudioContext | null;
  private micAn: AnalyserNode | null = null;
  private aiAn: AnalyserNode | null = null;
  private buf = new Float32Array(1024);
  private timer: number | undefined;
  private lostTimer: number | undefined;
  private micTimer: number | undefined;
  private hintTimer: number | undefined;
  private replyWatch: number | undefined;
  private warned = false;
  private closing = false;
  private closingSent = false;
  private responseActive = false;
  private replyQueued = false;
  private aiAudible = false;
  private userTalking = false;
  private aiLine: string | null = null;
  private done = false;
  /** Reopens the mic if the "audio finished" event never arrives, so the call cannot stall. */
  private audioWatch: number | undefined;
  /** Characters Adhya has said in the current reply, to estimate how long it takes to speak. */
  private replyChars = 0;
  private turnStart = new Map<string, number>();
  private turnEnd = new Map<string, number>();
  private waiting = new Map<string, number>();
  /** The learner said something that deserves an answer, which Adhya has not yet started. */
  private owed = false;
  private pauseTimer: number | undefined;
  /** The learner started speaking again before Adhya made a sound, so her reply is withdrawn. */
  private withdrawn = false;
  /** The learner has said something Adhya has not answered yet. True at the start, as she greets first. */
  private needAnswer = true;
  /** Adhya's reply has started to form, so her voice is moments away. */
  private speakingSoon = false;
  private responseItems: string[] = [];
  private decided = new Set<string>();

  constructor(private mic: MediaStream, private audio: HTMLAudioElement, private session: Session, private h: Handlers, private options: CallOptions) {
    this.ctx = options.audioContext ?? null;
  }

  get maxSeconds() { return this.session.maxSeconds; }
  get earphones() { return this.options.earphones; }
  /** Adhya is talking and the learner can stop her with the button. */
  get canInterrupt() { return this.aiAudible || (this.responseActive && this.status === 'thinking'); }
  elapsed() { return this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0; }

  async connect() {
    const pc = new RTCPeerConnection();
    this.pc = pc;
    try {
      this.ctx ??= unlockAudio();
      this.micAn = this.analyser(this.mic);
    } catch { /* levels are decoration only */ }

    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      this.audio.srcObject = stream;
      this.playVoice();
      if (!appleMobile) { try { this.aiAn = this.analyser(stream); } catch { /* ignore */ } }
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'failed') this.end('lost');
      else if (s === 'disconnected') { window.clearTimeout(this.lostTimer); this.lostTimer = window.setTimeout(() => { if (pc.connectionState !== 'connected') this.end('lost'); }, 6000); }
      else if (s === 'connected') window.clearTimeout(this.lostTimer);
    };
    for (const t of this.mic.getAudioTracks()) pc.addTrack(t, this.mic);

    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;
    dc.onmessage = (e) => { try { this.event(JSON.parse(e.data as string) as RealtimeEvent); } catch { /* ignore malformed */ } };
    const opened = new Promise<void>((resolve, reject) => {
      dc.onopen = () => resolve();
      window.setTimeout(() => reject(new Error('The voice service did not answer. Check your connection and try again.')), 15_000);
    });
    opened.catch(() => {}); // awaited below; avoids an unhandled rejection if an earlier step fails

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const res = await fetch(this.session.callUrl, {
      method: 'POST',
      body: offer.sdp,
      headers: { Authorization: `Bearer ${this.session.clientSecret}`, 'Content-Type': 'application/sdp' },
    });
    if (!res.ok) throw new Error('The live voice could not connect. Please try again.');
    await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() });
    await opened;
    if (this.done) return;

    this.startedAt = Date.now();
    this.timer = window.setInterval(() => this.tick(), 500);
    // Adhya speaks first. Hold the mic until she starts, so room noise cannot cut in before the greeting.
    this.reply();
    this.applyMic();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyMic();
    this.h.onChange();
  }

  /** The learner taps to let the phone play Adhya's voice. */
  playVoice() {
    void this.audio.play().then(() => {
      if (this.needsTap) { this.needsTap = false; this.h.onChange(); }
    }).catch(() => { this.needsTap = true; this.h.onChange(); });
    void this.ctx?.resume().catch(() => {});
  }

  /** Adhya's audio has ended (or was cut): give the floor back to the learner. */
  private audioEnded() {
    window.clearTimeout(this.audioWatch);
    this.speakingSoon = false;
    this.aiLine = null;
    this.aiAudible = false;
    if (this.closingSent) { this.end('time'); return; }
    this.applyMic();
    this.set(this.closing ? 'closing' : this.userTalking ? 'you' : 'listening');
  }

  /** Stops Adhya mid-sentence so the learner can speak. */
  interrupt() {
    if (!this.canInterrupt) return;
    if (this.responseActive) this.send({ type: 'response.cancel' });
    this.send({ type: 'output_audio_buffer.clear' });
    this.replyQueued = false;
    window.clearTimeout(this.audioWatch);
    if (this.aiLine) { const id = this.aiLine; this.update(id, 'assistant', () => ({ cut: true })); }
    this.aiLine = null;
    this.aiAudible = false;
    this.applyMic(true);
    this.set('listening');
  }

  /** Voice levels from 0 to 1, for the animation. */
  levels() {
    const ai = this.aiAn ? this.level(this.aiAn) : this.aiAudible ? 0.35 + 0.15 * Math.sin(Date.now() / 140) : 0;
    return { you: this.muted || !this.micOpen() ? 0 : this.level(this.micAn), ai };
  }

  /** Turns with words in them, in order, for the report. */
  transcript() {
    return this.lines.filter((l) => !l.failed && !l.aside && l.text.trim()).map((l) => ({ role: l.role, text: l.text.trim().slice(0, 4000) }));
  }

  end(reason: EndReason, message?: string) {
    if (this.done) return;
    this.done = true;
    window.clearInterval(this.timer);
    window.clearTimeout(this.lostTimer);
    window.clearTimeout(this.micTimer);
    window.clearTimeout(this.hintTimer);
    window.clearTimeout(this.replyWatch);
    window.clearTimeout(this.audioWatch);
    window.clearTimeout(this.pauseTimer);
    for (const timer of this.waiting.values()) window.clearTimeout(timer);
    try { this.dc?.close(); } catch { /* ignore */ }
    try { this.pc?.close(); } catch { /* ignore */ }
    this.mic.getTracks().forEach((t) => t.stop());
    this.audio.pause();
    this.audio.srcObject = null;
    void this.ctx?.close().catch(() => {});
    this.status = 'ended';
    this.h.onChange();
    this.h.onEnd(reason, message);
  }

  /** Whether the learner's microphone should be live right now. */
  private micOpen() {
    if (this.muted || this.closing || !this.startedAt) return false;
    // Without earphones, hold the mic while Adhya is audible so her voice is not heard as the learner. While she is
    // only preparing an answer the mic stays open, so a learner who pauses mid-answer can carry on.
    if (!this.options.earphones && (this.aiAudible || this.speakingSoon)) return false;
    return true;
  }

  /** Opens or holds the microphone. Opening after Adhya speaks waits for the room to go quiet. */
  private applyMic(now = false) {
    window.clearTimeout(this.micTimer);
    const open = this.micOpen();
    const setTracks = (on: boolean) => this.mic.getAudioTracks().forEach((t) => { t.enabled = on; });
    if (!open) { setTracks(false); return; }
    if (now || this.options.earphones) { setTracks(true); return; }
    this.micTimer = window.setTimeout(() => setTracks(this.micOpen()), ECHO_TAIL_MS);
  }

  private analyser(stream: MediaStream) {
    if (!this.ctx) return null;
    const an = this.ctx.createAnalyser();
    an.fftSize = 1024;
    this.ctx.createMediaStreamSource(stream).connect(an);
    return an;
  }

  private level(an: AnalyserNode | null) {
    if (!an) return 0;
    an.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i]! * this.buf[i]!;
    return Math.min(1, Math.sqrt(sum / this.buf.length) * 6);
  }

  private send(msg: object) {
    if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(msg));
  }

  /** Asks Adhya to answer; waits if she is still finishing a reply, and never asks twice. */
  private reply() {
    if (this.closing) return;
    // One reply per learner turn: Adhya never speaks twice in a row.
    if (!this.needAnswer) { this.replyQueued = false; return; }
    if (this.responseActive) { this.replyQueued = true; return; }
    this.replyQueued = false;
    this.needAnswer = false;
    this.responseItems = [];
    this.responseActive = true; // set now so a second turn in quick succession queues instead of erroring
    this.send({ type: 'response.create' });
    this.set('thinking');
    this.applyMic();
    window.clearTimeout(this.replyWatch);
    this.replyWatch = window.setTimeout(() => {
      if (this.done || this.aiAudible || this.status !== 'thinking') return;
      this.responseActive = false;
      this.applyMic(true);
      this.set('listening');
      this.say('Adhya did not answer. Please say that again.');
    }, REPLY_WAIT_MS);
  }

  private say(hint: string) {
    this.hint = hint;
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => { this.hint = null; this.h.onChange(); }, 5000);
    this.h.onChange();
  }

  private set(s: LiveStatus) {
    if (this.closing && s !== 'closing' && s !== 'speaking') s = 'closing';
    if (this.status !== s) { this.status = s; this.h.onChange(); }
  }

  private line(id: string, role: LiveLine['role']) {
    let l = this.lines.find((x) => x.id === id);
    if (!l) { l = { id, role, text: '', final: false }; this.lines = [...this.lines, l]; }
    return l;
  }

  private update(id: string, role: LiveLine['role'], fn: (l: LiveLine) => Partial<LiveLine>) {
    const l = this.line(id, role);
    this.lines = this.lines.map((x) => (x === l ? { ...x, ...fn(x) } : x));
    this.h.onChange();
  }

  /** A learner turn that was only noise: take it out of the conversation and the captions. */
  private drop(id: string) {
    this.lines = this.lines.filter((l) => l.id !== id);
    this.send({ type: 'conversation.item.delete', item_id: id });
    if (this.status === 'thinking' && !this.responseActive) this.set('listening');
    this.h.onChange();
  }

  /** Decides once per learner turn whether Adhya answers it. */
  private decide(id: string, transcript: string | null) {
    if (this.decided.has(id) || this.done) return;
    this.decided.add(id);
    window.clearTimeout(this.waiting.get(id));
    this.waiting.delete(id);
    if (transcript === null) { this.owe(''); return; } // the transcript never came: answer anyway
    const start = this.turnStart.get(id);
    const end = this.turnEnd.get(id);
    const durationMs = start !== undefined && end !== undefined ? end - start : null;
    if (judgeTurn({ transcript, durationMs, language: this.options.language }) === 'reply' && !this.isEcho(transcript)) { this.hint = null; this.owe(transcript); return; }
    this.drop(id);
    // Noise after a real answer: that answer is still owed a reply.
    if (this.owed) { this.waitForPause(400); return; }
    // A long sound with no words is probably the learner, unheard; a short one is just noise.
    if (durationMs !== null && durationMs > 1500) this.say('I didn’t catch that. Please say it again.');
  }

  /** Adhya's own voice picked up by the mic and written down as the learner's words. */
  private isEcho(transcript: string) {
    const heard = normalise(transcript);
    if (heard.split(' ').length < 3) return false;
    const said = this.lines.filter((l) => l.role === 'assistant').slice(-2).map((l) => normalise(l.text));
    return said.some((text) => text.includes(heard));
  }

  /** Adhya will answer once the learner has paused long enough to be done. */
  private owe(transcript: string) {
    this.owed = true;
    this.needAnswer = true;
    this.waitForPause(soundsUnfinished(transcript) ? UNFINISHED_PAUSE_MS : PAUSE_MS);
  }

  private waitForPause(ms: number) {
    window.clearTimeout(this.pauseTimer);
    this.pauseTimer = window.setTimeout(() => {
      if (!this.owed || this.userTalking || this.done) return;
      this.owed = false;
      this.reply();
    }, ms);
  }

  private tick() {
    const t = this.elapsed();
    const max = this.session.maxSeconds;
    if (!this.warned && max >= 120 && t >= max - WARN_BEFORE) {
      this.warned = true;
      this.send({
        type: 'conversation.item.create',
        item: { type: 'message', role: 'system', content: [{ type: 'input_text', text: 'Time note: about one minute is left. Start bringing the session to a close after the current exchange, as your instructions describe.' }] },
      });
    }
    if (!this.closing && t >= max) {
      this.closing = true;
      this.applyMic();
      this.set('closing');
      if (!this.responseActive) this.sendClosing();
    }
    if (t >= max + CLOSING_GRACE) this.end('time');
    this.h.onChange();
  }

  private sendClosing() {
    if (this.closingSent) return;
    this.closingSent = true;
    this.responseActive = true;
    this.send({
      type: 'response.create',
      response: { instructions: 'Time is up. In one or two short sentences, close the session warmly and tell the learner their feedback report is on the screen. Do not ask another question.' },
    });
  }

  private event(e: RealtimeEvent) {
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        this.userTalking = true;
        window.clearTimeout(this.pauseTimer);
        // Carrying on after a pause: withdraw the reply Adhya was preparing; she answers the whole thing later.
        // Only before her reply has started to form: after that the cancel can lose the race and she would speak twice.
        if (this.responseActive && !this.aiAudible && !this.speakingSoon && !this.withdrawn && !this.closing && !this.closingSent) {
          this.withdrawn = true;
          this.owed = true;
          this.needAnswer = true;
          this.replyQueued = false;
          window.clearTimeout(this.replyWatch);
          this.send({ type: 'response.cancel' });
        }
        if (e.item_id && typeof e.audio_start_ms === 'number') this.turnStart.set(e.item_id, e.audio_start_ms);
        this.set('you');
        break;
      case 'input_audio_buffer.speech_stopped':
        this.userTalking = false;
        if (e.item_id && typeof e.audio_end_ms === 'number') this.turnEnd.set(e.item_id, e.audio_end_ms);
        this.set('thinking');
        break;
      case 'input_audio_buffer.committed':
        if (e.item_id) {
          const id = e.item_id;
          this.update(id, 'user', () => ({}));
          this.waiting.set(id, window.setTimeout(() => this.decide(id, null), TRANSCRIPT_WAIT_MS));
        }
        break;
      case 'conversation.item.input_audio_transcription.delta':
        if (e.item_id && !this.decided.has(e.item_id)) this.update(e.item_id, 'user', (l) => ({ text: l.text + (e.delta ?? '') }));
        break;
      case 'conversation.item.input_audio_transcription.completed':
        if (e.item_id) {
          const text = (e.transcript ?? '').trim();
          if (this.lines.some((l) => l.id === e.item_id)) this.update(e.item_id, 'user', () => ({ text, final: true }));
          this.decide(e.item_id, text);
        }
        break;
      case 'conversation.item.input_audio_transcription.failed':
        if (e.item_id) {
          const id = e.item_id;
          this.decided.add(id);
          window.clearTimeout(this.waiting.get(id));
          this.drop(id);
          this.say('I didn’t catch that. Please say it again.');
        }
        break;
      case 'response.created':
        window.clearTimeout(this.replyWatch);
        this.responseItems = [];
        this.replyChars = 0;
        this.responseActive = true;
        if (!this.aiAudible && !this.userTalking) this.set('thinking');
        this.applyMic();
        break;
      case 'response.output_item.added':
        if (e.item?.id) this.responseItems.push(e.item.id);
        if (e.item?.role === 'assistant' && !this.withdrawn && !this.speakingSoon) { this.speakingSoon = true; this.applyMic(); }
        // A preamble ("let me think") is kept out of the report. Its audio is left alone: clearing the audio
        // buffer to skip it also drops the real answer queued behind it, and the call then stalls in silence.
        if (e.item?.id && e.item.role === 'assistant' && e.item.phase === 'commentary') this.update(e.item.id, 'assistant', () => ({ aside: true }));
        break;
      case 'response.output_audio_transcript.delta':
        if (e.item_id) this.aiLine = e.item_id;
        this.replyChars += (e.delta ?? '').length;
        if (e.item_id) this.update(e.item_id, 'assistant', (l) => ({ text: l.text + (e.delta ?? '') }));
        break;
      case 'response.output_audio_transcript.done':
        if (e.item_id) this.update(e.item_id, 'assistant', (l) => ({ text: e.transcript ?? l.text, final: true }));
        break;
      case 'output_audio_buffer.started':
        this.aiAudible = true;
        this.hint = null;
        this.applyMic();
        this.set('speaking');
        break;
      case 'output_audio_buffer.cleared':
        // "cleared" means the learner cut in while Adhya was talking.
        if (this.aiLine) { const id = this.aiLine; this.update(id, 'assistant', () => ({ cut: true })); }
        this.audioEnded();
        break;
      case 'output_audio_buffer.stopped':
        this.audioEnded();
        break;
      case 'response.done':
        this.responseActive = false;
        if (this.withdrawn && e.response?.status !== 'cancelled') this.withdrawn = false; // too late to withdraw: it stands
        if (this.withdrawn) {
          // Forget the withdrawn reply entirely, so Adhya does not think she already said it.
          this.withdrawn = false;
          this.speakingSoon = false;
          const gone = new Set(this.responseItems);
          this.lines = this.lines.filter((l) => !gone.has(l.id));
          for (const id of gone) this.send({ type: 'conversation.item.delete', item_id: id });
          if (this.aiAudible) this.audioEnded();
          this.h.onChange();
          if (this.owed && !this.userTalking) this.waitForPause(PAUSE_MS);
          break;
        }
        // Speech runs ~14 characters a second; allow double plus a margin before deciding the audio is stuck.
        if (this.aiAudible) {
          window.clearTimeout(this.audioWatch);
          this.audioWatch = window.setTimeout(() => { if (this.aiAudible && !this.responseActive) this.audioEnded(); }, 6000 + this.replyChars * 140);
        }
        if (!this.aiAudible) this.speakingSoon = false;
        if (this.closing && !this.closingSent) this.sendClosing();
        else if (this.replyQueued) this.reply();
        else if (!this.aiAudible && this.status === 'thinking') this.set('listening');
        this.applyMic();
        break;
      case 'error': {
        const code = e.error?.code ?? '';
        if (/already_has_active/i.test(code)) { this.needAnswer = true; this.replyQueued = true; break; } // answer once the current reply ends
        if (/cancel|not_active|item_not_found|response_cancel/i.test(code)) break; // harmless races
        console.warn('Live voice error', e.error);
        if (/expired/i.test(`${code} ${e.error?.message ?? ''}`)) this.end('error', 'The live session expired.');
        break;
      }
    }
  }
}
