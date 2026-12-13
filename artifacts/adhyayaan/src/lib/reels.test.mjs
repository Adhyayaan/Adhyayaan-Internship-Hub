import assert from "node:assert/strict";
import test from "node:test";
import { REEL_LANGUAGES, formatReelDuration, hashtagText, reelLanguageLabel } from "./reels.ts";

test("reel durations read as minutes and seconds", () => {
  assert.equal(formatReelDuration(32), "0:32");
  assert.equal(formatReelDuration(75), "1:15");
  assert.equal(formatReelDuration(9), "0:09");
  assert.equal(formatReelDuration(null), "");
});

test("hashtags are shown with #", () => {
  assert.equal(hashtagText(["a", "b"]), "#a #b");
  assert.equal(hashtagText([]), "");
});

test("language chips and labels", () => {
  assert.deepEqual(REEL_LANGUAGES, [{ code: "all", label: "All" }, { code: "en", label: "English" }, { code: "hi", label: "हिन्दी" }, { code: "bn", label: "বাংলা" }]);
  assert.equal(reelLanguageLabel("bn"), "বাংলা");
  assert.equal(reelLanguageLabel("fr"), "fr");
});
