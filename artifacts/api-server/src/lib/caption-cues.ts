export type CaptionCue = { start: number; end: number; text: string };

/** Splits after sentence ends (. ? ! and the danda ।), then into lines of at most `max` characters on word boundaries. */
function captionLines(transcript: string, max = 42): string[] {
  const sentences = transcript.match(/[^.?!।]+[.?!।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const lines: string[] = [];
  for (const sentence of sentences) {
    let line = "";
    for (const word of sentence.split(/\s+/)) {
      if (line && (line + " " + word).length > max) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * Caption timings without word timestamps: each line gets time in proportion to its length.
 * shortcut: drifts a little where the voice pauses; use the speech service's word timings if captions must be exact.
 */
export function captionCues(transcript: string, durationSeconds: number): CaptionCue[] {
  const lines = captionLines(transcript);
  const total = lines.reduce((sum, l) => sum + l.length, 0);
  let start = 0;
  return lines.map((text, i) => {
    const end = i === lines.length - 1 ? durationSeconds : start + (durationSeconds * text.length) / total;
    const cue = { start: Number(start.toFixed(3)), end: Number(end.toFixed(3)), text };
    start = end;
    return cue;
  });
}
