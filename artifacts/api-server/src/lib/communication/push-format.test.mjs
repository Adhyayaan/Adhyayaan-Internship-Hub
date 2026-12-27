import test from "node:test";
import assert from "node:assert/strict";
import { fcmMessage, readServiceAccount, tokenIsDead } from "./push-format.ts";

test("a push carries the title, body and a same-site link", () => {
  const m = fcmMessage("tok", { id: "n1", type: "mentorship", title: "New message", body: "", href: "//evil.example" }).message;
  assert.equal(m.token, "tok");
  assert.deepEqual(m.notification, { title: "New message" });
  assert.equal(m.data.href, "/notifications");
  assert.equal(fcmMessage("t", { id: "n", type: "x", title: "T", body: "B", href: "/mentorship/1" }).message.data.href, "/mentorship/1");
});

test("only gone or malformed tokens are dropped", () => {
  assert.equal(tokenIsDead(404, {}), true);
  assert.equal(tokenIsDead(400, { error: { status: "INVALID_ARGUMENT" } }), true);
  assert.equal(tokenIsDead(403, { error: { details: [{ errorCode: "UNREGISTERED" }] } }), true);
  assert.equal(tokenIsDead(503, { error: { status: "UNAVAILABLE" } }), false);
  assert.equal(tokenIsDead(429, null), false);
});

test("the service account needs its email, key and project", () => {
  assert.equal(readServiceAccount(undefined), null);
  assert.equal(readServiceAccount("{"), null);
  assert.equal(readServiceAccount('{"client_email":"a"}'), null);
  assert.deepEqual(readServiceAccount('{"client_email":"a","private_key":"k","project_id":"p","x":1}'), { client_email: "a", private_key: "k", project_id: "p" });
});
