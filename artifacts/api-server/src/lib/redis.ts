import { once } from "node:events";
import { readFileSync } from "node:fs";
import { Redis } from "ioredis";
import { logger } from "./logger";

/**
 * The Redis used for rate limits, the AI lock (phase 5) and the query cache (query-cache.ts). Redis is a coordinator here, never a system of record:
 * nothing is lost when it restarts. REDIS_URL turns it on; LIMIT_STORE=postgres switches back to the Postgres
 * store without a code change (the phase 5 rollback). Commands fail fast instead of queueing while it is down, so
 * each limiter's failure policy (shared-limits.ts) decides at once what happens.
 * Across hosts use rediss:// with REDIS_TLS_CA, the internal CA (deploy/pki/internal-ca.sh) that signed Redis's certificate.
 */
let client: Redis | null | undefined;
let lastErrorLog = 0;

export function limitsRedis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.REDIS_URL;
  if (!url || process.env.LIMIT_STORE === "postgres") return (client = null);
  client = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    commandTimeout: Number(process.env.REDIS_COMMAND_TIMEOUT_MS ?? 250),
    connectTimeout: 2_000,
    retryStrategy: (attempt) => Math.min(attempt * 250, 2_000),
    ...(url.startsWith("rediss://") && process.env.REDIS_TLS_CA
      ? { tls: { ca: readFileSync(process.env.REDIS_TLS_CA), minVersion: "TLSv1.3" as const } }
      : {}),
  });
  client.on("error", (error: Error) => {
    if (Date.now() - lastErrorLog < 30_000) return;
    lastErrorLog = Date.now();
    logger.warn({ err: error.message }, "Redis unavailable; limiters follow their failure policies");
  });
  return client;
}

/**
 * The client, once it can take commands. Only the first connection is waited for (briefly), so a process that
 * has just started does not split its counts between Redis and the Postgres fallback; during an outage
 * ("reconnecting") commands fail at once.
 */
export async function readyLimitsRedis(): Promise<Redis | null> {
  const redis = limitsRedis();
  if (redis && (redis.status === "wait" || redis.status === "connecting" || redis.status === "connect")) {
    const timer = new AbortController();
    await Promise.race([once(redis, "ready", { signal: timer.signal }).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1_000))]);
    timer.abort();
  }
  return redis;
}

export async function closeLimitsRedis() {
  if (client) await client.quit().catch(() => client?.disconnect());
  client = undefined;
}
