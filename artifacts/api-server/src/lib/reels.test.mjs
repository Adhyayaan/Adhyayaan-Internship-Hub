import assert from "node:assert/strict";
import test from "node:test";
import { checkVideoProbe, normaliseHashtags } from "./reel-rules.ts";

test("hashtags lose their #, are lower-cased, deduplicated and checked", () => {
  assert.deepEqual(normaliseHashtags(["#Fieldwork", "fieldwork", " ethics ", "", "#মাঠকর্ম", "bad tag!"]), ["fieldwork", "ethics", "মাঠকর্ম"]);
  assert.deepEqual(normaliseHashtags(["#सीखना", "a".repeat(31), "ok_2"]), ["सीखना", "ok_2"]);
  assert.equal(normaliseHashtags(Array.from({ length: 12 }, (_, i) => `tag${i}`)).length, 10);
});

const mp4 = (duration, streams = [{ codec_type: "video" }], format_name = "mov,mp4,m4a,3gp,3g2,mj2") => ({ format: { format_name, duration }, streams });

test("only an MP4 with a video stream, up to 90 seconds, is accepted", () => {
  assert.deepEqual(checkVideoProbe(mp4("32.4")), { ok: true, durationSeconds: 33 });
  assert.deepEqual(checkVideoProbe(mp4("90")), { ok: true, durationSeconds: 90 });
  assert.equal(checkVideoProbe(mp4("91")).ok, false);
  assert.equal(checkVideoProbe(mp4("0")).ok, false);
  assert.equal(checkVideoProbe(mp4("30", [{ codec_type: "video" }], "matroska,webm")).ok, false);
  assert.equal(checkVideoProbe(mp4("30", [{ codec_type: "audio" }])).ok, false);
  assert.equal(checkVideoProbe(null).ok, false);
  assert.equal(checkVideoProbe({}).ok, false);
});

test("the seed reel manifest: 4 English, 3 Hindi, 3 Bengali, each valid as uploaded", async () => {
  const { readFile } = await import("node:fs/promises");
  const { CreateSuperadminReelBody } = await import("../../../../lib/api-zod/src/generated/api.ts");
  const manifest = JSON.parse(await readFile(new URL("../content-seed/reels/reels.json", import.meta.url), "utf8"));
  assert.equal(manifest.length, 10);
  const count = (code) => manifest.filter((r) => r.language === code).length;
  assert.deepEqual([count("en"), count("hi"), count("bn")], [4, 3, 3]);
  assert.equal(new Set(manifest.map((r) => r.slug)).size, 10);
  for (const reel of manifest) {
    assert.match(reel.slug, /^(en|hi|bn)-[a-z0-9-]+$/);
    assert.ok(reel.slug.startsWith(`${reel.language}-`), reel.slug);
    assert.ok(CreateSuperadminReelBody.safeParse(reel).success, reel.slug);
    assert.deepEqual(normaliseHashtags(reel.hashtags), reel.hashtags, reel.slug);
    // A rough guide only: Bengali words run longer. The narration step checks the real 20 to 45 seconds.
    const words = reel.transcript.split(/\s+/).length;
    assert.ok(words >= 45 && words <= 110, `${reel.slug}: ${words} words`);
  }
});
