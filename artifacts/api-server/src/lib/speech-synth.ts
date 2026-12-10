import { OPENROUTER_BASE_URL } from "./openrouter";

/**
 * Text to speech for read-aloud (routes/speech.ts) and lesson video narration (lib/study-media.ts).
 * Sarvam's Bulbul (a native Indian voice) when SARVAM_API_KEY is set, otherwise OpenRouter.
 *
 * Settings (environment):
 *   SARVAM_TTS_MODEL       default bulbul:v3
 *   SARVAM_TTS_SPEAKER     default ishita (female); must be one the model lists
 *   OPENROUTER_TTS_MODEL   default google/gemini-3.8-flash-tts
 *   OPENROUTER_TTS_VOICE   default Sulafat (a warm voice); must be one the model lists
 */
const sarvam = () => !!process.env.SARVAM_API_KEY;
export const TTS_MODEL = sarvam() ? process.env.SARVAM_TTS_MODEL || "bulbul:v3" : process.env.OPENROUTER_TTS_MODEL || "google/gemini-3.8-flash-tts";
export const TTS_VOICE = sarvam() ? process.env.SARVAM_TTS_SPEAKER || "ishita" : process.env.OPENROUTER_TTS_VOICE || "Sulafat";
const SARVAM_LANGUAGE: Record<"en" | "bn" | "hi", string> = { en: "en-IN", bn: "bn-IN", hi: "hi-IN" };

export type SpeechLang = "en" | "bn" | "hi";

const STYLE: Record<SpeechLang, string> = {
  en: "Speak in clear Indian English, as a warm, patient mentor explaining to a college student. Natural pace, no dramatics.",
  hi: "Speak in natural, clear standard Hindi (hi-IN), as a warm, patient mentor explaining to a college student. Pronounce English technical terms in English. Natural pace, no dramatics.",
  bn: "Speak in natural, clear standard Bangla (bn-IN) as spoken in West Bengal, as a warm, patient mentor explaining to a college student. Pronounce English technical terms in English. Natural pace, no dramatics.",
};

export class SpeechError extends Error {
  constructor(message: string, readonly status: number, readonly detail = "") { super(message); }
}

export const speechConfigured = () => sarvam() || !!process.env.OPENROUTER_API_KEY;

/** The script most letters are written in: Bengali, Devanagari (Hindi) or Latin. */
export function speechLang(text: string): SpeechLang {
  const bn = (text.match(/[ঀ-৿]/g) ?? []).length;
  const hi = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (bn > latin && bn >= hi) return "bn";
  if (hi > latin) return "hi";
  return "en";
}

/** One piece of speech as a WAV file (24 kHz, 16-bit mono). Keep pieces to about 1,200 characters. */
export async function synthesize(text: string, language: SpeechLang, signal?: AbortSignal): Promise<Buffer> {
  if (sarvam()) return synthesizeSarvam(text, language, signal);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new SpeechError("Speech is not configured.", 503);
  const res = await fetch(`${OPENROUTER_BASE_URL}/audio/speech`, {
    method: "POST",
    signal,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Adhyayaan" },
    body: JSON.stringify({ model: TTS_MODEL, voice: TTS_VOICE, input: text, instructions: STYLE[language], response_format: "wav" }),
  });
  if (!res.ok) throw new SpeechError("Speech generation failed.", res.status, (await res.text().catch(() => "")).slice(0, 300));
  const audio = Buffer.from(await res.arrayBuffer());
  if (!audio.length) throw new SpeechError("Empty audio from speech service.", 502);
  return audio;
}

async function synthesizeSarvam(text: string, language: SpeechLang, signal?: AbortSignal): Promise<Buffer> {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    signal,
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ text, language_code: SARVAM_LANGUAGE[language], model: TTS_MODEL, speaker: TTS_VOICE, speech_sample_rate: 24000, output_audio_codec: "wav" }),
  });
  if (!res.ok) throw new SpeechError("Speech generation failed.", res.status, (await res.text().catch(() => "")).slice(0, 300));
  const body = await res.json().catch(() => null) as { audios?: string[] } | null;
  const audio = Buffer.from(body?.audios?.[0] ?? "", "base64");
  if (!audio.length) throw new SpeechError("Empty audio from speech service.", 502);
  return audio;
}

/** Whole sentences grouped into pieces of at most `max` characters. */
function pieces(text: string, max: number) {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) ?? [text];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if (buf && (buf + s).length > max) { out.push(buf.trim()); buf = ""; }
    if (s.length > max) { for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max).trim()); continue; }
    buf += s;
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

function pcm(wav: Buffer) {
  let off = 12;
  while (off + 8 <= wav.length) {
    const id = wav.toString("ascii", off, off + 4), size = wav.readUInt32LE(off + 4);
    if (id === "data") return { rate: wav.readUInt32LE(24), channels: wav.readUInt16LE(22), bits: wav.readUInt16LE(34), data: wav.subarray(off + 8, off + 8 + size) };
    off += 8 + size + (size % 2);
  }
  throw new SpeechError("Unreadable audio from speech service.", 502);
}

/** Long narration: generated piece by piece and joined into one WAV file. */
export async function narrate(text: string, language: SpeechLang = speechLang(text)): Promise<Buffer> {
  const parts = await Promise.all(pieces(text, 1200).map((p) => synthesize(p, language).then(pcm)));
  const { rate, channels, bits } = parts[0]!;
  const data = Buffer.concat(parts.map((p) => p.data));
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * bits / 8, 28); head.writeUInt16LE(channels * bits / 8, 32); head.writeUInt16LE(bits, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
