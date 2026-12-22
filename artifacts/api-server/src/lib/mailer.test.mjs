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

test("with EXTERNAL_SIDE_EFFECTS=off nothing reaches Resend: the email is written to LOCAL_MAIL_DIR", async () => {
  const { mkdtempSync, readdirSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "mail-"));
  const calls = stubFetch(200, { id: "e1" });
  process.env.EXTERNAL_SIDE_EFFECTS = "off";
  process.env.LOCAL_MAIL_DIR = dir;
  try {
    assert.equal(await sendMail(message, "account", "k-local"), true);
  } finally {
    delete process.env.EXTERNAL_SIDE_EFFECTS;
    delete process.env.LOCAL_MAIL_DIR;
  }
  assert.equal(calls.length, 0);
  const [file] = readdirSync(dir);
  assert.equal(JSON.parse(readFileSync(join(dir, file), "utf8")).to, "learner@example.com");
});

test("LOCAL_EMAIL=resend sends through Resend even with external side effects off", async () => {
  const calls = stubFetch(200, { id: "e2" });
  Object.assign(process.env, { EXTERNAL_SIDE_EFFECTS: "off", LOCAL_EMAIL: "resend" });
  try {
    assert.equal(await sendMail(message, "account", "k-resend"), true);
  } finally {
    delete process.env.EXTERNAL_SIDE_EFFECTS;
    delete process.env.LOCAL_EMAIL;
  }
  assert.equal(calls.length, 1);
});
