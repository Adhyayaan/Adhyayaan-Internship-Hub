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

test("the JobHunt digest escapes notice titles, caps the list, and says how to stop it", async () => {
  const { jobhuntDigestEmail } = await import("./password-reset.ts");
  const items = Array.from({ length: 10 }, (_, i) => ({ postId: `p${i}`, title: i === 0 ? "<b>Clerk</b> & Typist" : `Post ${i}`, kind: i % 2 ? "opens" : "closes", day: "2026-12-16" }));
  const mail = jobhuntDigestEmail("Mitra Roy", items, "https://app.example.in");
  assert.equal(mail.subject, "JobHunt this week: 10 notices to watch");
  assert.ok(mail.html.includes("&lt;b&gt;Clerk&lt;/b&gt; &amp; Typist") && !mail.html.includes("<b>Clerk</b>"));
  assert.ok(mail.html.includes("Dates to watch") && !mail.html.includes("Your first steps"));
  assert.ok(mail.text.includes("8. Post 7") && !mail.text.includes("Post 8:") && mail.text.includes("And 2 more in JobHunt"));
  assert.ok(mail.text.includes("Applications close Wednesday, 16 Dec."));
  assert.ok(mail.html.includes('href="https://app.example.in/jobhunt/saved"'));
  assert.ok(mail.text.includes("turned on “Weekly email”") && !mail.text.includes("Remind me about deadlines") && mail.text.includes("Turn it off there"));
  assert.equal(jobhuntDigestEmail("A", items.slice(0, 1), "https://x.in").subject, "JobHunt this week: 1 notice to watch");
});

test("the guide-notes digest lists unread notes, escapes them, caps the list and says how to stop it", async () => {
  const { logbookNotesDigestEmail } = await import("./password-reset.ts");
  const notes = Array.from({ length: 9 }, (_, i) => ({ title: i === 0 ? "<b>Anita</b> left a note on your logbook" : `Note ${i}`, body: "Community Survey · 3 Dec entry: “Add the sample size.”" }));
  const mail = logbookNotesDigestEmail("Riya Das", notes, "https://app.example.in");
  assert.equal(mail.subject, "You have 9 unread notes from your guide");
  assert.ok(mail.html.includes("&lt;b&gt;Anita&lt;/b&gt;") && !mail.html.includes("<b>Anita</b>"));
  assert.ok(mail.text.includes("Unread notes") && mail.text.includes("8. Note 7") && !mail.text.includes("Note 8:") && mail.text.includes("And 1 more in your logbook"));
  assert.ok(mail.html.includes('href="https://app.example.in/logbook"'));
  assert.ok(mail.text.includes("turned on “Email me unread guide notes”") && mail.text.includes("Turn it off there"));
  assert.equal(logbookNotesDigestEmail("A", notes.slice(0, 1), "https://x.in").subject, "You have 1 unread note from your guide");
});
