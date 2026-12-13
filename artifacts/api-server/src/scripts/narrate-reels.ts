/**
 * Narrates the seed reels (src/content-seed/reels/reels.json) with the platform's speech service and times their captions.
 *   pnpm --filter @workspace/scripts run reels:narrate        (needs SARVAM_API_KEY or OPENROUTER_API_KEY)
 * Writes generated-artifacts/reels/<slug>.wav and <slug>.cues.json (not in git). A reel whose WAV exists is skipped.
 */
import { execFile } from "node:child_process";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { captionCues } from "../lib/caption-cues";
import { narrate, type SpeechLang } from "../lib/speech-synth";

const exec = promisify(execFile);
const manifest = JSON.parse(await readFile(new URL("../content-seed/reels/reels.json", import.meta.url), "utf8")) as { slug: string; language: SpeechLang; transcript: string }[];
const outDir = fileURLToPath(new URL("../../../../generated-artifacts/reels/", import.meta.url));
await mkdir(outDir, { recursive: true });

const outOfRange: string[] = [];
for (const reel of manifest) {
  const wav = `${outDir}${reel.slug}.wav`;
  const exists = await access(wav).then(() => true, () => false);
  if (!exists) await writeFile(wav, await narrate(reel.transcript, reel.language));
  const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", wav]);
  const duration = Number(stdout.trim());
  await writeFile(`${outDir}${reel.slug}.cues.json`, JSON.stringify({ durationSeconds: duration, cues: captionCues(reel.transcript, duration) }, null, 2));
  console.log(`${reel.slug}: ${duration.toFixed(1)} s${exists ? " (kept)" : ""}`);
  if (!(duration >= 20 && duration <= 45)) outOfRange.push(`${reel.slug} (${duration.toFixed(1)} s)`);
}
if (outOfRange.length) throw new Error(`Narration must be 20 to 45 seconds: ${outOfRange.join(", ")}. Shorten or lengthen the script, delete its WAV and run again.`);
