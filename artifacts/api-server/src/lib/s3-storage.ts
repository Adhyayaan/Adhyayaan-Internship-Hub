import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, type GetObjectCommandOutput } from "@aws-sdk/client-s3";
import type { Request, Response } from "express";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * S3 or S3-compatible storage. Configure with:
 *   S3_BUCKET (turns it on), S3_REGION, S3_ENDPOINT (omit for AWS itself), S3_FORCE_PATH_STYLE=true (most self-hosted servers),
 *   AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY (read by the SDK).
 * The bucket stays private: every byte goes through the API after its access check.
 */
export const s3Configured = () => !!process.env.S3_BUCKET;

let client: S3Client | undefined;
function s3() {
  client ??= new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    // Not every S3-compatible server accepts the SDK's default extra checksums.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    // requestTimeout is socket inactivity: a paused video player stops reading for a while.
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 120_000 },
    maxAttempts: 3,
  });
  return client;
}
const bucket = () => process.env.S3_BUCKET!;
const statusOf = (error: unknown) => (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;

export async function s3Put(key: string, body: Buffer, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType, ContentLength: body.length }));
}

/** Deletes an object; one that is already gone counts as deleted. */
export async function s3Delete(key: string) {
  try {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  } catch (error) {
    if (statusOf(error) !== 404) throw error;
  }
}

export async function s3Exists(key: string): Promise<boolean> {
  try {
    await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return true;
  } catch (error) {
    if (statusOf(error) === 404) return false;
    throw error;
  }
}

/** Status and headers for a (possibly partial) object, so video seeking works through the API. */
export function objectResponse(out: Pick<GetObjectCommandOutput, "ContentRange" | "ContentLength" | "ETag" | "LastModified">) {
  const headers: Record<string, string> = { "Accept-Ranges": "bytes" };
  if (out.ContentLength !== undefined) headers["Content-Length"] = String(out.ContentLength);
  if (out.ContentRange) headers["Content-Range"] = out.ContentRange;
  if (out.ETag) headers.ETag = out.ETag;
  if (out.LastModified) headers["Last-Modified"] = out.LastModified.toUTCString();
  return { status: out.ContentRange ? 206 : 200, headers };
}

/** Only a single byte range is passed on; anything else gets the whole object, as HTTP allows. */
export const singleRange = (value?: string) => (value && /^bytes=(\d+-\d*|-\d+)$/.test(value) ? value : undefined);

/** Largest slice one open-ended request ("bytes=N-") gets: a few seconds to a minute of lesson video. */
export const VIDEO_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * A player asks for "bytes=N-" (the rest of the file) and reads it as it plays. Answering with one bounded slice instead
 * keeps each request short; the 206's Content-Range tells the player where the slice ends, and it asks for the next one
 * as playback reaches it. Explicit ranges ("bytes=N-M") are honoured as asked.
 */
export function boundedRange(value: string | undefined, chunk = VIDEO_CHUNK_BYTES) {
  const range = singleRange(value);
  const open = range && /^bytes=(\d+)-$/.exec(range);
  return open ? `bytes=${open[1]}-${Number(open[1]) + chunk - 1}` : range;
}

/** Streams an object to the response, honouring Range and If-None-Match. The caller has already checked access. */
export async function sendS3Object(req: Request, res: Response, key: string, contentType: string, size: number) {
  const controller = new AbortController();
  // Bound the wait for S3 to answer; once bytes flow, only socket inactivity ends the request.
  const firstByte = setTimeout(() => controller.abort(), 15_000);
  res.on("close", () => controller.abort());
  let out: GetObjectCommandOutput;
  try {
    out = await s3().send(new GetObjectCommand({
      Bucket: bucket(), Key: key, Range: boundedRange(req.get("range")), IfNoneMatch: req.get("if-none-match") || undefined,
    }), { abortSignal: controller.signal });
  } catch (error) {
    const status = statusOf(error);
    if (status === 304) { res.status(304).end(); return; }
    if (status === 416) { res.status(416).set("Content-Range", `bytes */${size}`).end(); return; }
    if (res.destroyed) return;
    throw error;
  } finally {
    clearTimeout(firstByte);
  }
  const { status, headers } = objectResponse(out);
  res.status(status).set(headers).type(contentType);
  try {
    await pipeline(out.Body as Readable, res);
  } catch (error) {
    // A viewer seeking or leaving closes the connection mid-stream; that is not a failure.
    if (!res.destroyed || !controller.signal.aborted) req.log.warn({ err: error, key }, "Stream from S3 ended early");
  }
}
