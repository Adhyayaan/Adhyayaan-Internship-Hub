/** The server speech route accepts at most 2,000 characters per request. */
export const MAX_SPOKEN_CHARS = 1100;
/** Longest passage voiced in one request: long enough for a natural flow across a section, short enough to start quickly. */
export const MAX_PASSAGE_CHARS = 1600;

export type PassageSentence = { text: string; lang: string; heading: boolean };
export type Passage = { start: number; end: number; text: string; lang: string; marks: number[] };

/**
 * Sentences grouped into passages that are voiced as one recording, so the voice carries its tone from
 * sentence to sentence instead of starting fresh each time. A passage starts at each heading, at a change
 * of language, and when it would grow past `max` characters.
 * `marks[k]` is roughly where sentence `start + k` begins, as a fraction of the recording (0 to 1),
 * so the highlight can follow the audio.
 */
export function passages(sentences: PassageSentence[], max = MAX_PASSAGE_CHARS): Passage[] {
  const out: Passage[] = [];
  const said = (s: PassageSentence) => (s.heading && !/[.!?।:;]$/.test(s.text) ? `${s.text}.` : s.text);
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i]!;
    const last = out[out.length - 1];
    const text = said(s);
    if (last && !s.heading && s.lang === last.lang && last.text.length + 1 + text.length <= max) {
      last.end = i + 1;
      last.text += ` ${text}`;
    } else {
      out.push({ start: i, end: i + 1, text, lang: s.lang, marks: [] });
    }
  }
  for (const p of out) {
    // Each sentence takes time in proportion to its length, plus a short pause after it.
    const weights = sentences.slice(p.start, p.end).map((s) => said(s).length + 12);
    const total = weights.reduce((a, b) => a + b, 0);
    let sum = 0;
    p.marks = weights.map((w) => { const at = sum / total; sum += w; return at; });
  }
  return out;
}

/**
 * Sentence spans [start, end) in `text`, ready to be read aloud one at a time.
 * Very short sentences join the next one so the voice keeps a natural rhythm,
 * and an unusually long sentence is cut at a space so each piece fits one speech request.
 */
export function sentenceSpans(text: string, minLength = 40, maxLength = MAX_SPOKEN_CHARS): Array<[number, number]> {
  const raw: Array<[number, number]> = [];
  for (const match of text.matchAll(/[^.!?।]+(?:[.!?।]+["'’”)\]]*|$)/g)) {
    let start = match.index;
    let end = start + match[0].length;
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (end > start && /[\p{L}\p{N}]/u.test(text.slice(start, end))) raw.push([start, end]);
  }

  const merged: Array<[number, number]> = [];
  for (const span of raw) {
    const last = merged[merged.length - 1];
    if (last && last[1] - last[0] < minLength && span[1] - last[0] <= maxLength) last[1] = span[1];
    else merged.push([span[0], span[1]]);
  }

  const out: Array<[number, number]> = [];
  for (let [start, end] of merged) {
    while (end - start > maxLength) {
      const cut = text.lastIndexOf(' ', start + maxLength);
      const stop = cut > start ? cut : start + maxLength;
      out.push([start, stop]);
      start = stop;
      while (start < end && /\s/.test(text[start]!)) start++;
    }
    out.push([start, end]);
  }
  return out;
}

/** Text as it should be sent to the voice: whitespace collapsed. */
export const spokenText = (text: string) => text.replace(/\s+/g, ' ').trim();

const FEMALE_VOICE = /veena|heera|neerja|isha|kajal|aditi|raveena|swara|lekha|priya|samantha|karen|moira|tessa|fiona|victoria|allison|\bava\b|susan|zoe|kate|serena|zira|hazel|libby|sonia|natasha|aria|jenny|female|woman/i;
const MALE_VOICE = /rishi|ravi|prabhat|hemant|madhur|\bmale\b|\bman\b/i;

type VoiceLike = { name: string; lang: string };

/**
 * The device voice closest to an Indian woman's voice in the given language:
 * an Indian female voice, then an Indian voice not known to be male, then a female voice
 * with another accent, and only then an Indian male voice or any voice in the language.
 */
export function pickIndianFemaleVoice<V extends VoiceLike>(voices: V[], language: 'en' | 'bn' | 'hi'): V | undefined {
  const tag = (v: V) => v.lang.replace('_', '-').toLowerCase();
  const sameLanguage = voices.filter((v) => tag(v).startsWith(language));
  const indian = sameLanguage.filter((v) => tag(v).endsWith('-in'));
  return indian.find((v) => FEMALE_VOICE.test(v.name))
    ?? indian.find((v) => !MALE_VOICE.test(v.name))
    ?? sameLanguage.find((v) => FEMALE_VOICE.test(v.name))
    ?? indian[0]
    ?? sameLanguage.find((v) => !MALE_VOICE.test(v.name))
    ?? sameLanguage[0];
}
