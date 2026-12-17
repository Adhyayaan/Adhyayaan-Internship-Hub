import { createPrivateKey, createSign, type KeyObject } from "node:crypto";

/**
 * Short-lived CloudFront links for stored files. Configure with:
 *   CDN_URL (https://cdn.example.com), CLOUDFRONT_KEY_PAIR_ID (the CloudFront public key's ID) and
 *   CLOUDFRONT_PRIVATE_KEY (the matching PEM private key, base64-encoded).
 * The distribution serves only signed links, so the API's access checks still decide who gets a file.
 */
const HOUR = 3600;
let loaded: { value: string; key: KeyObject } | undefined;

function privateKey() {
  const value = process.env.CLOUDFRONT_PRIVATE_KEY!;
  if (loaded?.value !== value) {
    const pem = value.includes("BEGIN") ? value.replace(/\\n/g, "\n") : Buffer.from(value, "base64").toString("utf8");
    loaded = { value, key: createPrivateKey(pem) };
  }
  return loaded.key;
}

export const cdnConfigured = () => !!(process.env.CDN_URL && process.env.CLOUDFRONT_KEY_PAIR_ID && process.env.CLOUDFRONT_PRIVATE_KEY);

// Captions load into <track>, which needs CORS from another origin, and SVGs need the API's sandbox header,
// so both keep streaming through the API. They are small.
export const servedFromCdn = (contentType: string) => cdnConfigured() && !/^(text\/vtt|image\/svg\+xml)\b/i.test(contentType);

/**
 * A CloudFront link for one stored object. It expires on an hour boundary 2 to 3 hours away and stays the same
 * for a whole hour, so browsers reuse it; a redirect cached for up to an hour still leads to a link with an hour left.
 */
export function signedCdnUrl(storageKey: string, now = Date.now()) {
  const url = `${process.env.CDN_URL!.replace(/\/+$/, "")}/${storageKey.split("/").map(encodeURIComponent).join("/")}`;
  const expires = (Math.floor(now / 1000 / HOUR) + 3) * HOUR;
  const policy = JSON.stringify({ Statement: [{ Resource: url, Condition: { DateLessThan: { "AWS:EpochTime": expires } } }] });
  const signature = createSign("RSA-SHA1").update(policy).sign(privateKey(), "base64");
  const safe = signature.replace(/\+/g, "-").replace(/=/g, "_").replace(/\//g, "~");
  return `${url}?Expires=${expires}&Signature=${safe}&Key-Pair-Id=${encodeURIComponent(process.env.CLOUDFRONT_KEY_PAIR_ID!)}`;
}
