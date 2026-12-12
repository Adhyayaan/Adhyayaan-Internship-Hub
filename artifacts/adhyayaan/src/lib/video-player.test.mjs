import assert from "node:assert/strict";
import test from "node:test";
import { bufferedEnd, clock, nextSpeed } from "./video-player.ts";

test("clock reads minutes and seconds, and hours past an hour", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(65.9), "1:05");
  assert.equal(clock(212.4), "3:32");
  assert.equal(clock(3725), "1:02:05");
  assert.equal(clock(NaN), "0:00");
  assert.equal(clock(Infinity), "0:00");
});

test("the speed button cycles 1, 1.25, 1.5, 0.75 and back", () => {
  assert.deepEqual([1, 1.25, 1.5, 0.75].map(nextSpeed), [1.25, 1.5, 0.75, 1]);
  assert.equal(nextSpeed(2), 1);
});

test("buffered end is the loaded stretch around the playhead", () => {
  const ranges = { length: 2, start: (i) => [0, 100][i], end: (i) => [40, 130][i] };
  assert.equal(bufferedEnd(ranges, 10), 40);
  assert.equal(bufferedEnd(ranges, 110), 130);
  assert.equal(bufferedEnd(ranges, 60), 0);
});
