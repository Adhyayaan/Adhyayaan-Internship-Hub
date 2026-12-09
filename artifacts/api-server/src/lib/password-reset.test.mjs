import test from "node:test";
import assert from "node:assert/strict";
import { appOrigin, hashResetToken, isWellFormedResetToken, maskEmail, newResetToken, passwordChangedEmail, resetEmail, resetLink } from "./password-reset.ts";

test("tokens are random, 43 characters, and only their hash is kept", () => {
  const a = newResetToken(); const b = newResetToken();
  assert.notEqual(a.token, b.token);
  assert.equal(isWellFormedResetToken(a.token), true);
  assert.equal(a.tokenHash, hashResetToken(a.token));
  assert.ok(!a.tokenHash.includes(a.token));
  assert.equal(isWellFormedResetToken("short"), false);
  assert.equal(isWellFormedResetToken(`${a.token}'--`), false);
});

test("reset links come from the configured origin, never the request, and keep the token out of the path", () => {
  assert.equal(appOrigin({ PUBLIC_APP_ORIGIN: "https://app.example.in/", NODE_ENV: "production" }), "https://app.example.in");
  assert.equal(appOrigin({ NODE_ENV: "production" }), null);
  assert.equal(appOrigin({ PUBLIC_APP_ORIGIN: "http://app.example.in", NODE_ENV: "production" }), null);
  assert.equal(appOrigin({ NODE_ENV: "development" }), "http://localhost:5173");
  assert.equal(resetLink("https://app.example.in", "abc"), "https://app.example.in/reset-password#token=abc");
});

test("emails are masked and messages escape names", () => {
  assert.equal(maskEmail("priya.sen@gmail.com"), "pr•••••••@gmail.com");
  assert.equal(maskEmail("a@b.in"), "a•••@b.in");
  const mail = resetEmail("<b>Ravi</b> Das", "https://app.example.in/reset-password#token=x");
  assert.ok(mail.html.includes("&lt;b&gt;Ravi&lt;/b&gt;"));
  assert.ok(mail.html.includes('src="https://app.example.in/adhyayaan-logo.png"'));
  assert.ok(mail.html.includes('href="https://app.example.in/reset-password#token=x"'));
  assert.ok(mail.text.includes("https://app.example.in/reset-password#token=x"));
  const notice = passwordChangedEmail("Ravi Das", "https://app.example.in/forgot-password");
  assert.ok(notice.html.includes('src="https://app.example.in/adhyayaan-logo.png"'));
  assert.ok(notice.html.includes('href="https://app.example.in/forgot-password"'));
});

test("the welcome email links to the app and escapes the name", async () => {
  const { welcomeEmail } = await import("./password-reset.ts");
  const mail = welcomeEmail("<i>Mitra</i> Roy", "https://app.example.in/");
  assert.ok(mail.html.includes("&lt;i&gt;Mitra&lt;/i&gt;"));
  assert.ok(mail.html.includes('href="https://app.example.in/"'));
  assert.ok(mail.html.includes("Your first steps") && mail.text.includes("1. Take the learning assessment"));
  assert.ok(mail.text.includes("https://app.example.in/"));
  assert.ok(resetEmail("A", "https://x.in/r").html.includes(">Account security</span>") && !resetEmail("A", "https://x.in/r").html.includes("Your first steps"));
});
