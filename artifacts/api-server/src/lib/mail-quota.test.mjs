import test from "node:test";
import assert from "node:assert/strict";
import { createMailQuota, mailDailyLimit } from "./mail-quota.ts";

test("welcome emails stop early so account emails keep headroom, and the count resets each UTC day", () => {
  const allow = createMailQuota(10);
  const day1 = new Date("2026-12-09T10:00:00Z");
  for (let i = 0; i < 8; i++) assert.equal(allow("welcome", day1), true);
  assert.equal(allow("welcome", day1), false);
  assert.equal(allow("account", day1), true);
  assert.equal(allow("account", day1), true);
  assert.equal(allow("account", day1), false);
  assert.equal(allow("welcome", new Date("2026-12-10T00:00:01Z")), true);
});

test("the daily limit defaults to the Resend free tier and ignores bad values", () => {
  assert.equal(mailDailyLimit({}), 100);
  assert.equal(mailDailyLimit({ MAIL_DAILY_LIMIT: "500" }), 500);
  assert.equal(mailDailyLimit({ MAIL_DAILY_LIMIT: "0" }), 100);
  assert.equal(mailDailyLimit({ MAIL_DAILY_LIMIT: "abc" }), 100);
});

test("weekly digests stop at half the budget, leaving room for welcome and account emails", () => {
  const allow = createMailQuota(10);
  const day = new Date("2026-12-14T03:00:00Z");
  for (let i = 0; i < 5; i++) assert.equal(allow("digest", day), true);
  assert.equal(allow("digest", day), false);
  for (let i = 0; i < 3; i++) assert.equal(allow("welcome", day), true);
  assert.equal(allow("welcome", day), false);
  assert.equal(allow("account", day), true);
  assert.equal(allow("account", day), true);
  assert.equal(allow("account", day), false);
});

test("signup codes stop at their share, so made-up addresses cannot spend the password-reset budget", () => {
  const allow = createMailQuota(10);
  const day = new Date("2026-12-29T05:00:00Z");
  for (let i = 0; i < 6; i++) assert.equal(allow("signup", day), true);
  assert.equal(allow("signup", day), false);
  for (let i = 0; i < 4; i++) assert.equal(allow("account", day), true);
  assert.equal(allow("account", day), false);
});
