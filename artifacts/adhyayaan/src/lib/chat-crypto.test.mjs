import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentity, unlockIdentity, newThreadKey, wrapThreadKey, unwrapThreadKey, encryptPayload, decryptPayload,
  changeDevicePin, chatFingerprint, createChatDevice, createRecoveryIdentity, decryptDeviceMessage, encryptDeviceMessage, openChatDevice, deriveVerifiedThreadKey, newRecoveryCode, openThreadKeyBackup,
  sealThreadKeyBackup, unlockRecoveryIdentity, createAccountIdentity, unlockAccountIdentity, WrongSecretError, encryptFile, decryptFile, normalizePayload, ciphertextKeyId, WrongPinError, DecryptError, fromB64,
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


test("a new recovery code protects the new identity and retains the user's legacy key during upgrade", async () => {
  const userId = "student-1";
  const legacy = await createIdentity(userId, "482913", FAST);
  const { key, threadKeyId } = await newThreadKey();
  const wrap = await wrapThreadKey(key, legacy.record.publicKey, {
    enrollmentId: E, recipientId: userId, recipientKeyId: legacy.record.keyId, threadKeyId,
  });
  const code = newRecoveryCode();
  assert.equal(fromB64(code).length, 32);
  const upgraded = await createRecoveryIdentity(userId, code, { record: legacy.record, pin: "482913" });
  assert.notEqual(upgraded.record.publicKey, legacy.record.publicKey);
  await assert.rejects(unlockRecoveryIdentity(userId, upgraded.record, newRecoveryCode()));
  await assert.rejects(unlockRecoveryIdentity("guide-1", upgraded.record, code));
  await assert.rejects(unlockRecoveryIdentity(userId, { ...upgraded.record, publicKey: legacy.record.publicKey }, code));
  const opened = await unlockRecoveryIdentity(userId, upgraded.record, code);
  const history = await openThreadKeyBackup(opened, userId, E, { ...wrap, recipientKeyId: legacy.record.keyId, threadKeyId });
  const ciphertext = await encryptPayload(key, threadKeyId, ctx(), { v: 1, body: "Earlier message" });
  assert.equal((await decryptPayload(history, ctx(), ciphertext)).body, "Earlier message");
});

test("verified peers derive the same key and can recover only their own history backup", async () => {
  const studentCode = newRecoveryCode();
  const student = await createRecoveryIdentity("student-1", studentCode);
  const guide = await createRecoveryIdentity("guide-1", newRecoveryCode());
  const me = { userId: "student-1", publicKey: student.record.publicKey };
  const peer = { userId: "guide-1", publicKey: guide.record.publicKey };
  const threadKeyId = crypto.randomUUID();
  const fromStudent = await deriveVerifiedThreadKey(student.identity.privateKey, me, peer, E, threadKeyId);
  const fromGuide = await deriveVerifiedThreadKey(guide.identity.privateKey, peer, me, E, threadKeyId);
  const ciphertext = await encryptPayload(fromStudent, threadKeyId, ctx(), { v: 1, body: "Verified message" });
  assert.equal((await decryptPayload(fromGuide, ctx(), ciphertext)).body, "Verified message");
  assert.notEqual(await chatFingerprint(me), await chatFingerprint({ ...me, publicKey: peer.publicKey }));
  const rotated = await deriveVerifiedThreadKey(guide.identity.privateKey, peer, me, E, crypto.randomUUID());
  await assert.rejects(decryptPayload(rotated, ctx(), ciphertext), DecryptError);
  const backup = { ...await sealThreadKeyBackup(student.identity, me.userId, E, threadKeyId, fromStudent), ephemeralPublicKey: null };
  const restored = await unlockRecoveryIdentity(me.userId, student.record, studentCode);
  const history = await openThreadKeyBackup(restored, me.userId, E, backup);
  assert.equal((await decryptPayload(history, ctx(), ciphertext)).body, "Verified message");
  assert.equal(await openThreadKeyBackup(guide.identity, peer.userId, E, backup), null);
  await assert.rejects(openThreadKeyBackup(restored, me.userId, "other-enrollment", backup));
});


test("a chat device opens with no PIN until its owner adds a local lock", async () => {
  const device = await createChatDevice("student-1");
  const initial = await openChatDevice("student-1", device);
  assert.equal(initial.privateKey.extractable, false);
  assert.equal(initial.signingKey.extractable, false);
  const locked = await changeDevicePin("student-1", device, undefined, "482913");
  assert.equal(locked.id, initial.id);
  assert.equal(locked.signingPublicKey, initial.signingPublicKey);
  assert.equal(locked.localKey, undefined);
  await assert.rejects(openChatDevice("student-1", locked), WrongPinError);
  await assert.rejects(openChatDevice("student-1", locked, "000000"), WrongPinError);
  assert.equal((await openChatDevice("student-1", locked, "482913")).id, initial.id);
  const removed = await changeDevicePin("student-1", locked, "482913");
  assert.equal((await openChatDevice("student-1", removed)).id, initial.id);
});

test("automatic device encryption delivers signed messages to the registered devices on both accounts", async () => {
  const accountIds = ["student-1", "guide-1", "guide-1", "unrelated"];
  const devices = await Promise.all(accountIds.map(async (userId) => ({
    ...await openChatDevice(userId, await createChatDevice(userId)), userId,
  })));
  const [student, guide, tablet, outsider] = devices;
  const recipients = [student, guide, tablet];
  const ciphertext = await encryptDeviceMessage(student, recipients, crypto.randomUUID(), ctx(), { v: 1, body: "Mentorship update" });
  assert.equal(ciphertext.startsWith("v3."), true);
  assert.equal(ciphertext.includes("Mentorship update"), false);
  assert.deepEqual(
    await Promise.all(recipients.map(async (device) => (await decryptDeviceMessage(device, ctx(), ciphertext, recipients)).body)),
    ["Mentorship update", "Mentorship update", "Mentorship update"],
  );
  await assert.rejects(decryptDeviceMessage(outsider, ctx(), ciphertext, recipients), DecryptError);
  await assert.rejects(decryptDeviceMessage(guide, ctx({ enrollmentId: "another-thread" }), ciphertext, recipients), DecryptError);
  await assert.rejects(decryptDeviceMessage(guide, ctx({ senderId: "guide-1" }), ciphertext, recipients), DecryptError);
});

// The server sends this per-account secret; 32 random bytes stand in for HMAC-SHA256(CHAT_KEY_SECRET, userId).
const accountSecret = () => newRecoveryCode();

test("an account key opens in any browser that has the account secret, and history stays readable", async () => {
  const studentSecret = accountSecret();
  const guideSecret = accountSecret();
  // Browser A sets up both accounts and sends a message.
  const student = await createAccountIdentity("student-1", studentSecret);
  const guide = await createAccountIdentity("guide-1", guideSecret);
  const me = { userId: "student-1", publicKey: student.record.publicKey };
  const peer = { userId: "guide-1", publicKey: guide.record.publicKey };
  const threadKeyId = crypto.randomUUID();
  const key = await deriveVerifiedThreadKey(student.identity.privateKey, me, peer, E, threadKeyId);
  const ciphertext = await encryptPayload(key, threadKeyId, ctx(), { v: 1, body: "Sent from browser A" });
  const backup = { ...await sealThreadKeyBackup(student.identity, me.userId, E, threadKeyId, key), ephemeralPublicKey: null };

  // Browser B has only the server's records and the secrets the server hands out.
  const studentInB = await unlockAccountIdentity("student-1", student.record, studentSecret);
  const guideInB = await unlockAccountIdentity("guide-1", guide.record, guideSecret);
  const fromGuide = await deriveVerifiedThreadKey(guideInB.privateKey, peer, me, E, threadKeyId);
  assert.equal((await decryptPayload(fromGuide, ctx(), ciphertext)).body, "Sent from browser A");
  const history = await openThreadKeyBackup(studentInB, me.userId, E, backup);
  assert.equal((await decryptPayload(history, ctx(), ciphertext)).body, "Sent from browser A");

  // Another account's secret, or this secret for another account, does not open it.
  await assert.rejects(unlockAccountIdentity("student-1", student.record, guideSecret), WrongSecretError);
  await assert.rejects(unlockAccountIdentity("guide-1", student.record, studentSecret), WrongSecretError);
});

test("an account key that replaces a PIN or recovery-code key carries the earlier record, still sealed", async () => {
  const userId = "student-1";
  const code = newRecoveryCode();
  const earlier = await createRecoveryIdentity(userId, code);
  const replaced = { ...earlier.record, iterations: 0, recoveryCodeProtected: true };
  const secret = accountSecret();
  const account = await createAccountIdentity(userId, secret, replaced);
  assert.ok(account.record.encryptedPrivateKey.length <= 4000);
  const reopened = await unlockAccountIdentity(userId, account.record, secret);
  assert.deepEqual(reopened.archived, replaced);
  // Only the earlier code opens the earlier key, which then opens that key's history backups.
  await assert.rejects(unlockRecoveryIdentity(userId, reopened.archived, secret));
  const earlierIdentity = await unlockRecoveryIdentity(userId, reopened.archived, code);
  assert.equal(earlierIdentity.keyId, earlier.record.keyId);

  const pinKey = await createIdentity(userId, "482913", FAST);
  const fromPin = await unlockAccountIdentity(userId,
    (await createAccountIdentity(userId, secret, { ...pinKey.record, recoveryCodeProtected: false })).record, secret);
  assert.ok(await unlockIdentity(userId, fromPin.archived, "482913"));
});
