import test from "node:test";
import assert from "node:assert/strict";
import { accountChatSecret, ciphertextThreadKeyId, encryptedPreview, isValidRecoveryBackup, mentorshipNotificationCopy, verifiedThreadKeyId } from "./mentorship-keys.ts";

const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const b64 = (bytes) => Buffer.alloc(bytes, 7).toString("base64url");

test("ciphertext must name its conversation key and carry an iv and data", () => {
  assert.equal(ciphertextThreadKeyId(`v1.${T1}.${b64(12)}.${b64(40)}`), T1);
  assert.equal(ciphertextThreadKeyId("hello"), null);
  assert.equal(ciphertextThreadKeyId(`v2.${T1}.${b64(12)}.${b64(40)}`), null);
  assert.equal(ciphertextThreadKeyId(`v1.${T1}.${b64(12)}.${"A".repeat(70000)}`), null);
});

test("recovery backups have valid bounds and field encodings", () => {
  const input = { publicKey: b64(91), encryptedPrivateKey: b64(450), iv: b64(12), salt: b64(16) };
  assert.equal(isValidRecoveryBackup(input), true);
  assert.equal(isValidRecoveryBackup({ ...input, encryptedPrivateKey: b64(2400) }), true);
  assert.equal(isValidRecoveryBackup({ ...input, encryptedPrivateKey: b64(3100) }), false);
  assert.equal(isValidRecoveryBackup({ ...input, publicKey: b64(65) }), false);
  assert.equal(isValidRecoveryBackup({ ...input, salt: "not base64!" }), false);
});

test("a verified key ID is stable within an assignment and changes on reassignment or recovery", () => {
  const current = verifiedThreadKeyId("enrollment", "initial", K1, K2);
  assert.equal(verifiedThreadKeyId("enrollment", "initial", K1, K2), current);
  assert.equal(verifiedThreadKeyId("enrollment", "initial", K1, null), null);
  assert.notEqual(verifiedThreadKeyId("enrollment", "other-assignment", K1, K2), current);
  assert.notEqual(verifiedThreadKeyId("enrollment", "initial", K1, T1), current);
  assert.notEqual(verifiedThreadKeyId("enrollment", "initial", T1, K2), current);
  assert.notEqual(verifiedThreadKeyId("other-enrollment", "initial", K1, K2), current);
  assert.equal(ciphertextThreadKeyId(`v1.${current}.${b64(12)}.${b64(40)}`), current);
});

test("notifications and previews never quote a message", () => {
  for (const kind of ["text", "meeting", "question", "question_response"]) {
    const copy = mentorshipNotificationCopy(kind, "guide", "Asha Roy");
    assert.doesNotMatch(`${copy.title} ${copy.body}`, /secret/);
    assert.ok(encryptedPreview(kind, false).length < 30);
  }
  assert.equal(encryptedPreview("text", true), "Message deleted");
});

test("each account's chat secret is stable, distinct per user and needs a configured secret", () => {
  const secret = "s".repeat(40);
  const first = accountChatSecret(K1, secret);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(accountChatSecret(K1, secret), first);
  assert.notEqual(accountChatSecret(K2, secret), first);
  assert.notEqual(accountChatSecret(K1, "t".repeat(40)), first);
  assert.equal(accountChatSecret(K1, "short"), null);
  assert.equal(accountChatSecret(K1, ""), null);
});
