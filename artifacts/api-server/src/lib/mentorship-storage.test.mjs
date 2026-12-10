import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import test from "node:test";
import "../../test/ts-resolve.mjs";

const {
  createMentorshipUpload, localChatUploadBodySize, mentorshipObjectFile, saveLocalChatUpload,
  verifyMentorshipUploadToken, verifyUploadedMentorshipFile,
} = await import("./mentorship-storage.ts");

const origin = "https://portal.example.test";
const userId = randomUUID();
const enrollmentId = randomUUID();
const encrypted = { userId, enrollmentId, encrypted: true };
const bytes = Buffer.alloc(1024, 17);
const request = { ...encrypted, fileName: "attachment", size: bytes.length, contentType: "application/octet-stream" };

test("encrypted uploads use private local storage with one complete write per token", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "adhyayaan-chat-storage-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  process.env.SESSION_SECRET = "test-upload-secret";
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STORAGE_ROOT = directory;
  const signed = await createMentorshipUpload(request, origin);
  const url = new URL(signed.uploadUrl);
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, `/api/mentorship/threads/${enrollmentId}/upload-content`);
  assert.equal(url.searchParams.get("token"), signed.uploadToken);

  const token = signed.uploadToken;
  const claims = verifyMentorshipUploadToken(token, encrypted);
  assert.ok(claims?.local);
  assert.equal(verifyMentorshipUploadToken(token, { ...encrypted, userId: randomUUID() }), null);
  assert.equal(verifyMentorshipUploadToken(token, { ...encrypted, enrollmentId: randomUUID() }), null);
  assert.equal(verifyMentorshipUploadToken(token, { ...encrypted, encrypted: false }), null);
  assert.equal(await verifyUploadedMentorshipFile(claims), false);

  await assert.rejects(saveLocalChatUpload(claims, bytes.subarray(1)));
  const uploads = await Promise.allSettled([
    saveLocalChatUpload(claims, bytes), saveLocalChatUpload(claims, bytes),
  ]);
  assert.equal(uploads.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(uploads.find(({ status }) => status === "rejected").reason.code, "EEXIST");
  assert.equal(await verifyUploadedMentorshipFile(claims), true);
  const storedDirectory = join(directory, "mentor-chat");
  assert.deepEqual(await readdir(storedDirectory), [signed.objectId]);
  assert.equal((await stat(join(storedDirectory, signed.objectId))).mode & 0o777, 0o600);
  const file = await mentorshipObjectFile(claims.objectPath);
  assert.deepEqual(await buffer(file.createReadStream()), bytes);
  t.mock.method(Date, "now", () => signed.expiresAt.getTime());
  assert.equal(verifyMentorshipUploadToken(token, encrypted), null);
});

test("group files work with default local storage and use the group upload URL", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "adhyayaan-group-storage-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  delete process.env.STORAGE_PROVIDER;
  delete process.env.PRIVATE_OBJECT_DIR;
  process.env.LOCAL_STORAGE_ROOT = directory;
  const group = { enrollmentId: randomUUID(), userId };
  const upload = await createMentorshipUpload({ ...group, size: 3, fileName: "hey.txt", contentType: "text/plain" }, origin);
  assert.equal(new URL(upload.uploadUrl).pathname, `/api/support-groups/${group.enrollmentId}/upload-content`);
  const claims = verifyMentorshipUploadToken(upload.uploadToken, group);
  assert.ok(claims?.local);
  await saveLocalChatUpload(claims, Buffer.from("hey"));
  assert.equal(await verifyUploadedMentorshipFile(claims), true);
  assert.equal(await mentorshipObjectFile(`/objects/mentor-chat/${randomUUID()}`), null);
});

test("configured cloud storage still issues a signed object URL", async (t) => {
  delete process.env.STORAGE_PROVIDER;
  process.env.PRIVATE_OBJECT_DIR = "/test-bucket/private";
  const signer = t.mock.method(globalThis, "fetch", async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.method, "PUT");
    assert.equal(body.bucket_name, "test-bucket");
    assert.match(body.object_name, /^private\/mentor-chat\//);
    return Response.json({ signed_url: "https://storage.example.test/signed" });
  });
  const signed = await createMentorshipUpload(request, origin);
  assert.equal(signer.mock.callCount(), 1);
  assert.equal(signed.uploadUrl, "https://storage.example.test/signed");
  const claims = verifyMentorshipUploadToken(signed.uploadToken, encrypted);
  assert.ok(claims && !claims.local);
});

test("large encrypted videos become readable only once all parts are assembled", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "adhyayaan-video-storage-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  process.env.STORAGE_PROVIDER = "local";
  delete process.env.PRIVATE_OBJECT_DIR;
  process.env.LOCAL_STORAGE_ROOT = directory;
  const size = 40_177_120 + 16;
  const upload = await createMentorshipUpload({ ...request, size }, origin);
  const claims = verifyMentorshipUploadToken(upload.uploadToken, encrypted);
  assert.ok(claims?.local);
  assert.equal(upload.chunkSize, 1024 * 1024);
  assert.equal(localChatUploadBodySize(claims), null);
  assert.equal(localChatUploadBodySize(claims, -1), null);
  const last = Math.ceil(size / upload.chunkSize) - 1;
  const part = (index) => Buffer.alloc(localChatUploadBodySize(claims, index), index + 1);
  assert.equal(localChatUploadBodySize(claims, last + 1), null);
  await saveLocalChatUpload(claims, part(0), 0);
  await saveLocalChatUpload(claims, part(0), 0);
  await assert.rejects(saveLocalChatUpload(claims, part(last), last));
  assert.equal(await mentorshipObjectFile(claims.objectPath), null);
  assert.equal(await verifyUploadedMentorshipFile(claims), false);
  for (let index = 1; index <= last; index += 1) await saveLocalChatUpload(claims, part(index), index);
  await saveLocalChatUpload(claims, part(last), last);
  assert.equal(await verifyUploadedMentorshipFile(claims), true);
  const file = await mentorshipObjectFile(claims.objectPath);
  const downloaded = await buffer(file.createReadStream());
  assert.equal(downloaded.length, size);
  for (let index = 0; index <= last; index += 1) {
    const start = index * upload.chunkSize;
    assert.deepEqual(downloaded.subarray(start, start + localChatUploadBodySize(claims, index)), part(index));
  }
  assert.deepEqual(await readdir(join(directory, "mentor-chat")), [upload.objectId]);
});
