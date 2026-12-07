/** Languages the AI mentor answers, listens and reads aloud in. */
export type AiLang = 'en' | 'bn' | 'hi';

export const AI_LANGS: { id: AiLang; label: string; name: string; speech: string }[] = [
  { id: 'en', label: 'English', name: 'English', speech: 'en-IN' },
  { id: 'bn', label: 'বাংলা', name: 'Bangla', speech: 'bn-IN' },
  { id: 'hi', label: 'हिन्दी', name: 'Hindi', speech: 'hi-IN' },
];

export const langName = (l: AiLang) => AI_LANGS.find((x) => x.id === l)!.name;
export const speechTag = (l: AiLang) => AI_LANGS.find((x) => x.id === l)!.speech;

/** The reply instruction added to prompts written in the browser. */
export function replyIn(l: AiLang) {
  return l === 'bn' ? 'Bangla (Bengali script), keeping technical terms in English where natural'
    : l === 'hi' ? 'Hindi (Devanagari script), keeping technical terms in English where natural'
      : 'English';
}

/** The script most letters are written in: Bengali, Devanagari (Hindi) or Latin. */
export function detectLang(text: string): AiLang {
  const bn = (text.match(/[ঀ-৿]/g) ?? []).length;
  const hi = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (bn > latin && bn >= hi) return 'bn';
  if (hi > latin) return 'hi';
  return 'en';
}
