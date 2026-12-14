import assert from "node:assert/strict";
import test from "node:test";
import { checkVideoProbe, cleanReelComment, normaliseHashtags } from "./reel-rules.ts";

test("comments are trimmed, keep at most one blank line, and are 1 to 500 characters", () => {
  assert.deepEqual(cleanReelComment("  Great tip!  "), { ok: true, body: "Great tip!" });
  assert.deepEqual(cleanReelComment("Line one   \r\n\r\n\r\n\r\nLine two"), { ok: true, body: "Line one\n\nLine two" });
  assert.deepEqual(cleanReelComment("খুব ভালো"), { ok: true, body: "খুব ভালো" });
  assert.equal(cleanReelComment("   \n  ").ok, false);
  assert.equal(cleanReelComment("a".repeat(500)).ok, true);
  assert.equal(cleanReelComment("a".repeat(501)).ok, false);
});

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

test("the seed reel manifest: 8 English, 6 Hindi, 6 Bengali, each valid as uploaded", async () => {
  const { readFile } = await import("node:fs/promises");
  const { CreateSuperadminReelBody } = await import("../../../../lib/api-zod/src/generated/api.ts");
  const manifest = JSON.parse(await readFile(new URL("../content-seed/reels/reels.json", import.meta.url), "utf8"));
  assert.equal(manifest.length, 20);
  const count = (code) => manifest.filter((r) => r.language === code).length;
  assert.deepEqual([count("en"), count("hi"), count("bn")], [8, 6, 6]);
  assert.equal(new Set(manifest.map((r) => r.slug)).size, 20);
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

test("every seed reel has scene data that points at sentences its script has", async () => {
  const { readFile } = await import("node:fs/promises");
  const { captionCues } = await import("./caption-cues.ts");
  const manifest = JSON.parse(await readFile(new URL("../content-seed/reels/reels.json", import.meta.url), "utf8"));
  const scenes = JSON.parse(await readFile(new URL("../content-seed/reels/compositions/beats.json", import.meta.url), "utf8"));
  for (const reel of manifest) {
    const scene = scenes[reel.slug];
    assert.ok(scene, `${reel.slug}: no scene data`);
    const sentences = captionCues(reel.transcript, 30).at(-1).sentence + 1;
    const refs = Array.isArray(scene) ? scene.map((b) => b.sentence)
      : scene.style === "myth" ? scene.rounds.flatMap((r) => [r.sentence, r.factSentence])
      : scene.style === "quiz" ? [scene.askSentence, ...scene.optionSentences, scene.revealSentence, scene.takeaway.sentence]
      : scene.style === "chat" ? [...scene.messages.map((m) => m.sentence), scene.lesson.sentence]
      : scene.style === "steps" ? scene.steps.map((s) => s.sentence)
      : scene.style === "kinetic" ? [0] : null;
    assert.ok(refs, `${reel.slug}: unknown style ${scene.style}`);
    for (const [i, ref] of refs.entries()) {
      assert.ok(Number.isInteger(ref) && ref >= 0 && ref < sentences, `${reel.slug}: sentence ${ref} (script has ${sentences})`);
      if (i > 0) assert.ok(ref >= refs[i - 1], `${reel.slug}: scenes out of order`);
    }
    if (scene.style === "quiz") assert.ok(scene.options.length === scene.optionSentences.length && scene.options[scene.answer], reel.slug);
  }
});
