import test from "node:test";
import assert from "node:assert/strict";
import { apiRequestAllowed } from "./api-access.ts";

const host = "adhyayaan.example";

test("pages on the same origin may call the API", () => {
  assert.equal(apiRequestAllowed({ path: "/api/courses", fetchSite: "same-origin", host }), true);
});

test("address-bar visits and other sites are refused", () => {
  for (const fetchSite of ["none", "cross-site", "same-site"]) {
    assert.equal(apiRequestAllowed({ path: "/api/courses", fetchSite, host, origin: `https://${host}` }), false);
  }
});

test("without fetch metadata, a same-host Origin or Referer is required", () => {
  assert.equal(apiRequestAllowed({ path: "/api/courses", host }), false);
  assert.equal(apiRequestAllowed({ path: "/api/courses", host, origin: "https://evil.example" }), false);
  assert.equal(apiRequestAllowed({ path: "/api/courses", host, origin: `https://${host}` }), true);
  assert.equal(apiRequestAllowed({ path: "/api/courses", host: "127.0.0.1:3000", forwardedHost: host, referer: `https://${host}/study/07` }), true);
  assert.equal(apiRequestAllowed({ path: "/api/courses", host, origin: "not a url" }), false);
});

test("Google's redirect back to the sign-in callback is allowed", () => {
  assert.equal(apiRequestAllowed({ path: "/api/auth/google/callback", fetchSite: "cross-site", referer: "https://accounts.google.com/" }), true);
  assert.equal(apiRequestAllowed({ path: "/api/auth/google/start", fetchSite: "cross-site" }), false);
});

test("the native mobile app is allowed without browser headers, but a browser cross-site request is still refused", () => {
  assert.equal(apiRequestAllowed({ path: "/api/auth/login", nativeApp: true }), true);
  assert.equal(apiRequestAllowed({ path: "/api/dashboard", nativeApp: true }), true);
  assert.equal(apiRequestAllowed({ path: "/api/dashboard", fetchSite: "cross-site", nativeApp: true }), false);
});

test("the health check stays open for deploy smoke tests", () => {
  assert.equal(apiRequestAllowed({ path: "/api/healthz" }), true);
  assert.equal(apiRequestAllowed({ path: "/api/healthz", fetchSite: "none" }), true);
});

test("Google sign-in may be opened by the phone app in the system browser, but not from another site", () => {
  assert.equal(apiRequestAllowed({ path: "/api/auth/google/start", fetchSite: "none" }), true);
  assert.equal(apiRequestAllowed({ path: "/api/auth/google/start", fetchSite: "same-origin" }), true);
  assert.equal(apiRequestAllowed({ path: "/api/auth/google/start", fetchSite: "cross-site" }), false);
  assert.equal(apiRequestAllowed({ path: "/api/auth/session", fetchSite: "none" }), false);
});
