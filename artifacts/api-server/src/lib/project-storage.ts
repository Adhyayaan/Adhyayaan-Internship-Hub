import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { File } from "@google-cloud/storage";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { objectStorageClient } from "./app-storage-client";
import { isAllowedProjectFile, sanitizeProjectFileName } from "./project-rules";

const SIDECAR_ENDPOINT = "http://127.0.0.1:1106";
const UPLOAD_TTL_MS = 15 * 60 * 1000;

export interface ProjectUploadClaims {
  targetId: string;
  userId: string;
  objectPath: string;
  fileName: string;
  contentType: string;
  size: number;
  expiresAt: number;
}

function storageLocation(objectPath: string) {
  if (!objectPath.startsWith("/objects/projects/")) {
    throw new Error("Invalid project file path.");
  }
  const objectId = objectPath.slice("/objects/projects/".length);
  if (!/^[0-9a-f-]{36}$/i.test(objectId)) {
    throw new Error("Invalid project file path.");
  }
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (!privateDir) throw new Error("Private App Storage is not configured.");
  const [bucketName, ...prefix] = privateDir.replace(/^\/+|\/+$/g, "").split("/");
  if (!bucketName) throw new Error("Private App Storage path is invalid.");
  return {
    bucketName,
    objectName: [...prefix, "projects", objectId].filter(Boolean).join("/"),
  };
}

function localPath(objectPath: string): string {
  const id = objectPath.match(/^\/objects\/projects\/([0-9a-f-]{36})$/i)?.[1];
  if (!id) throw new Error("Invalid project file path.");
  return join(process.env.LOCAL_STORAGE_ROOT ?? "/var/lib/adhyayaan/storage", "projects", id);
}
function localEnabled() { return process.env.STORAGE_PROVIDER === "local"; }
export async function saveLocalProjectUpload(claims: ProjectUploadClaims, body: Buffer) {
  if (!localEnabled() || body.length !== claims.size) throw new Error("Invalid upload size.");
  const path = localPath(claims.objectPath);
  await mkdir(join(path, ".."), { recursive: true, mode: 0o750 });
  await writeFile(path, body, { flag: "wx", mode: 0o600 });
}
function getFile(objectPath: string): File {
  const { bucketName, objectName } = storageLocation(objectPath);
  return objectStorageClient.bucket(bucketName).file(objectName);
}

function signClaims(claims: ProjectUploadClaims): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Project upload signing is not configured.");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyProjectUploadToken(
  token: string,
  expected: { targetId: string; userId: string },
): ProjectUploadClaims | null {
  try {
    const secret = process.env.SESSION_SECRET;
    if (!secret || token.length > 4096) return null;
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const expectedSignature = createHmac("sha256", secret).update(payload).digest();
    const actualSignature = Buffer.from(signature, "base64url");
    if (actualSignature.length !== expectedSignature.length
      || !timingSafeEqual(actualSignature, expectedSignature)) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ProjectUploadClaims;
    if (claims.targetId !== expected.targetId
      || claims.userId !== expected.userId
      || claims.expiresAt <= Date.now()
      || !claims.objectPath.startsWith("/objects/projects/")
      || !/^[0-9a-f-]{36}$/i.test(claims.objectPath.slice("/objects/projects/".length))
      || !isAllowedProjectFile(claims.fileName, claims.contentType, claims.size)) return null;
    return claims;
  } catch {
    return null;
  }
}

export async function createProjectUpload(
  input: { targetId: string; userId: string; fileName: string; contentType: string; size: number },
) {
  const contentType = input.contentType.trim().toLowerCase();
  if (!isAllowedProjectFile(input.fileName, contentType, input.size)) {
    throw new Error("Unsupported project file type or size.");
  }
  if (localEnabled()) {
    const expiresAt = Date.now() + UPLOAD_TTL_MS;
    const claims: ProjectUploadClaims = {
      ...input, contentType, fileName: sanitizeProjectFileName(input.fileName),
      objectPath: `/objects/projects/${randomUUID()}`, expiresAt,
    };
    const uploadToken = signClaims(claims);
    return { uploadUrl: `/api/projects/assignments/${input.targetId}/upload-content?token=${encodeURIComponent(uploadToken)}`, uploadToken, expiresAt: new Date(expiresAt) };
  }
  const { bucketName, objectName } = storageLocation(`/objects/projects/${randomUUID()}`);
  const expiresAt = Date.now() + UPLOAD_TTL_MS;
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
  if (!signed.ok) throw new Error("Could not create a private project upload link.");
  const result = await signed.json() as { signed_url?: string };
  if (typeof result.signed_url !== "string") throw new Error("Could not create a private project upload link.");
  const objectId = objectName.split("/").at(-1);
  if (!objectId) throw new Error("Could not create a private project upload path.");
  const claims: ProjectUploadClaims = {
    targetId: input.targetId,
    userId: input.userId,
    objectPath: `/objects/projects/${objectId}`,
    fileName: sanitizeProjectFileName(input.fileName),
    contentType,
    size: input.size,
    expiresAt,
  };
  return {
    uploadUrl: result.signed_url,
    uploadToken: signClaims(claims),
    expiresAt: new Date(expiresAt),
  };
}

export async function verifyUploadedProjectFile(claims: ProjectUploadClaims): Promise<boolean> {
  if (localEnabled()) {
    try { return (await stat(localPath(claims.objectPath))).size === claims.size; } catch { return false; }
  }
  const file = getFile(claims.objectPath);
  const [exists] = await file.exists();
  if (!exists) return false;
  const [metadata] = await file.getMetadata();
  return Number(metadata.size) === claims.size
    && (metadata.contentType ?? "").toLowerCase() === claims.contentType;
}

export async function projectObjectFile(objectPath: string) {
  if (localEnabled()) {
    const path = localPath(objectPath);
    try { if (!(await stat(path)).isFile()) return null; } catch { return null; }
    return { createReadStream: () => createReadStream(path), download: async (): Promise<[Buffer]> => [await readFile(path)] };
  }
  const file = getFile(objectPath);
  const [exists] = await file.exists();
  return exists ? file : null;
}

/** Removes a project file from wherever projectObjectFile would read it. A missing file counts as removed. */
export async function deleteProjectObject(objectPath: string): Promise<void> {
  if (localEnabled()) { await rm(localPath(objectPath), { force: true }); return; }
  await getFile(objectPath).delete({ ignoreNotFound: true });
}
