import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

process.env.STORAGE_PROVIDER = "local";
process.env.LOCAL_STORAGE_ROOT = mkdtempSync(join(tmpdir(), "content-assets-test-"));
delete process.env.S3_BUCKET;
// content-assets.ts imports siblings without ".ts"; register the resolver so the plain CI command can load it.
await import("../../test/ts-resolve.mjs");
const { putContentBytes, contentAssetStored, deleteContentObject } = await import("./content-assets.ts");

test("bytes are stored under their hash, and deleting twice is fine", async () => {
  const stored = await putContentBytes("mp4", Buffer.from("abc"), "video/mp4");
  const sha = createHash("sha256").update("abc").digest("hex");
  assert.equal(stored.storageKey, `content/${sha}.mp4`);
  assert.equal(stored.size, 3);
  assert.equal(stored.sha256, sha);
  assert.equal(await contentAssetStored(stored.storageKey), true);
  await deleteContentObject(stored.storageKey);
  assert.equal(await contentAssetStored(stored.storageKey), false);
  await deleteContentObject(stored.storageKey);
});
