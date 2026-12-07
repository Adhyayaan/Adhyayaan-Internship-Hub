/*
 * A live voice conversation with the realtime model over WebRTC.
 * The server only issues a short-lived key (POST /api/ai/live/sessions);
 * audio goes straight between the browser and the voice service.
 */

export type LiveStatus = 'connecting' | 'listening' | 'you' | 'thinking' | 'speaking' | 'closing' | 'ended';
export type LiveLine = { id: string; role: 'user' | 'assistant'; text: string; final: boolean; failed?: boolean; /** Adhya was interrupted before finishing this line. */ cut?: boolean; /** A "thinking out loud" preamble, not a real reply. */ aside?: boolean };
export type EndReason = 'user' | 'time' | 'lost' | 'error';

type Session = { clientSecret: string; callUrl: string; maxSeconds: number };
type Handlers = { onChange: () => void; onEnd: (reason: EndReason, message?: string) => void };

export const liveSupported = typeof window !== 'undefined'
  && typeof RTCPeerConnection !== 'undefined'
  && !!navigator.mediaDevices?.getUserMedia;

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

export class LiveCall {
  status: LiveStatus = 'connecting';
  lines: LiveLine[] = [];
  muted = false;
  startedAt = 0;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private ctx: AudioContext | null = null;
  private micAn: AnalyserNode | null = null;
  private aiAn: AnalyserNode | null = null;
  private buf = new Float32Array(1024);
  private timer: number | undefined;
  private lostTimer: number | undefined;
  private warned = false;
  private closing = false;
  private closingSent = false;
  private responseActive = false;
  private aiAudible = false;
  private userTalking = false;
  private aiLine: string | null = null;
  private done = false;

  constructor(private mic: MediaStream, private audio: HTMLAudioElement, private session: Session, private h: Handlers) {}

  get maxSeconds() { return this.session.maxSeconds; }
  elapsed() { return this.startedAt ? Math.floor((Date.now() - this.startedAt) / 1000) : 0; }

  async connect() {
    const pc = new RTCPeerConnection();
    this.pc = pc;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      void this.ctx.resume();
      this.micAn = this.analyser(this.mic);
    } catch { /* levels are decoration only */ }

    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      this.audio.srcObject = stream;
      void this.audio.play().catch(() => {});
      try { this.aiAn = this.analyser(stream); } catch { /* ignore */ }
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
    dc.onmessage = (e) => { try { this.event(JSON.parse(e.data as string)); } catch { /* ignore malformed */ } };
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
    this.send({ type: 'response.create' }); // Adhya speaks first
    this.set('thinking');
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (!this.closing) this.mic.getAudioTracks().forEach((t) => { t.enabled = !m; });
    this.h.onChange();
  }

  /** Voice levels from 0 to 1, for the animation. */
  levels() {
    return { you: this.muted ? 0 : this.level(this.micAn), ai: this.level(this.aiAn) };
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
      this.mic.getAudioTracks().forEach((tr) => { tr.enabled = false; });
      this.set('closing');
      if (!this.responseActive) this.sendClosing();
    }
    if (t >= max + CLOSING_GRACE) this.end('time');
    this.h.onChange();
  }

  private sendClosing() {
    if (this.closingSent) return;
    this.closingSent = true;
    this.send({
      type: 'response.create',
      response: { instructions: 'Time is up. In one or two short sentences, close the session warmly and tell the learner their feedback report is on the screen. Do not ask another question.' },
    });
  }

  private event(e: { type: string; item?: { id?: string; type?: string; role?: string; phase?: string }; item_id?: string; delta?: string; transcript?: string; error?: { message?: string; code?: string } }) {
    switch (e.type) {
      case 'input_audio_buffer.speech_started':
        this.userTalking = true;
        this.set('you');
        break;
      case 'input_audio_buffer.speech_stopped':
        this.userTalking = false;
        this.set('thinking');
        break;
      case 'input_audio_buffer.committed':
        if (e.item_id) this.update(e.item_id, 'user', () => ({}));
        break;
      case 'conversation.item.input_audio_transcription.delta':
        if (e.item_id) this.update(e.item_id, 'user', (l) => ({ text: l.text + (e.delta ?? '') }));
        break;
      case 'conversation.item.input_audio_transcription.completed':
        if (e.item_id) this.update(e.item_id, 'user', () => ({ text: (e.transcript ?? '').trim(), final: true }));
        break;
      case 'conversation.item.input_audio_transcription.failed':
        if (e.item_id) this.update(e.item_id, 'user', () => ({ final: true, failed: true }));
        break;
      case 'response.created':
        this.responseActive = true;
        if (!this.aiAudible && !this.userTalking) this.set('thinking');
        break;
      case 'response.output_item.added':
        // Reasoning models can speak a preamble ("let me think…") before the reply; keep it out of captions and the report.
        if (e.item?.id && e.item.role === 'assistant' && e.item.phase === 'commentary') this.update(e.item.id, 'assistant', () => ({ aside: true }));
        break;
      case 'response.output_audio_transcript.delta':
        if (e.item_id) this.aiLine = e.item_id;
        if (e.item_id) this.update(e.item_id, 'assistant', (l) => ({ text: l.text + (e.delta ?? '') }));
        break;
      case 'response.output_audio_transcript.done':
        if (e.item_id) this.update(e.item_id, 'assistant', (l) => ({ text: e.transcript ?? l.text, final: true }));
        break;
      case 'output_audio_buffer.started':
        this.aiAudible = true;
        this.set('speaking');
        break;
      case 'output_audio_buffer.stopped':
      case 'output_audio_buffer.cleared':
        // "cleared" means the learner cut in while Adhya was talking.
        if (e.type === 'output_audio_buffer.cleared' && this.aiLine) { const id = this.aiLine; this.update(id, 'assistant', () => ({ cut: true })); }
        this.aiLine = null;
        this.aiAudible = false;
        if (this.closingSent) { this.end('time'); return; }
        // Stopped because the learner cut in: they are still talking.
        this.set(this.closing ? 'closing' : this.userTalking ? 'you' : 'listening');
        break;
      case 'response.done':
        this.responseActive = false;
        if (this.closing && !this.closingSent) this.sendClosing();
        else if (!this.aiAudible && this.status === 'thinking') this.set('listening');
        break;
      case 'error': {
        const code = e.error?.code ?? '';
        if (/cancel|not_active|already_has_active/i.test(code)) break; // harmless races
        console.warn('Live voice error', e.error);
        if (/expired/i.test(`${code} ${e.error?.message ?? ''}`)) this.end('error', 'The live session expired.');
        break;
      }
    }
  }
}
