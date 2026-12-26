// WebVTT captions, drawn by the app's player over the video (expo-video cannot load a separate caption file).

export type Cue = { start: number; end: number; text: string };

const seconds = (t: string) => {
  const parts = t.trim().split(':').map(Number);
  return parts.reduce((total, p) => total * 60 + p, 0);
};

export function parseVtt(source: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of source.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [from, rest] = lines[at]!.split('-->');
    const to = rest!.trim().split(/\s+/)[0]!;
    const text = lines.slice(at + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (text) cues.push({ start: seconds(from!), end: seconds(to), text });
  }
  return cues;
}

export const cueAt = (cues: Cue[], time: number) => cues.filter((c) => time >= c.start && time < c.end).map((c) => c.text).join('\n');
