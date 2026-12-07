import test from "node:test";
import assert from "node:assert/strict";
import { ciphertextThreadKeyId, decideWraps, encryptedPreview, isValidChatIdentity, mentorshipNotificationCopy } from "./mentorship-keys.ts";

const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const T2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const b64 = (bytes) => Buffer.alloc(bytes, 7).toString("base64url");
const wrap = (userId, recipientKeyId, threadKeyId = T1) => ({ userId, recipientKeyId, threadKeyId, ephemeralPublicKey: b64(91), iv: b64(12), wrappedKey: b64(48) });
const people = [{ userId: "student", keyId: K1 }, { userId: "guide", keyId: K2 }];

test("ciphertext must name its conversation key and carry an iv and data", () => {
  assert.equal(ciphertextThreadKeyId(`v1.${T1}.${b64(12)}.${b64(40)}`), T1);
  assert.equal(ciphertextThreadKeyId("hello"), null);
  assert.equal(ciphertextThreadKeyId(`v2.${T1}.${b64(12)}.${b64(40)}`), null);
  assert.equal(ciphertextThreadKeyId(`v1.${T1}.${b64(12)}.${"A".repeat(70000)}`), null);
});

test("chat identities must be a P-256 key, a PIN-encrypted private key and strong PBKDF2 settings", () => {
  const ok = { keyId: K1, publicKey: b64(91), encryptedPrivateKey: b64(154), iv: b64(12), salt: b64(16), iterations: 600000 };
  assert.equal(isValidChatIdentity(ok), true);
  assert.equal(isValidChatIdentity({ ...ok, iterations: 1000 }), false);
  assert.equal(isValidChatIdentity({ ...ok, publicKey: b64(65) }), false);
  assert.equal(isValidChatIdentity({ ...ok, salt: "not base64!" }), false);
});

test("the first participant starts the conversation key and must keep a copy", () => {
  const started = decideWraps("student", people, [], [wrap("student", K1), wrap("guide", K2)]);
  assert.deepEqual(started.ok && started.accept.map((w) => w.userId), ["student", "guide"]);
  const forOthersOnly = decideWraps("student", people, [], [wrap("guide", K2)]);
  assert.equal(forOthersOnly.ok, false);
});

test("a second, different conversation key is refused while the first can still be opened", () => {
  const stored = [{ userId: "student", recipientKeyId: K1, threadKeyId: T1 }];
  const second = decideWraps("guide", people, stored, [wrap("guide", K2, T2)]);
  assert.equal(second.ok, false);
  assert.equal(!second.ok && second.status, 409);
});

test("only a holder re-shares the key, and a usable copy is never replaced", () => {
  const stored = [{ userId: "student", recipientKeyId: K1, threadKeyId: T1 }, { userId: "guide", recipientKeyId: K2, threadKeyId: T1 }];
  const again = decideWraps("student", people, stored, [wrap("guide", K2)]);
  assert.deepEqual(again.ok && again.accept, []);
  const stranger = decideWraps("guide", people, [{ userId: "student", recipientKeyId: K1, threadKeyId: T1 }], [wrap("guide", K2)]);
  assert.equal(stranger.ok, false, "the guide cannot claim a key it does not hold");
});

test("after a PIN reset the old copy no longer counts and the holder shares again", () => {
  const afterReset = [{ userId: "student", keyId: K1 }, { userId: "guide", keyId: "33333333-3333-4333-8333-333333333333" }];
  const stored = [{ userId: "student", recipientKeyId: K1, threadKeyId: T1 }, { userId: "guide", recipientKeyId: K2, threadKeyId: T1 }];
  const reshared = decideWraps("student", afterReset, stored, [wrap("guide", "33333333-3333-4333-8333-333333333333")]);
  assert.deepEqual(reshared.ok && reshared.accept.map((w) => w.userId), ["guide"]);
  const staleTarget = decideWraps("student", afterReset, stored, [wrap("guide", K2)]);
  assert.equal(!staleTarget.ok && staleTarget.status, 409);
});

test("when nobody can open the key any more, a new one may start", () => {
  const bothReset = [{ userId: "student", keyId: "44444444-4444-4444-8444-444444444444" }, { userId: "guide", keyId: null }];
  const stored = [{ userId: "student", recipientKeyId: K1, threadKeyId: T1 }];
  const fresh = decideWraps("student", bothReset, stored, [wrap("student", "44444444-4444-4444-8444-444444444444", T2)]);
  assert.equal(fresh.ok, true);
});

test("keys go only to this conversation's participants, once each", () => {
  assert.equal(decideWraps("student", people, [], [wrap("student", K1), wrap("outsider", K2)]).ok, false);
  assert.equal(decideWraps("student", people, [], [wrap("student", K1), wrap("student", K1)]).ok, false);
  assert.equal(decideWraps("student", people, [], [wrap("student", K1), wrap("guide", K2, T2)]).ok, false);
});

test("notifications and previews never quote a message", () => {
  for (const kind of ["text", "meeting", "question", "question_response"]) {
    const copy = mentorshipNotificationCopy(kind, "guide", "Asha Roy");
    assert.doesNotMatch(`${copy.title} ${copy.body}`, /secret/);
    assert.ok(encryptedPreview(kind, false).length < 30);
  }
  assert.equal(encryptedPreview("text", true), "Message deleted");
});
