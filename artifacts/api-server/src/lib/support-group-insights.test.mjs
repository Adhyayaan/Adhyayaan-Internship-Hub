import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITY_DAYS, activityByDay, countFiles, fileKind, recentSenders } from "./support-group-insights.ts";

test("files are shelved by content type", () => {
  assert.equal(fileKind("application/pdf"), "documents");
  assert.equal(fileKind("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "documents");
  assert.equal(fileKind("text/csv"), "datasets");
  assert.equal(fileKind("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), "datasets");
  assert.equal(fileKind("image/png"), "images");
  assert.equal(fileKind("audio/webm;codecs=opus"), "audio");
  assert.deepEqual(countFiles(["application/pdf", "text/csv", "image/jpeg", "text/plain"]), { documents: 2, datasets: 1, images: 1, audio: 0 });
});

test("activity is laid out oldest first, and older days count towards the previous period", () => {
  const { activity, previousActivityTotal } = activityByDay([
    { age: 0, total: 3 }, { age: 13, total: 2 }, { age: 14, total: 5 }, { age: 27, total: 1 }, { age: 28, total: 9 },
  ]);
  assert.equal(activity.length, ACTIVITY_DAYS);
  assert.equal(activity[ACTIVITY_DAYS - 1], 3);
  assert.equal(activity[0], 2);
  assert.equal(previousActivityTotal, 6);
});

test("a quiet group has an empty activity line", () => {
  const { activity, previousActivityTotal } = activityByDay([]);
  assert.ok(activity.every((n) => n === 0));
  assert.equal(previousActivityTotal, 0);
});

test("recent senders are distinct and limited", () => {
  assert.deepEqual(recentSenders(["Riya", "Ankit", "Riya", "", "Sima", "Tara"]), ["Riya", "Ankit", "Sima"]);
});
