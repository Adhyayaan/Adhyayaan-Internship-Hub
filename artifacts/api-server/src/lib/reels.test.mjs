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
