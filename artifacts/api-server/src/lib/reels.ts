import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { and, eq, isNull, or } from "drizzle-orm";
import { contentAssets, db, reels } from "@workspace/db";
import { deleteContentObject, putContentBytes } from "./content-assets";
import { checkVideoProbe } from "./reel-rules";

const exec = promisify(execFile);

async function withTempVideo<T>(bytes: Buffer, use: (file: string, dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "adhyayaan-reel-"));
  try {
    const file = join(dir, "video.mp4");
    await writeFile(file, bytes);
    return await use(file, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** ffprobe's JSON for the bytes, or null when ffprobe cannot read them. */
export function probeVideo(bytes: Buffer): Promise<unknown> {
  return withTempVideo(bytes, async (file) => {
    try {
      const { stdout } = await exec("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", file], { timeout: 30_000 });
      return JSON.parse(stdout);
    } catch {
      return null;
    }
  });
}

/** A 540 px wide JPEG still from 1 second in (or halfway through a shorter video). */
export function makePoster(bytes: Buffer, durationSeconds: number): Promise<Buffer> {
  return withTempVideo(bytes, async (file, dir) => {
    const out = join(dir, "poster.jpg");
    const at = Math.min(1, durationSeconds / 2).toFixed(2);
    await exec("ffmpeg", ["-v", "error", "-ss", at, "-i", file, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", "-y", out], { timeout: 60_000 });
    return readFile(out);
  });
}

export type AttachResult = "attached" | "exists" | "not-found" | { error: string };

/** Stores a pending reel's video and poster. Never replaces a video that is already there. */
export async function attachReelVideo(reelId: string, bytes: Buffer, onPosterError?: (error: unknown) => void): Promise<AttachResult> {
  const [reel] = await db.select({ storageKey: reels.storageKey }).from(reels).where(eq(reels.id, reelId)).limit(1);
  if (!reel) return "not-found";
  if (reel.storageKey) return "exists";
  const checked = checkVideoProbe(await probeVideo(bytes));
  if (!checked.ok) return { error: checked.error };
  const video = await putContentBytes("mp4", bytes, "video/mp4");
  let posterKey: string | null = null;
  try {
    posterKey = (await putContentBytes("jpg", await makePoster(bytes, checked.durationSeconds), "image/jpeg")).storageKey;
  } catch (error) {
    onPosterError?.(error); // A reel without a poster still plays.
  }
  const updated = await db.update(reels)
    .set({ ...video, durationSeconds: checked.durationSeconds, posterKey })
    .where(and(eq(reels.id, reelId), isNull(reels.storageKey)))
    .returning({ id: reels.id });
  return updated.length ? "attached" : "exists";
}

/** Deletes the reel, then its stored bytes unless another reel or a lesson asset uses the same file. Returns false when there was no such reel. */
export async function deleteReel(reelId: string, onCleanupError?: (error: unknown) => void): Promise<boolean> {
  const [gone] = await db.delete(reels).where(eq(reels.id, reelId)).returning({ storageKey: reels.storageKey, posterKey: reels.posterKey });
  if (!gone) return false;
  for (const key of [gone.storageKey, gone.posterKey]) {
    if (!key) continue;
    try {
      const [shared] = await db.select({ id: reels.id }).from(reels).where(or(eq(reels.storageKey, key), eq(reels.posterKey, key))).limit(1);
      const [lesson] = shared ? [] : await db.select({ name: contentAssets.name }).from(contentAssets).where(eq(contentAssets.storageKey, key)).limit(1);
      if (!shared && !lesson) await deleteContentObject(key);
    } catch (error) {
      onCleanupError?.(error); // The reel is gone; leftover bytes only cost storage.
    }
  }
  return true;
}
