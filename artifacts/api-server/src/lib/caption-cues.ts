export type CaptionCue = { start: number; end: number; text: string; sentence: number };

/** Splits after sentence ends (. ? ! and the danda ।), then into lines of at most `max` characters on word boundaries. */
function captionLines(transcript: string, max = 42): { text: string; sentence: number }[] {
  const sentences = transcript.match(/[^.?!।]+[.?!।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const lines: { text: string; sentence: number }[] = [];
  for (const [index, sentence] of sentences.entries()) {
    // Aim for lines of even length, so a sentence never ends on a short leftover that flashes past.
    const target = Math.min(max, Math.ceil(sentence.length / Math.ceil(sentence.length / max)));
    let line = "";
    for (const word of sentence.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && (next.length > max || (line.length >= target && next.length > target + 4))) { lines.push({ text: line, sentence: index }); line = word; } else line = next;
    }
    if (line) lines.push({ text: line, sentence: index });
  }
  return lines;
}

/**
 * Caption timings without word timestamps: each line gets time in proportion to its length.
 * shortcut: drifts a little where the voice pauses; use the speech service's word timings if captions must be exact.
 */
export function captionCues(transcript: string, durationSeconds: number): CaptionCue[] {
  const lines = captionLines(transcript);
  const total = lines.reduce((sum, l) => sum + l.text.length, 0);
  let start = 0;
  return lines.map(({ text, sentence }, i) => {
    const end = i === lines.length - 1 ? durationSeconds : start + (durationSeconds * text.length) / total;
    const cue = { start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), text, sentence };
    start = end;
    return cue;
  });
}
