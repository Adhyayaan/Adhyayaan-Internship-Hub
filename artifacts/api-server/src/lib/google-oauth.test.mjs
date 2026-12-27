import test from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET = "test-session-secret-for-google-oauth";
const {
  safeNextPath, encryptSecret, decryptSecret, createOAuthState, sealOAuthState, openOAuthState, stateMatches,
  grantedScopes, hasCalendarScope, GOOGLE_CALENDAR_SCOPE, googleAuthorizationUrl, validMobileNonce, exchangeNativeGoogleCode, GoogleCodeRejectedError,
} = await import("./google-oauth.ts");

test("only same-site relative paths are allowed after sign-in", () => {
  assert.equal(safeNextPath("/mentorship/abc?x=1"), "/mentorship/abc?x=1");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null, 42, "/a\nb"]) {
    assert.equal(safeNextPath(bad), "/", String(bad));
  }
});

test("tokens are encrypted, round-trip, and tampering is detected", () => {
  const sealed = encryptSecret("refresh-token-value");
  assert.notEqual(sealed, "refresh-token-value");
  assert.ok(!sealed.includes("refresh"));
  assert.equal(decryptSecret(sealed), "refresh-token-value");
  assert.notEqual(encryptSecret("same"), encryptSecret("same"), "a fresh IV each time");
  const parts = sealed.split(".");
  parts[2] = Buffer.from("x" + Buffer.from(parts[2], "base64url").toString("utf8")).toString("base64url");
  assert.equal(decryptSecret(parts.join(".")), null);
  assert.equal(decryptSecret("not-a-sealed-value"), null);
});

test("sign-in state survives the round trip and expires", () => {
  const state = createOAuthState("//evil.example", "signin");
  assert.equal(state.next, "/", "unsafe next is replaced");
  const opened = openOAuthState(sealOAuthState(state));
  assert.deepEqual(opened, state);
  assert.ok(stateMatches(state.state, state.state));
  assert.ok(!stateMatches(state.state, state.state + "x"));
  assert.ok(!stateMatches(state.state, undefined));
  assert.equal(openOAuthState(sealOAuthState({ ...state, expiresAt: Date.now() - 1 })), null);
  assert.equal(openOAuthState(sealOAuthState({ ...state, intent: "admin" })), null);
  assert.equal(openOAuthState("garbage"), null);
});

test("granted scopes merge, and the Calendar scope is recognised", () => {
  const merged = grantedScopes({ access_token: "a", scope: `openid ${GOOGLE_CALENDAR_SCOPE}` }, "email openid");
  assert.equal(merged, ["email", GOOGLE_CALENDAR_SCOPE, "openid"].sort().join(" "));
  assert.ok(hasCalendarScope(merged));
  assert.ok(!hasCalendarScope("openid email profile"));
});

test("authorization URL uses PKCE and asks for Calendar only for the calendar step", () => {
  process.env.GOOGLE_CLIENT_ID = "client-id";
  process.env.GOOGLE_CLIENT_SECRET = "client-secret";
  process.env.GOOGLE_REDIRECT_URI = "https://app.example/api/auth/google/callback";
  const req = { protocol: "https", get: () => "app.example" };
  const signin = new URL(googleAuthorizationUrl(req, createOAuthState("/", "signin")));
  assert.equal(signin.searchParams.get("code_challenge_method"), "S256");
  assert.equal(signin.searchParams.get("redirect_uri"), "https://app.example/api/auth/google/callback");
  assert.ok(!signin.searchParams.get("scope").includes("calendar"));
  const calendar = new URL(googleAuthorizationUrl(req, createOAuthState("/", "calendar"), { loginHint: "guide@example.in" }));
  assert.ok(calendar.searchParams.get("scope").includes(GOOGLE_CALENDAR_SCOPE));
  assert.equal(calendar.searchParams.get("access_type"), "offline");
  assert.equal(calendar.searchParams.get("login_hint"), "guide@example.in");
});

test("linking asks only for sign-in scopes, and the sealed state keeps the link intent", () => {
  const req = { protocol: "https", get: () => "app.example" };
  const state = createOAuthState("/profile", "link");
  const link = new URL(googleAuthorizationUrl(req, state));
  assert.equal(link.searchParams.get("scope"), "openid email profile");
  assert.equal(link.searchParams.get("prompt"), "select_account");
  assert.equal(link.searchParams.get("access_type"), null);
  assert.equal(openOAuthState(sealOAuthState(state))?.intent, "link");
  assert.equal(openOAuthState(sealOAuthState({ ...state, intent: "admin" })), null);
});

const { meetEventBody, meetUrlOf } = await import("./google-meet-event.ts");

test("Meet event body asks Google for a Meet conference and ends after the chosen length", () => {
  const body = meetEventBody({
    summary: "Web basics · mentorship with Rina",
    description: "Agenda: review",
    startsAt: new Date("2026-12-10T10:00:00.000Z"),
    durationMinutes: 45,
    attendees: [{ email: "rina@example.in", displayName: "Rina" }],
  }, "req-1");
  assert.equal(body.start.dateTime, "2026-12-10T10:00:00.000Z");
  assert.equal(body.end.dateTime, "2026-12-10T10:45:00.000Z");
  assert.deepEqual(body.conferenceData.createRequest, { requestId: "req-1", conferenceSolutionKey: { type: "hangoutsMeet" } });
  assert.deepEqual(body.attendees, [{ email: "rina@example.in", displayName: "Rina" }]);
  assert.equal(body.guestsCanModify, false);
});

test("Meet link is read from hangoutLink, else from the video entry point", () => {
  assert.equal(meetUrlOf({ id: "a", hangoutLink: "https://meet.google.com/abc-defg-hij" }), "https://meet.google.com/abc-defg-hij");
  assert.equal(meetUrlOf({ id: "b", conferenceData: { entryPoints: [
    { entryPointType: "phone", uri: "tel:+1" }, { entryPointType: "video", uri: "https://meet.google.com/xyz-abcd-efg" },
  ] } }), "https://meet.google.com/xyz-abcd-efg");
  assert.equal(meetUrlOf({ id: "c", conferenceData: { createRequest: { status: { statusCode: "pending" } } } }), null);
});

test("the phone app's sign-in nonce must be a random URL-safe token", () => {
  assert.equal(validMobileNonce("abcDEF123_-abcDEF123"), "abcDEF123_-abcDEF123");
  for (const bad of ["short", "has space in it 12345", "a/b/c/d/e/f/g/h/i/j/k", "", null, 42, "x".repeat(129)]) {
    assert.equal(validMobileNonce(bad), null, `should reject ${JSON.stringify(bad)}`);
  }
});

test("the app's server code is redeemed without a redirect URI or PKCE, and a refused code is a 400", async () => {
  process.env.GOOGLE_CLIENT_ID = "web-client"; process.env.GOOGLE_CLIENT_SECRET = "secret";
  const real = globalThis.fetch;
  let sent;
  try {
    globalThis.fetch = async (_url, init) => { sent = new URLSearchParams(String(init.body)); return new Response(JSON.stringify({ access_token: "at" }), { status: 200 }); };
    assert.equal((await exchangeNativeGoogleCode("4/abc")).access_token, "at");
    assert.equal(sent.get("redirect_uri"), "");
    assert.equal(sent.get("code_verifier"), null);
    assert.equal(sent.get("client_id"), "web-client");
    globalThis.fetch = async () => new Response("{}", { status: 400 });
    await assert.rejects(exchangeNativeGoogleCode("used"), GoogleCodeRejectedError);
  } finally {
    globalThis.fetch = real; delete process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_SECRET;
  }
});
