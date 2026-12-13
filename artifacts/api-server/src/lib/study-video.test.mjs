import assert from "node:assert/strict";
import test from "node:test";
import { studyVideo } from "./study-video.ts";

const video = {
  type: "video", heading: "Lesson", videoUrl: "/api/study-media/books/example", captionsUrl: "/api/example.vtt",
  storyboard: ["Shot 1"], transcript: "Script", slotId: "draft", onScreenText: ["Title"], durationMinutes: 3,
};

test("student videos include playback and captions without production notes", () => {
  const { type, heading, videoUrl, captionsUrl } = video;
  assert.deepEqual(studyVideo(video, "student"), { type, heading, videoUrl, captionsUrl });
  assert.deepEqual(studyVideo(video, "editor"), video);
});

test("unavailable videos preserve their position and keep scripts in the editor", () => {
  for (const videoUrl of [undefined, "file:///draft.mp4"]) {
    const draft = { ...video, videoUrl };
    assert.deepEqual(studyVideo(draft, "student"), { type: "video" });
    assert.equal(studyVideo(draft, "editor").transcript, video.transcript);
    assert.equal(studyVideo(draft, "editor").videoUrl, undefined);
  }
});
