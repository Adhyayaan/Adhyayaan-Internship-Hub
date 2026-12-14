export const REEL_MAX_BYTES = 60 * 1024 * 1024;
export const REEL_MAX_SECONDS = 90;
export const REEL_LANGUAGES = ["en", "hi", "bn"] as const;
export const REEL_CATEGORIES = ["educational", "motivational"] as const;
export const REEL_COMMENT_MAX = 500;

/** A comment as stored: trimmed, no trailing spaces on a line, at most one blank line in a row, 1 to 500 characters. */
export function cleanReelComment(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  const body = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!body) return { ok: false, error: "Write a comment first." };
  if (body.length > REEL_COMMENT_MAX) return { ok: false, error: `Comments can be at most ${REEL_COMMENT_MAX} characters.` };
  return { ok: true, body };
}

const HASHTAG = /^[\p{L}\p{M}\p{N}_]{1,30}$/u;

/** Hashtags as stored: no leading #, Latin letters lower-cased, no duplicates, at most 10. Invalid ones are dropped. */
export function normaliseHashtags(tags: string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/^#+/, "").toLowerCase();
    if (HASHTAG.test(tag) && !out.includes(tag)) out.push(tag);
    if (out.length === 10) break;
  }
  return out;
}

/** Checks ffprobe JSON (-show_format -show_streams): an MP4 with a video stream, longer than 0 and at most 90 seconds. */
export function checkVideoProbe(probe: unknown): { ok: true; durationSeconds: number } | { ok: false; error: string } {
  const p = probe as { format?: { format_name?: string; duration?: string }; streams?: { codec_type?: string }[] } | null;
  if (!p?.format?.format_name?.split(",").includes("mp4")) return { ok: false, error: "Upload an MP4 video." };
  if (!p.streams?.some((s) => s.codec_type === "video")) return { ok: false, error: "The file has no video picture." };
  const duration = Number(p.format.duration);
  if (!(duration > 0)) return { ok: false, error: "The video length could not be read." };
  if (duration > REEL_MAX_SECONDS) return { ok: false, error: `Reels can be at most ${REEL_MAX_SECONDS} seconds long.` };
  return { ok: true, durationSeconds: Math.ceil(duration) };
}
