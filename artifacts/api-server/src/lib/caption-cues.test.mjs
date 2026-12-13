import assert from "node:assert/strict";
import test from "node:test";
import { captionCues } from "./caption-cues.ts";

test("cues cover the whole narration, in proportion to their length", () => {
  const cues = captionCues("One two. Three four five six.", 10);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].start, 0);
  assert.equal(cues[1].end, 10);
  assert.equal(cues[0].end, cues[1].start);
  const share = "One two.".length / ("One two.".length + "Three four five six.".length);
  assert.ok(Math.abs(cues[0].end - 10 * share) < 0.01);
  assert.deepEqual(cues.map((c) => c.text), ["One two.", "Three four five six."]);
  assert.deepEqual(cues.map((c) => c.sentence), [0, 1]);
});

test("long sentences break on words into lines of at most 42 characters", () => {
  const cues = captionCues("This sentence is long enough that it has to be broken into more than one caption line.", 6);
  assert.ok(cues.length > 1);
  assert.ok(cues.every((c) => c.sentence === 0));
  for (const cue of cues) assert.ok(cue.text.length <= 42, cue.text);
  assert.equal(cues.map((c) => c.text).join(" "), "This sentence is long enough that it has to be broken into more than one caption line.");
});

test("Hindi and Bengali sentences end at the danda", () => {
  assert.deepEqual(captionCues("गलती होना ठीक है। उसे ठीक कीजिए।", 4).map((c) => c.text), ["गलती होना ठीक है।", "उसे ठीक कीजिए।"]);
  assert.deepEqual(captionCues("একটু এগোও। আবার চেষ্টা করো?", 4).map((c) => c.text), ["একটু এগোও।", "আবার চেষ্টা করো?"]);
});

test("a sentence split over lines gets lines of similar length, not a short leftover", () => {
  const cues = captionCues("Tell them they can say no, and they can stop at any time.", 4);
  assert.equal(cues.length, 2);
  for (const cue of cues) assert.ok(cue.text.length >= 20, cue.text);
});
