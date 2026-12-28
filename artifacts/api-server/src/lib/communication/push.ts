import { createSign } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db, pushDevices } from "@workspace/db";
import { logger } from "../logger";
import { externalSideEffectsOff } from "../side-effects";
import { fcmMessage, readServiceAccount, tokenIsDead, type PushNotice, type ServiceAccount } from "./push-format";

/*
 * Push notifications to the phone app through Firebase Cloud Messaging (HTTP v1). Every notification the store
 * creates is also pushed to the recipient's registered phones. Best effort: the in-app list stays the record,
 * so a failed push is logged, never retried. Off when FCM_SERVICE_ACCOUNT is unset or EXTERNAL_SIDE_EFFECTS=off.
 * shortcut: Android only (the app registers FCM tokens); iOS needs APNs set up in Firebase and the app's FCM token.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`FCM access token request failed (HTTP ${response.status}).`);
  const body = await response.json() as { access_token: string; expires_in?: number };
  cached = { token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/** Pushes each notification to its recipient's phones. Never throws. */
export async function pushNotifications(notices: (PushNotice & { recipientId: string })[]): Promise<void> {
  const account = readServiceAccount(process.env.FCM_SERVICE_ACCOUNT);
  if (!account || externalSideEffectsOff() || !notices.length) return;
  try {
    // A thousand people per query: an announcement to everyone must stay under Postgres's parameter limit.
    const recipients = [...new Set(notices.map((n) => n.recipientId))];
    const devices = [];
    for (let i = 0; i < recipients.length; i += 1000) {
      devices.push(...await db.select({ token: pushDevices.token, userId: pushDevices.userId }).from(pushDevices)
        .where(inArray(pushDevices.userId, recipients.slice(i, i + 1000))));
    }
    if (!devices.length) return;
    const byUser = new Map<string, typeof devices>();
    for (const d of devices) byUser.set(d.userId, [...(byUser.get(d.userId) ?? []), d]);
    const jobs = notices.flatMap((n) => (byUser.get(n.recipientId) ?? []).map((d) => ({ token: d.token, notice: n })));
    const bearer = await accessToken(account);
    const dead: string[] = [];
    const url = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;
    // A few at a time, so a platform announcement to everyone does not open thousands of requests at once.
    for (let i = 0; i < jobs.length; i += 10) {
      await Promise.all(jobs.slice(i, i + 10).map(async ({ token, notice }) => {
        try {
          const response = await fetch(url, {
            method: "POST",
            headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
            body: JSON.stringify(fcmMessage(token, notice)),
            signal: AbortSignal.timeout(10_000),
          });
          if (response.ok) return;
          const body = await response.json().catch(() => null);
          if (tokenIsDead(response.status, body)) dead.push(token);
          else logger.warn({ status: response.status, type: notice.type }, "Push notification was not sent");
        } catch (error) {
          logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Push notification request failed");
        }
      }));
    }
    for (let i = 0; i < dead.length; i += 1000) await db.delete(pushDevices).where(inArray(pushDevices.token, dead.slice(i, i + 1000)));
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error), count: notices.length }, "Could not push notifications");
  }
}
