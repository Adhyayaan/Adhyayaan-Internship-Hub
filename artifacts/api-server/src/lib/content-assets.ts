import { createHash } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { objectStorageClient } from "./app-storage-client";

/** Study-book image names: lower-case words and hyphens, one image extension. */
export const CONTENT_IMAGE_NAME = /^[a-z0-9-]+\.(?:svg|webp|png|jpe?g)$/;
const TYPES: Record<string, string> = { svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

export const contentImageType = (name: string) => TYPES[name.split(".").pop() ?? ""] ?? null;

// Same storage choice as chat files: local disk unless App Storage is configured.
function useLocalDisk() {
  const provider = process.env.STORAGE_PROVIDER;
  return provider === "local" || (!provider && !process.env.PRIVATE_OBJECT_DIR);
}

function localPath(storageKey: string) {
  const root = process.env.LOCAL_STORAGE_ROOT || (process.env.NODE_ENV === "production" ? "/var/lib/adhyayaan/storage" : resolve(".local", "storage"));
  return join(root, storageKey);
}

function bucketFile(storageKey: string) {
  const [bucketName, ...prefix] = (process.env.PRIVATE_OBJECT_DIR ?? "").replace(/^\/+|\/+$/g, "").split("/");
  if (!bucketName) throw new Error("Private App Storage is not configured.");
  return objectStorageClient.bucket(bucketName).file([...prefix, storageKey].filter(Boolean).join("/"));
}

/** Stores the bytes under their hash, so a changed image never overwrites the old one mid-request. */
export async function putContentImage(name: string, bytes: Buffer) {
  const contentType = contentImageType(name);
  if (!CONTENT_IMAGE_NAME.test(name) || !contentType) throw new Error(`Invalid image name: ${name}`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const storageKey = `content/${sha256}.${name.split(".").pop()}`;
  if (useLocalDisk()) {
    const path = localPath(storageKey);
    await mkdir(join(path, ".."), { recursive: true, mode: 0o750 });
    await writeFile(`${path}.${process.pid}.tmp`, bytes, { mode: 0o640 });
    await rename(`${path}.${process.pid}.tmp`, path);
  } else {
    await bucketFile(storageKey).save(bytes, { contentType, resumable: false });
  }
  return { name, contentType, size: bytes.length, sha256, storageKey };
}

export async function readContentImage(storageKey: string): Promise<Buffer> {
  if (useLocalDisk()) return readFile(localPath(storageKey));
  const [bytes] = await bucketFile(storageKey).download();
  return bytes;
}

/** Whether this server's storage holds the bytes (a database row may have been seeded from another machine). */
export async function contentImageStored(storageKey: string): Promise<boolean> {
  if (useLocalDisk()) return access(localPath(storageKey)).then(() => true, () => false);
  const [exists] = await bucketFile(storageKey).exists();
  return exists;
}
