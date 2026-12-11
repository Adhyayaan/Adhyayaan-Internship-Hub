import test from "node:test";
import assert from "node:assert/strict";
import { CODES_PER_WINDOW, CODE_WINDOW_MS, RESEND_COOLDOWN_MS, hashSignupCode, newSignupCode, nextCodeSend, signupCodeMatches } from "./signup-code.ts";

test("codes are six digits and match only their own address", () => {
  for (let i = 0; i < 50; i++) assert.match(newSignupCode(), /^\d{6}$/);
  const hash = hashSignupCode("a@x.in", "012345");
  assert.equal(signupCodeMatches("a@x.in", "012345", hash), true);
  assert.equal(signupCodeMatches("a@x.in", "012346", hash), false);
  assert.equal(signupCodeMatches("b@x.in", "012345", hash), false);
  assert.equal(signupCodeMatches("a@x.in", "012345", "short"), false);
});

test("sending respects the cooldown and the per-window cap", () => {
  const t0 = new Date("2026-12-11T10:00:00Z");
  const at = (ms) => new Date(t0.getTime() + ms);
  assert.deepEqual(nextCodeSend(undefined, t0), { ok: true, sendCount: 1, windowStartedAt: t0 });

  const justSent = { sendCount: 1, windowStartedAt: t0, lastSentAt: t0 };
  assert.deepEqual(nextCodeSend(justSent, at(20_000)), { ok: false, retryAfterSeconds: 40 });
  assert.deepEqual(nextCodeSend(justSent, at(RESEND_COOLDOWN_MS)), { ok: true, sendCount: 2, windowStartedAt: t0 });

  const capped = { sendCount: CODES_PER_WINDOW, windowStartedAt: t0, lastSentAt: at(10 * 60_000) };
  assert.deepEqual(nextCodeSend(capped, at(20 * 60_000)), { ok: false, retryAfterSeconds: 40 * 60 });
  const fresh = at(CODE_WINDOW_MS);
  assert.deepEqual(nextCodeSend(capped, fresh), { ok: true, sendCount: 1, windowStartedAt: fresh });
});
