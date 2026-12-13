import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { objectStorageClient } from "./app-storage-client";
import type { Request, Response } from "express";
import { s3Configured, s3Delete, s3Exists, s3Put, sendS3Object } from "./s3-storage";

/** Study-book image names: lower-case words and hyphens, one image extension. */
export const CONTENT_IMAGE_NAME = /^[a-z0-9-]+\.(?:svg|webp|png|jpe?g)$/;
/** A lesson video slot: 01-v01, or 01-v01-bn / 01-v01-hi for that edition's own recording. */
export const LESSON_VIDEO_SLOT = /^\d{2}-v\d{2}(?:-(?:bn|hi))?$/;
/** Lesson video files named after their slot: 01-v01.mp4 and its captions 01-v01.vtt. */
export const CONTENT_VIDEO_NAME = new RegExp(`${LESSON_VIDEO_SLOT.source.slice(0, -1)}\\.(?:mp4|vtt)$`);
const TYPES: Record<string, string> = { svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", mp4: "video/mp4", vtt: "text/vtt" };

export const contentImageType = (name: string) => TYPES[name.split(".").pop() ?? ""] ?? null;

// Same storage choice as chat files: local disk unless App Storage is configured.
function useLocalDisk() {
  const provider = process.env.STORAGE_PROVIDER;
  return provider === "local" || (!provider && !process.env.PRIVATE_OBJECT_DIR);
}

/** Study-book images, lesson videos and captions all live in S3 once it is configured. */
export const contentOnS3 = (_storageKey: string) => s3Configured();

function localPath(storageKey: string) {
  const root = process.env.LOCAL_STORAGE_ROOT || (process.env.NODE_ENV === "production" ? "/var/lib/adhyayaan/storage" : resolve(".local", "storage"));
  return join(root, storageKey);
}

function bucketFile(storageKey: string) {
  const [bucketName, ...prefix] = (process.env.PRIVATE_OBJECT_DIR ?? "").replace(/^\/+|\/+$/g, "").split("/");
  if (!bucketName) throw new Error("Private App Storage is not configured.");
  return objectStorageClient.bucket(bucketName).file([...prefix, storageKey].filter(Boolean).join("/"));
}

/** Stores the bytes under their hash, so a changed file never overwrites the old one mid-request. */
export async function putContentBytes(ext: string, bytes: Buffer, contentType: string) {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const storageKey = `content/${sha256}.${ext}`;
  if (contentOnS3(storageKey)) {
    await s3Put(storageKey, bytes, contentType);
  } else if (useLocalDisk()) {
    const path = localPath(storageKey);
    await mkdir(join(path, ".."), { recursive: true, mode: 0o750 });
    await writeFile(`${path}.${process.pid}.tmp`, bytes, { mode: 0o640 });
    await rename(`${path}.${process.pid}.tmp`, path);
  } else {
    await bucketFile(storageKey).save(bytes, { contentType, resumable: false });
  }
  return { contentType, size: bytes.length, sha256, storageKey };
}

/** A named study-book image, lesson video or caption file. */
export async function putContentAsset(name: string, bytes: Buffer) {
  const contentType = contentImageType(name);
  if (!(CONTENT_IMAGE_NAME.test(name) || CONTENT_VIDEO_NAME.test(name)) || !contentType) throw new Error(`Invalid content file name: ${name}`);
  return { name, ...await putContentBytes(name.split(".").pop()!, bytes, contentType) };
}

/** Deletes stored bytes; bytes that are already gone count as deleted. */
export async function deleteContentObject(storageKey: string) {
  if (contentOnS3(storageKey)) { await s3Delete(storageKey); return; }
  if (useLocalDisk()) { await rm(localPath(storageKey), { force: true }); return; }
  await bucketFile(storageKey).delete({ ignoreNotFound: true });
  cached.delete(storageKey);
}

/** Streams stored bytes with byte-range support (video seeking). The caller has already checked access and set cache headers. */
export async function sendContentObject(req: Request, res: Response, asset: { storageKey: string; contentType: string; size: number }) {
  if (contentOnS3(asset.storageKey)) { await sendS3Object(req, res, asset.storageKey, asset.contentType, asset.size); return; }
  const file = await contentFilePath(asset.storageKey);
  // The path is ours (a content hash), and dev storage sits under .local.
  await new Promise<void>((resolve, reject) => res.type(asset.contentType).sendFile(file, { dotfiles: "allow" }, (error) => (error ? reject(error) : resolve())));
}

/** Whether this server's storage holds the bytes (a database row may have been seeded from another machine). */
export async function contentAssetStored(storageKey: string): Promise<boolean> {
  if (contentOnS3(storageKey)) return s3Exists(storageKey);
  if (useLocalDisk()) return access(localPath(storageKey)).then(() => true, () => false);
  const [exists] = await bucketFile(storageKey).exists();
  return exists;
}

const cached = new Map<string, Promise<string>>();

/** A local path for bytes not kept in S3, so Express can serve byte ranges (video seeking). App Storage files are cached on disk once. */
export function contentFilePath(storageKey: string): Promise<string> {
  if (useLocalDisk()) return Promise.resolve(localPath(storageKey));
  let path = cached.get(storageKey);
  if (!path) {
    path = cacheFromBucket(storageKey);
    cached.set(storageKey, path);
    path.catch(() => cached.delete(storageKey));
  }
  return path;
}

async function cacheFromBucket(storageKey: string) {
  // Keys are content hashes, so a cached copy never goes stale.
  const local = join(tmpdir(), "adhyayaan-content", storageKey);
  try { await access(local); return local; } catch { /* Download it below. */ }
  await mkdir(join(local, ".."), { recursive: true });
  const temp = `${local}.${randomUUID()}.partial`;
  try {
    await bucketFile(storageKey).download({ destination: temp });
    await rename(temp, local);
    return local;
  } finally {
    await rm(temp, { force: true });
  }
}
