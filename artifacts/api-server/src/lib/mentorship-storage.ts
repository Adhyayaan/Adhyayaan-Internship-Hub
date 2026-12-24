import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { File } from "@google-cloud/storage";
import { objectStorageClient } from "./app-storage-client";
import {
  isAllowedMentorshipAttachment,
  MAX_MENTORSHIP_ATTACHMENT_BYTES,
  sanitizeMentorshipFileName,
} from "./mentorship-rules";
import { ENCRYPTED_CONTENT_TYPE, ENCRYPTION_OVERHEAD_BYTES } from "./mentorship-keys";

const SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
const UPLOAD_TTL_MS = 15 * 60 * 1000;
const OBJECT_PREFIX = "/objects/mentor-chat/";
const OBJECT_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const MAX_CHAT_UPLOAD_BYTES = MAX_MENTORSHIP_ATTACHMENT_BYTES + ENCRYPTION_OVERHEAD_BYTES;
export const MAX_ENCRYPTED_CHAT_UPLOAD_BYTES = 50 * 1024 * 1024 + ENCRYPTION_OVERHEAD_BYTES;
const CHAT_UPLOAD_CHUNK_BYTES = 1024 * 1024;

/** An end-to-end encrypted file: opaque bytes, at most the largest attachment plus the AES-GCM tag. */
function isAllowedEncryptedUpload(contentType: string, size: number): boolean {
  return contentType === ENCRYPTED_CONTENT_TYPE && Number.isInteger(size)
    && size > ENCRYPTION_OVERHEAD_BYTES && size <= MAX_ENCRYPTED_CHAT_UPLOAD_BYTES;
}

export interface MentorshipUploadClaims {
  enrollmentId: string;
  userId: string;
  objectPath: string;
  fileName: string;
  contentType: string;
  size: number;
  expiresAt: number;
  encrypted?: boolean;
  local?: boolean;
}

export function localChatStorageEnabled() {
  const provider = process.env.STORAGE_PROVIDER;
  return provider === "local" || (!provider && !process.env.PRIVATE_OBJECT_DIR);
}

function objectIdFromPath(objectPath: string) {
  const id = objectPath.slice(OBJECT_PREFIX.length);
  if (!objectPath.startsWith(OBJECT_PREFIX) || !OBJECT_ID_PATTERN.test(id)) {
    throw new Error("Invalid chat attachment path.");
  }
  return id;
}

function localDirectory() {
  const root = process.env.LOCAL_STORAGE_ROOT || (process.env.NODE_ENV === "production"
    ? "/var/lib/adhyayaan/storage"
    : resolve(".local", "storage"));
  return join(root, "mentor-chat");
}

function localPath(objectPath: string) {
  return join(localDirectory(), objectIdFromPath(objectPath));
}

async function localFileInfo(path: string) {
  try {
    const info = await stat(path);
    return info.isFile() ? info : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeOnce(destination: string, write: (temporary: string) => Promise<unknown>) {
  const temporary = destination + "." + randomUUID() + ".upload";
  try {
    await write(temporary);
    // Publish the complete file once. Concurrent PUTs cannot overwrite it.
    await link(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function localChatUploadBodySize(claims: MentorshipUploadClaims, part?: number): number | null {
  if (claims.size <= MAX_CHAT_UPLOAD_BYTES) return part === undefined ? claims.size : null;
  if (part === undefined || !Number.isSafeInteger(part) || part < 0) return null;
  const remaining = claims.size - part * CHAT_UPLOAD_CHUNK_BYTES;
  return remaining > 0 ? Math.min(CHAT_UPLOAD_CHUNK_BYTES, remaining) : null;
}

export async function saveLocalChatUpload(claims: MentorshipUploadClaims, body: Buffer, part?: number) {
  if (!localChatStorageEnabled() || !claims.local || body.length !== localChatUploadBodySize(claims, part)) {
    throw new Error("Invalid chat upload content.");
  }
  const destination = localPath(claims.objectPath);
  await mkdir(localDirectory(), { recursive: true, mode: 0o750 });
  if (part === undefined) {
    await writeOnce(destination, (path) => writeFile(path, body, { flag: "wx", mode: 0o600 }));
    return;
  }

  // Each encrypted part is immutable, allowing a retry without overwriting received bytes.
  const directory = destination + ".parts";
  if ((await localFileInfo(destination))?.size === claims.size) return;
  await mkdir(directory, { recursive: true, mode: 0o750 });
  const partPath = join(directory, String(part));
  try {
    await writeOnce(partPath, (path) => writeFile(path, body, { flag: "wx", mode: 0o600 }));
  } catch (error) {
    if ((await localFileInfo(destination))?.size === claims.size) return;
    if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !body.equals(await readFile(partPath))) throw error;
  }

  const partCount = Math.ceil(claims.size / CHAT_UPLOAD_CHUNK_BYTES);
  if (part !== partCount - 1) return;
  async function* receivedParts() {
    for (let index = 0; index < partCount; index += 1) {
      yield await readFile(join(directory, String(index)));
    }
  }
  try {
    await writeOnce(destination, (path) => pipeline(
      Readable.from(receivedParts()),
      createWriteStream(path, { flags: "wx", mode: 0o600 }),
    ));
    await rm(directory, { recursive: true, force: true });
  } catch (error) {
    if ((await localFileInfo(destination))?.size === claims.size) return;
    throw error;
  }
}

function storageLocation(objectPath: string) {
  const objectId = objectIdFromPath(objectPath);
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (!privateDir) throw new Error("Private App Storage is not configured.");
  const [bucketName, ...prefix] = privateDir.replace(/^\/+|\/+$/g, "").split("/");
  if (!bucketName) throw new Error("Private App Storage path is invalid.");
  return {
    bucketName,
    objectName: [...prefix, "mentor-chat", objectId].filter(Boolean).join("/"),
  };
}

function getFile(objectPath: string): File {
  const { bucketName, objectName } = storageLocation(objectPath);
  return objectStorageClient.bucket(bucketName).file(objectName);
}

function signClaims(claims: MentorshipUploadClaims): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Upload signing is not configured.");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyMentorshipUploadToken(
  token: string,
  expected: { enrollmentId: string; userId: string; encrypted?: boolean },
): MentorshipUploadClaims | null {
  try {
    const secret = process.env.SESSION_SECRET;
    if (!secret || token.length > 4096) return null;
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const expectedSignature = createHmac("sha256", secret).update(payload).digest();
    const actualSignature = Buffer.from(signature, "base64url");
    if (actualSignature.length !== expectedSignature.length
      || !timingSafeEqual(actualSignature, expectedSignature)) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as MentorshipUploadClaims;
    if (claims.enrollmentId !== expected.enrollmentId
      || claims.userId !== expected.userId
      || !Number.isSafeInteger(claims.expiresAt)
      || claims.expiresAt <= Date.now()
      || !!claims.encrypted !== !!expected.encrypted
      || !(claims.encrypted
        ? isAllowedEncryptedUpload(claims.contentType, claims.size)
        : isAllowedMentorshipAttachment(claims.contentType, claims.size))) return null;
    objectIdFromPath(claims.objectPath);
    return claims;
  } catch {
    return null;
  }
}

export async function createMentorshipUpload(
  input: { enrollmentId: string; userId: string; fileName: string; contentType: string; size: number; encrypted?: boolean },
  origin: string,
) {
  const contentType = input.contentType.trim().toLowerCase();
  if (input.encrypted ? !isAllowedEncryptedUpload(contentType, input.size) : !isAllowedMentorshipAttachment(contentType, input.size)) {
    throw new Error("Unsupported file type or size.");
  }
  const local = localChatStorageEnabled();
  const objectId = randomUUID();
  const expiresAt = Date.now() + UPLOAD_TTL_MS;
  const claims: MentorshipUploadClaims = {
    enrollmentId: input.enrollmentId,
    userId: input.userId,
    objectPath: OBJECT_PREFIX + objectId,
    fileName: sanitizeMentorshipFileName(input.fileName),
    contentType,
    size: input.size,
    expiresAt,
    ...(input.encrypted ? { encrypted: true } : {}),
    ...(local ? { local: true } : {}),
  };
  const uploadToken = signClaims(claims);
  if (local) {
    await mkdir(localDirectory(), { recursive: true, mode: 0o750 });
    const scope = input.encrypted ? "mentorship/threads" : "support-groups";
    const url = new URL(`/api/${scope}/${input.enrollmentId}/upload-content`, origin);
    url.searchParams.set("token", uploadToken);
    return {
      objectId, uploadUrl: url.href, uploadToken, expiresAt: new Date(expiresAt),
      ...(claims.size > MAX_CHAT_UPLOAD_BYTES ? { chunkSize: CHAT_UPLOAD_CHUNK_BYTES } : {}),
    };
  }

  const { bucketName, objectName } = storageLocation(claims.objectPath);
  const signed = await fetch(`${SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucketName,
      object_name: objectName,
      method: "PUT",
      expires_at: new Date(expiresAt).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!signed.ok) throw new Error("Could not create a private upload link.");
  const result = await signed.json() as { signed_url?: string };
  if (typeof result.signed_url !== "string") throw new Error("Could not create a private upload link.");
  return { objectId, uploadUrl: result.signed_url, uploadToken, expiresAt: new Date(expiresAt) };
}

export async function verifyUploadedMentorshipFile(claims: MentorshipUploadClaims): Promise<boolean> {
  if (claims.local) return (await localFileInfo(localPath(claims.objectPath)))?.size === claims.size;
  const file = getFile(claims.objectPath);
  const [exists] = await file.exists();
  if (!exists) return false;
  const [metadata] = await file.getMetadata();
  return Number(metadata.size) === claims.size
    && (metadata.contentType ?? "").toLowerCase() === claims.contentType;
}

export async function mentorshipObjectFile(objectPath: string): Promise<Pick<File, "createReadStream"> | null> {
  if (localChatStorageEnabled()) {
    const path = localPath(objectPath);
    if (await localFileInfo(path)) return { createReadStream: () => createReadStream(path) };
    if (!process.env.PRIVATE_OBJECT_DIR) return null;
  }
  const file = getFile(objectPath);
  const [exists] = await file.exists();
  return exists ? file : null;
}

/** Removes a chat attachment from wherever mentorshipObjectFile would read it. Missing files count as removed. */
export async function deleteMentorshipObject(objectPath: string): Promise<void> {
  if (localChatStorageEnabled()) {
    const path = localPath(objectPath);
    await rm(path, { force: true });
    await rm(path + ".parts", { recursive: true, force: true });
    if (!process.env.PRIVATE_OBJECT_DIR) return;
  }
  await getFile(objectPath).delete({ ignoreNotFound: true });
}
