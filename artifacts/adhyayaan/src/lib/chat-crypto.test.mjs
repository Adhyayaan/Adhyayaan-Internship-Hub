import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentity, unlockIdentity, newThreadKey, wrapThreadKey, unwrapThreadKey, encryptPayload, decryptPayload,
  encryptFile, decryptFile, normalizePayload, ciphertextKeyId, WrongPinError, DecryptError, fromB64,
} from "./chat-crypto.ts";

const FAST = 1000; // real keys use 600,000 iterations; tests use fewer to stay quick
const E = "e0000000-0000-4000-8000-000000000001";
const ctx = (over = {}) => ({ enrollmentId: E, messageId: "m0000000-0000-4000-8000-000000000001", senderId: "student-1", kind: "text", ...over });

test("a chat key opens only with the right PIN and the right account", async () => {
  const { record } = await createIdentity("student-1", "482913", FAST);
  assert.equal(fromB64(record.publicKey).length, 91);
  assert.ok(await unlockIdentity("student-1", record, "482913"));
  await assert.rejects(unlockIdentity("student-1", record, "000000"), WrongPinError);
  await assert.rejects(unlockIdentity("guide-1", record, "482913"), WrongPinError, "a record copied to another account does not open");
  assert.ok(!JSON.stringify(record).includes("482913"));
});

test("both participants open the same conversation key; nobody else can", async () => {
  const student = await createIdentity("student-1", "111111", FAST);
  const guide = await createIdentity("guide-1", "222222", FAST);
  const outsider = await createIdentity("outsider", "333333", FAST);
  const { threadKeyId, key } = await newThreadKey();
  const forGuide = { enrollmentId: E, recipientId: "guide-1", recipientKeyId: guide.record.keyId, threadKeyId };
  const wrap = await wrapThreadKey(key, guide.record.publicKey, forGuide);
  assert.equal(fromB64(wrap.wrappedKey).length, 48);
  assert.equal(fromB64(wrap.ephemeralPublicKey).length, 91);
  const guideKey = await unwrapThreadKey(wrap, guide.privateKey, forGuide);
  const ciphertext = await encryptPayload(key, threadKeyId, ctx(), { v: 1, body: "Please send your Week 3 log." });
  assert.equal(ciphertextKeyId(ciphertext), threadKeyId);
  assert.ok(!ciphertext.includes("Week 3"));
  assert.equal((await decryptPayload(guideKey, ctx(), ciphertext)).body, "Please send your Week 3 log.");
  await assert.rejects(unwrapThreadKey(wrap, outsider.privateKey, forGuide), DecryptError);
  await assert.rejects(unwrapThreadKey(wrap, guide.privateKey, { ...forGuide, enrollmentId: "another-thread" }), DecryptError);
  void student;
});

test("the server cannot move, relabel or re-attribute a message", async () => {
  const { threadKeyId, key } = await newThreadKey();
  const ciphertext = await encryptPayload(key, threadKeyId, ctx(), { v: 1, body: "hello" });
  await assert.rejects(decryptPayload(key, ctx({ messageId: "other" }), ciphertext), DecryptError);
  await assert.rejects(decryptPayload(key, ctx({ senderId: "guide-1" }), ciphertext), DecryptError);
  await assert.rejects(decryptPayload(key, ctx({ kind: "question" }), ciphertext), DecryptError);
  await assert.rejects(decryptPayload(key, ctx({ enrollmentId: "x" }), ciphertext), DecryptError);
  const tampered = ciphertext.slice(0, -2) + (ciphertext.endsWith("A") ? "BB" : "AA");
  await assert.rejects(decryptPayload(key, ctx(), tampered), DecryptError);
});

test("files round-trip with their own key", async () => {
  const original = new TextEncoder().encode("%PDF-1.7 internship report").buffer;
  const { bytes, key, iv } = await encryptFile(original);
  assert.equal(bytes.byteLength, original.byteLength + 16);
  assert.equal(new TextDecoder().decode(await decryptFile(bytes.buffer, key, iv)), "%PDF-1.7 internship report");
  const other = await encryptFile(original);
  await assert.rejects(decryptFile(bytes.buffer, other.key, iv), DecryptError);
});

test("payloads from the other side are cleaned before use", () => {
  assert.equal(normalizePayload({ v: 2, body: "x" }), null);
  const p = normalizePayload({ v: 1, body: 5, question: { type: "multiple_choice", options: ["A", 3, "B"] }, attachments: [{ id: "a", name: "r.pdf", type: "application/pdf", size: 10, key: "k", iv: "i" }, { nope: true }], meetingStartsAt: "soon" });
  assert.equal(p.body, "");
  assert.deepEqual(p.question.options, ["A", "B"]);
  assert.equal(p.attachments.length, 1);
  assert.equal(p.meetingStartsAt, null);
});
