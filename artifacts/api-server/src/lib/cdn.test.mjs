import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { cdnConfigured, servedFromCdn, signedCdnUrl } from "./cdn.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });

function configure() {
  process.env.CDN_URL = "https://cdn.example.com/";
  process.env.CLOUDFRONT_KEY_PAIR_ID = "KTEST123";
  process.env.CLOUDFRONT_PRIVATE_KEY = Buffer.from(pem).toString("base64");
}

test("without CDN settings nothing is sent to the CDN", () => {
  delete process.env.CDN_URL;
  assert.equal(cdnConfigured(), false);
  assert.equal(servedFromCdn("video/mp4"), false);
});

test("captions and SVGs stay on the API; video and raster images go to the CDN", () => {
  configure();
  assert.equal(servedFromCdn("video/mp4"), true);
  assert.equal(servedFromCdn("image/webp"), true);
  assert.equal(servedFromCdn("text/vtt; charset=utf-8"), false);
  assert.equal(servedFromCdn("image/svg+xml"), false);
});

test("signed link verifies with the public key and expires 2 to 3 hours ahead on an hour boundary", () => {
  configure();
  const now = Date.UTC(2026, 11, 17, 10, 20);
  const link = new URL(signedCdnUrl("content/abc.mp4", now));
  assert.equal(`${link.origin}${link.pathname}`, "https://cdn.example.com/content/abc.mp4");
  const expires = Number(link.searchParams.get("Expires"));
  assert.equal(expires % 3600, 0);
  assert.ok(expires - now / 1000 >= 2 * 3600 && expires - now / 1000 <= 3 * 3600);
  assert.equal(link.searchParams.get("Key-Pair-Id"), "KTEST123");
  assert.equal(signedCdnUrl("content/abc.mp4", now + 30 * 60_000), signedCdnUrl("content/abc.mp4", now), "same link within the hour");

  const policy = JSON.stringify({ Statement: [{ Resource: "https://cdn.example.com/content/abc.mp4", Condition: { DateLessThan: { "AWS:EpochTime": expires } } }] });
  const sig = link.searchParams.get("Signature").replace(/-/g, "+").replace(/_/g, "=").replace(/~/g, "/");
  assert.ok(createVerify("RSA-SHA1").update(policy).verify(publicKey, sig, "base64"));
});

test("a raw PEM with escaped newlines also works", () => {
  configure();
  process.env.CLOUDFRONT_PRIVATE_KEY = pem.replace(/\n/g, "\\n");
  assert.match(signedCdnUrl("content/x.webp"), /Signature=[A-Za-z0-9~_-]+&/);
});
