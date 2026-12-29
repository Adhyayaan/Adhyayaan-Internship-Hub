import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { ClientRateLimitInfo, Options, Store } from "express-rate-limit";
import { sql } from "drizzle-orm";
import { aiActiveRequests, db, mailQuotaDays, serviceRateLimits } from "@workspace/db";
import { logger } from "./logger";
import { limitsRedis, readyLimitsRedis } from "./redis";

/**
 * What a limiter does when its counter store fails.
 *  open:   let the request through. For cheap routes, where the limit only slows abuse.
 *  strict: count in Postgres when Redis fails, and refuse (503) when that fails too. For sign-in, sign-up codes
 *          (OTP emails), password resets and paid AI calls: a Redis outage must not switch their limits off.
 */
type FailurePolicy = "open" | "strict";
const SIGN_IN_DOWN = "Signing in is briefly unavailable. Please try again in a minute.";
const AI_DOWN = "AI help is briefly unavailable. Please try again in a minute.";
export const LIMITER_POLICIES: Record<string, { policy: FailurePolicy; unavailable?: string }> = {
  auth: { policy: "strict", unavailable: SIGN_IN_DOWN },
  "auth-login": { policy: "strict", unavailable: SIGN_IN_DOWN },
  "auth-register": { policy: "strict", unavailable: SIGN_IN_DOWN },
  "auth-code": { policy: "strict", unavailable: SIGN_IN_DOWN },
  "auth-reset": { policy: "strict", unavailable: SIGN_IN_DOWN },
  ai: { policy: "strict", unavailable: AI_DOWN },
  "adhya-agent": { policy: "strict", unavailable: AI_DOWN },
  speech: { policy: "strict", unavailable: AI_DOWN },
  "live-start": { policy: "strict", unavailable: AI_DOWN },
  "live-report": { policy: "strict", unavailable: AI_DOWN },
  "guide-note": { policy: "open" },
  "study-media": { policy: "open" },
  "study-video": { policy: "open" },
  "reels-like": { policy: "open" },
  "reels-track": { policy: "open" },
  "reels-comment": { policy: "open" },
};

/** Refusal when no store can count: the error handler answers it with its status and message. */
export class LimitsUnavailable extends Error {
  readonly status = 503;
  constructor(message: string) { super(message); }
}

// One round trip: count, start the window on the first hit (or if a key somehow lost its expiry), report what is left.
const INCREMENT = `local hits = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {hits, ttl}`;
const DECREMENT = `if redis.call('EXISTS', KEYS[1]) == 1 and tonumber(redis.call('GET', KEYS[1])) > 0 then return redis.call('DECR', KEYS[1]) end return 0`;

async function postgresIncrement(key: string, windowMs: number): Promise<ClientRateLimitInfo> {
  const { rows } = await db.execute<{ hits: number; reset_at: Date | string }>(sql`
    insert into ${serviceRateLimits} (key, hits, reset_at)
    values (${key}, 1, now() + make_interval(secs => ${windowMs / 1000}))
    on conflict (key) do update set
      hits = case when ${serviceRateLimits.resetAt} <= now() then 1 else ${serviceRateLimits.hits} + 1 end,
      reset_at = case when ${serviceRateLimits.resetAt} <= now() then excluded.reset_at else ${serviceRateLimits.resetAt} end
    returning hits, reset_at`);
  const row = rows[0]!;
  return { totalHits: Number(row.hits), resetTime: new Date(row.reset_at) };
}

/**
 * express-rate-limit counts shared by every process and replica that serves a route: in Redis when REDIS_URL is
 * set, otherwise in Postgres. A Postgres fallback during a Redis outage starts its windows afresh; the limit
 * still holds.
 */
export function sharedStore(name: string): Store {
  const rule = LIMITER_POLICIES[name];
  if (!rule) throw new Error(`Rate limiter ${name} has no failure policy in LIMITER_POLICIES.`);
  let windowMs = 60_000;
  const keyOf = (key: string) => `${name}:${key}`;
  const redisKey = (key: string) => `rl:${keyOf(key)}`;
  const failed = (error: unknown, store: string): ClientRateLimitInfo => {
    const err = error instanceof Error ? error.message : String(error);
    if (rule.policy === "strict") {
      logger.error({ limiter: name, store, err }, "No rate limit store available; request refused");
      throw new LimitsUnavailable(rule.unavailable ?? "This is briefly unavailable. Please try again in a minute.");
    }
    logger.warn({ limiter: name, store, err }, "Rate limit store unavailable; request allowed");
    return { totalHits: 0, resetTime: new Date(Date.now() + windowMs) };
  };
  return {
    localKeys: false,
    prefix: name,
    init(options: Options) { windowMs = options.windowMs; },
    async increment(key: string): Promise<ClientRateLimitInfo> {
      const redis = await readyLimitsRedis();
      if (redis) {
        try {
          const [hits, ttl] = await redis.eval(INCREMENT, 1, redisKey(key), windowMs) as [number, number];
          return { totalHits: hits, resetTime: new Date(Date.now() + ttl) };
        } catch (error) {
          if (rule.policy === "open") return failed(error, "redis");
          logger.warn({ limiter: name, err: error instanceof Error ? error.message : String(error) }, "Redis unavailable; counting in Postgres");
        }
      }
      try { return await postgresIncrement(keyOf(key), windowMs); } catch (error) { return failed(error, "postgres"); }
    },
    async decrement(key: string) {
      const redis = limitsRedis();
      if (redis) await redis.eval(DECREMENT, 1, redisKey(key)).catch(() => {});
      await db.execute(sql`update ${serviceRateLimits} set hits = greatest(hits - 1, 0) where key = ${keyOf(key)}`).catch(() => {});
    },
    async resetKey(key: string) {
      const redis = limitsRedis();
      if (redis) await redis.del(redisKey(key)).catch(() => {});
      await db.execute(sql`delete from ${serviceRateLimits} where key = ${keyOf(key)}`).catch(() => {});
    },
  };
}

/** Removes expired counters. Run occasionally; expired rows are already ignored. */
export async function pruneRateLimits() {
  await db.execute(sql`delete from ${serviceRateLimits} where reset_at < now() - interval '1 hour'`);
}

/** Counts one email against today's shared budget (UTC day). False when the budget for this kind of email is spent. */
export async function claimMailQuota(cap: number, now = new Date()): Promise<boolean> {
  if (cap <= 0) return false;
  const day = now.toISOString().slice(0, 10);
  const { rows } = await db.execute(sql`
    insert into ${mailQuotaDays} (day, sent) values (${day}, 1)
    on conflict (day) do update set sent = ${mailQuotaDays.sent} + 1 where ${mailQuotaDays.sent} < ${cap}
    returning sent`);
  return rows.length > 0;
}

const LOCK_MS = 5 * 60_000;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

type Claim = { release: () => Promise<unknown> } | null;

async function redisClaim(id: string): Promise<Claim> {
  const redis = (await readyLimitsRedis())!;
  const key = `ai-lock:${id}`;
  const token = randomUUID();
  if (await redis.set(key, token, "PX", LOCK_MS, "NX") !== "OK") return null;
  return { release: () => redis.eval(RELEASE, 1, key, token) };
}
async function postgresClaim(id: string): Promise<Claim> {
  // The claim's exact timestamp as text: a JavaScript Date would drop the microseconds and never match again.
  const { rows } = await db.execute<{ claim: string }>(sql`
    insert into ${aiActiveRequests} (user_id, expires_at) values (${id}, now() + interval '5 minutes')
    on conflict (user_id) do update set expires_at = excluded.expires_at where ${aiActiveRequests.expiresAt} < now()
    returning expires_at::text as claim`);
  if (!rows.length) return null;
  const claimed = rows[0]!.claim;
  // Only this request's claim: a later request may already hold a fresh one.
  return { release: () => db.execute(sql`delete from ${aiActiveRequests} where user_id = ${id} and expires_at = ${claimed}::timestamptz`) };
}
/** Redis when configured; Postgres when Redis fails; LimitsUnavailable when both do (AI calls fail closed). */
async function claimAiSlot(id: string): Promise<Claim> {
  if (limitsRedis()) {
    try { return await redisClaim(id); } catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Redis unavailable; AI lock taken in Postgres");
    }
  }
  try { return await postgresClaim(id); } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : String(error) }, "No store for the AI lock; request refused");
    throw new LimitsUnavailable(AI_DOWN);
  }
}

/** One AI request at a time per learner, across every service. A claim expires after 5 minutes if its process dies. */
export async function oneAtATime(req: Request, res: Response, next: NextFunction) {
  const id = req.learner!.id;
  let claim: Claim;
  try {
    claim = await claimAiSlot(id);
    // The previous request's release may still be landing; give it a moment.
    for (let retry = 0; !claim && retry < 2; retry++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      claim = await claimAiSlot(id);
    }
  } catch (error) { next(error); return; }
  if (!claim) {
    res.status(429).json({ error: "Your previous AI request is still being prepared. Please wait for it to finish." });
    return;
  }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    void claim.release().catch(() => {});
  };
  res.once("finish", release);
  res.once("close", release);
  next();
}
