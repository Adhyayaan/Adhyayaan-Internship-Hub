import assert from "node:assert/strict";
import test from "node:test";
import { REEL_LANGUAGES, REEL_SPEEDS, formatCount, formatReelDuration, speedLabel, timeAgo, hashtagText, reelLanguageLabel, reelShareUrl, sharedReelId } from "./reels.ts";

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

test("a shared link opens Reels at that reel", () => {
  const url = reelShareUrl("https://adhyayaan.com", "a1b2-c3");
  assert.equal(url, "https://adhyayaan.com/reels?reel=a1b2-c3");
  assert.equal(sharedReelId(new URL(url).search), "a1b2-c3");
  assert.equal(sharedReelId(""), null);
  assert.equal(sharedReelId("?reel="), null);
});

test("counts read like social apps", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1000), "1K");
  assert.equal(formatCount(1250), "1.2K");
  assert.equal(formatCount(12_900), "12K");
  assert.equal(formatCount(1_500_000), "1.5M");
  assert.equal(formatCount(20_000), "20K");
  assert.equal(formatCount(520_000), "520K");
  assert.equal(formatCount(10_000_000), "10M");
});

test("comment times read as just now, minutes, hours, days, weeks, then a date", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const ago = (ms) => new Date(now - ms).toISOString();
  assert.equal(timeAgo(ago(20_000), now), "just now");
  assert.equal(timeAgo(ago(5 * 60_000), now), "5m");
  assert.equal(timeAgo(ago(3 * 3_600_000), now), "3h");
  assert.equal(timeAgo(ago(2 * 86_400_000), now), "2d");
  assert.equal(timeAgo(ago(15 * 86_400_000), now), "2w");
  assert.equal(timeAgo("2026-01-05T10:00:00Z", now), "5 Jan 2026");
  assert.equal(timeAgo("not a date", now), "");
});

test("speeds run from normal to 2x and read clearly", () => {
  assert.deepEqual([...REEL_SPEEDS], [1, 1.25, 1.5, 1.75, 2]);
  assert.deepEqual(REEL_SPEEDS.map(speedLabel), ["Normal", "1.25×", "1.5×", "1.75×", "2×"]);
});
