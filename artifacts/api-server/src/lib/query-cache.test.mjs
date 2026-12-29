import test from "node:test";
import assert from "node:assert/strict";
import { cached, decode, encode, invalidateCache } from "./query-cache.ts";

test("cached rows keep their Date columns and everything else as JSON", () => {
  const row = { post: { id: "p1", createdAt: new Date("2026-12-01T10:00:00.123Z"), tags: ["a"] }, reading: null, closeDate: "2026-12-31" };
  const back = decode(encode({ rows: [row], total: 1 }));
  assert.deepEqual(back, { rows: [row], total: 1 });
  assert.ok(back.rows[0].post.createdAt instanceof Date);
  assert.equal(decode(encode(null)), null);
});

test("without Redis every read goes to the loader", async () => {
  delete process.env.REDIS_URL;
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await cached("t", ["k"], 60, load), 1);
  assert.equal(await cached("t", ["k"], 60, load), 2);
  await invalidateCache("t");
});
