/*
 * Whether a learner turn in a live call deserves an answer.
 *
 * The voice service hears every sound as a possible turn: a cough, a door, the phone's own speaker.
 * Speech recognition then writes either nothing, a filler, or a stock phrase it invents from noise
 * ("Thank you.", "you"). Answering those made Adhya reply to nothing and repeat her question.
 * Only turns with real words get a reply; the rest are dropped quietly.
 */

export type TurnLanguage = 'en' | 'bn' | 'hi';

const FILLERS = new Set(['hmm', 'hm', 'hmmm', 'mm', 'mmm', 'mhm', 'uh', 'uhh', 'um', 'umm', 'ah', 'aah', 'eh', 'er', 'erm', 'huh', 'oh', 'ooh', 'ham', 'hum', 'uhm']);

/** Real one-word answers that are short. Any other single word of three letters or fewer is taken as noise. */
const SHORT_ANSWERS = new Set(([
  'yes', 'no', 'yeah', 'yep', 'nope', 'ok', 'okay', 'sure', 'hi', 'hey', 'why', 'how', 'who', 'what', 'bye', 'sir', 'mam', 'maam',
  'haan', 'han', 'ha', 'na', 'nah', 'ji', 'ঠিক', 'হ্যাঁ', 'হ্যা', 'না', 'হুম', 'हाँ', 'हां', 'ना', 'जी', 'नहीं',
]).map((word) => word.normalize('NFC')));

/** Phrases speech recognition commonly writes for silence or noise. */
const NOISE_PHRASES = new Set([
  'you', 'thank you', 'thank you very much', 'thanks', 'thanks for watching', 'thank you for watching',
  'bye', 'bye bye', 'okay bye', 'subscribe', 'please subscribe', 'like and subscribe', 'so', 'the', 'i',
]);

const LATIN = /\p{Script=Latin}/u;
const BENGALI = /\p{Script=Bengali}/u;
const DEVANAGARI = /\p{Script=Devanagari}/u;
const LETTER = /\p{L}/gu;

export function normalise(text: string) {
  // Keep combining marks: Bengali and Hindi vowel signs are marks, not punctuation.
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * 'reply' when the turn has words Adhya should answer; 'ignore' for silence, fillers, invented phrases
 * and text in a script the learner is not using (noise written as Korean, Arabic and so on).
 */
export function judgeTurn(input: { transcript: string; durationMs: number | null; language: TurnLanguage }): 'reply' | 'ignore' {
  const letters = input.transcript.match(LETTER) ?? [];
  if (!letters.length) return /\p{N}/u.test(input.transcript) ? 'reply' : 'ignore'; // "60" is an answer
  const allowed = (ch: string) => LATIN.test(ch)
    || (input.language === 'bn' && BENGALI.test(ch))
    || (input.language === 'hi' && DEVANAGARI.test(ch));
  // Mostly letters from another script: recognition guessed at noise.
  if (letters.filter(allowed).length < letters.length / 2) return 'ignore';
  const text = normalise(input.transcript);
  const words = text.split(' ').filter(Boolean);
  if (words.every((word) => FILLERS.has(word))) return 'ignore';
  // Turn timing cannot tell noise from speech (the service waits seconds for more), so judge by the words.
  if (NOISE_PHRASES.has(text)) return 'ignore';
  const only = words.length === 1 ? words[0]! : null;
  if (only && (only.match(LETTER) ?? []).length <= 3 && !SHORT_ANSWERS.has(only) && !/\p{N}/u.test(only)) return 'ignore';
  return 'reply';
}

const TRAILING = new Set(['and', 'but', 'so', 'because', 'or', 'like', 'the', 'a', 'an', 'to', 'of', 'with', 'my', 'i', 'um', 'uh', 'then', 'also', 'which', 'that', 'in', 'for', 'is', 'was',
  'আর', 'এবং', 'কিন্তু', 'তাই', 'কারণ', 'और', 'लेकिन', 'तो', 'क्योंकि']);

/** Whether a turn sounds cut off mid-thought ("…and", no full stop), so the learner probably has more to say. */
export function soundsUnfinished(transcript: string) {
  const text = transcript.trim();
  if (!text) return false;
  if (/[,;:\-–—]$/.test(text)) return true;
  const words = normalise(text).split(' ').filter(Boolean);
  if (TRAILING.has(words.at(-1) ?? '')) return true;
  return !/[.?!।…]["'”’)]?$/.test(text);
}
