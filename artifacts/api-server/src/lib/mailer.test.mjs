import "../../test/ts-resolve.mjs";
import test from "node:test";
import assert from "node:assert/strict";

process.env.RESEND_API_KEY = "test-key";
process.env.MAIL_FROM = "Adhyayaan <test@example.com>";
const { sendMail, setMailQuota } = await import("./mailer.ts");
setMailQuota(async () => true);
const message = { to: "learner@example.com", subject: "S", text: "t", html: "<p>t</p>" };

function stubFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); };
  return calls;
}

test("an idempotency key is sent as Resend's Idempotency-Key header, and only when given", async () => {
  const calls = stubFetch(200, { id: "e1" });
  assert.equal(await sendMail(message, "digest", "jobhunt-digest/u1/2026-12-14"), true);
  assert.equal(calls[0].init.headers["Idempotency-Key"], "jobhunt-digest/u1/2026-12-14");
  assert.equal(await sendMail(message), true);
  assert.equal("Idempotency-Key" in calls[1].init.headers, false);
});

test("a key Resend already accepted with another body counts as sent; a key still in flight or a server error does not", async () => {
  stubFetch(409, { name: "invalid_idempotent_request" });
  assert.equal(await sendMail(message, "digest", "k1"), true);
  assert.equal(await sendMail(message), false); // without a key the same 409 proves nothing
  stubFetch(409, { name: "concurrent_idempotent_requests" });
  assert.equal(await sendMail(message, "digest", "k1"), false);
  stubFetch(500, { name: "internal_server_error" });
  assert.equal(await sendMail(message, "digest", "k1"), false);
});
