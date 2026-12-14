import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import test from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import { boundedRange, objectResponse, sendS3Object, singleRange } from "./s3-storage.ts";

test("a ranged S3 object becomes a 206 with its range headers", () => {
  const modified = new Date("2026-12-12T00:00:00Z");
  assert.deepEqual(objectResponse({ ContentRange: "bytes 0-9/100", ContentLength: 10, ETag: '"abc"', LastModified: modified }), {
    status: 206,
    headers: { "Accept-Ranges": "bytes", "Content-Length": "10", "Content-Range": "bytes 0-9/100", ETag: '"abc"', "Last-Modified": modified.toUTCString() },
  });
  assert.deepEqual(objectResponse({ ContentLength: 100 }), { status: 200, headers: { "Accept-Ranges": "bytes", "Content-Length": "100" } });
});

test("only one byte range is passed on to S3", () => {
  assert.equal(singleRange("bytes=0-"), "bytes=0-");
  assert.equal(singleRange("bytes=100-199"), "bytes=100-199");
  assert.equal(singleRange("bytes=-500"), "bytes=-500");
  assert.equal(singleRange("bytes=0-1,5-9"), undefined);
  assert.equal(singleRange("items=0-1"), undefined);
  assert.equal(singleRange(undefined), undefined);
});

test("an open-ended range gets one bounded slice; explicit ranges are left as asked", () => {
  assert.equal(boundedRange("bytes=0-", 100), "bytes=0-99");
  assert.equal(boundedRange("bytes=5000-", 100), "bytes=5000-5099");
  assert.equal(boundedRange("bytes=0-1"), "bytes=0-1");
  assert.equal(boundedRange("bytes=10-999999999"), "bytes=10-999999999");
  assert.equal(boundedRange("bytes=-500"), "bytes=-500");
  assert.equal(boundedRange("bytes=0-1,5-9"), undefined);
  assert.equal(boundedRange(undefined), undefined);
});

test("reel streaming forwards an open-ended range and sends the full requested span", async (t) => {
  const bytes = Buffer.alloc(5 * 1024 * 1024, 1);
  const send = t.mock.method(S3Client.prototype, "send", async () => ({
    Body: Readable.from([bytes]),
    ContentLength: bytes.length,
    ContentRange: `bytes 100-${bytes.length + 99}/${bytes.length + 100}`,
  }));
  let received = 0;
  const res = new Writable({
    write(chunk, _encoding, done) { received += chunk.length; done(); },
  });
  res.status = (code) => { assert.equal(code, 206); return res; };
  res.set = (headers) => { assert.equal(headers["Content-Length"], String(bytes.length)); return res; };
  res.type = () => res;
  const req = { get: (name) => name === "range" ? "bytes=100-" : undefined };

  await sendS3Object(req, res, "sample.mp4", "video/mp4", bytes.length + 100, { limitOpenEndedRange: false });
  assert.equal(send.mock.calls[0].arguments[0].input.Range, "bytes=100-");
  assert.equal(received, bytes.length);
});
