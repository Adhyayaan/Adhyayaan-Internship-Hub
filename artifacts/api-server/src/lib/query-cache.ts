import { createHash } from "node:crypto";
import { logger } from "./logger";
import { limitsRedis } from "./redis";

/**
 * A read-through cache in Redis for database reads that are the same for every learner. Best effort: when Redis is
 * off, down or refuses, the read goes to the database as before. Writers call invalidateCache(namespace), which
 * bumps the namespace's generation so every replica stops using the old entries at once; the TTL clears them out.
 * QUERY_CACHE=off turns it off without a code change.
 * Never cache anything per learner or anything an authorisation check depends on.
 */
// Redis is small (256 MB) and never evicts (deploy/redis/redis.conf); the rate limits share it. Keep keys bounded.
const MAX_BYTES = 2 * 1024 * 1024; // shortcut: larger results are not cached; page them if a namespace outgrows this
let lastWarn = 0;

function warn(error: unknown) {
  if (Date.now() - lastWarn < 5 * 60_000) return;
  lastWarn = Date.now();
  logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Query cache unavailable; reading the database");
}

function readyRedis() {
  if (process.env.QUERY_CACHE === "off") return null;
  const redis = limitsRedis();
  // Never wait for a connection: a cache that is not ready is skipped.
  return redis?.status === "ready" ? redis : null;
}

// Dates survive the round trip (Drizzle timestamp columns); JSON alone would hand back strings.
export function encode(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, current) {
    const raw = this[key];
    return raw instanceof Date ? { $date: raw.getTime() } : current;
  });
}
export function decode<T>(text: string): T {
  return JSON.parse(text, (_key, value) =>
    value && typeof value === "object" && typeof value.$date === "number" && Object.keys(value).length === 1 ? new Date(value.$date) : value) as T;
}

export async function cached<T>(namespace: string, key: unknown, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const redis = readyRedis();
  if (!redis) return load();
  let entry: string;
  try {
    const generation = (await redis.get(`qc:gen:${namespace}`)) ?? "0";
    entry = `qc:${namespace}:${generation}:${createHash("sha256").update(JSON.stringify(key)).digest("base64url")}`;
    const hit = await redis.get(entry);
    if (hit !== null) return decode<T>(hit);
  } catch (error) {
    warn(error);
    return load();
  }
  const value = await load();
  const text = encode(value);
  if (text.length <= MAX_BYTES) void redis.set(entry, text, "EX", ttlSeconds).catch(warn);
  return value;
}

/** Call after a write to anything the namespace caches. Entries already read stay correct only until this runs. */
export async function invalidateCache(namespace: string) {
  const redis = readyRedis();
  if (redis) await redis.incr(`qc:gen:${namespace}`).catch(warn);
}
