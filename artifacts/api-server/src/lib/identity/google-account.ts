import { and, eq } from "drizzle-orm";
import { db, oauthAccounts } from "@workspace/db";
import {
  GOOGLE_CALENDAR_SCOPE,
  GoogleGrantRevokedError,
  decryptSecret,
  encryptSecret,
  googleConfig,
  hasCalendarScope,
  refreshGoogleAccessToken,
  revokeGoogleToken,
} from "../google-oauth";
import { CalendarNotConnectedError } from "../google-calendar-errors";

/** Linked Google accounts (Identity). Other services get a short-lived calendar token over gRPC, never the refresh token. */

/** Refresh a little before Google's expiry so a request never starts with a token about to lapse. */
const EXPIRY_MARGIN_MS = 60_000;

async function googleAccount(userId: string) {
  const [account] = await db.select().from(oauthAccounts)
    .where(and(eq(oauthAccounts.userId, userId), eq(oauthAccounts.provider, "google"))).limit(1);
  return account ?? null;
}

export async function googleAccountStatus(user: { id: string; passwordHash: string }) {
  const available = googleConfig() !== null;
  const account = await googleAccount(user.id);
  return {
    available,
    linked: !!account,
    email: account?.email ?? null,
    calendarConnected: available && !!account?.refreshTokenEncrypted && hasCalendarScope(account.scopes),
    hasPassword: user.passwordHash !== "",
  };
}

/** Removes the Google link and asks Google to revoke the grant. */
export async function unlinkGoogleAccount(userId: string) {
  const account = await googleAccount(userId);
  if (!account) return;
  await db.delete(oauthAccounts).where(eq(oauthAccounts.id, account.id));
  const sealed = account.refreshTokenEncrypted ?? account.accessTokenEncrypted;
  const token = sealed ? decryptSecret(sealed) : null;
  if (token) await revokeGoogleToken(token);
}

/** Drops the calendar grant after Google rejects it, so the app asks the user to connect again. */
async function forgetCalendarGrant(accountId: string, scopes: string) {
  await db.update(oauthAccounts).set({
    scopes: scopes.split(" ").filter((scope) => scope && scope !== GOOGLE_CALENDAR_SCOPE).join(" "),
    accessTokenEncrypted: null,
    accessTokenExpiresAt: null,
    refreshTokenEncrypted: null,
    updatedAt: new Date(),
  }).where(eq(oauthAccounts.id, accountId));
}

export async function calendarAccessToken(userId: string): Promise<string> {
  if (!googleConfig()) throw new CalendarNotConnectedError("Google is not configured on this server.");
  const account = await googleAccount(userId);
  if (!account || !hasCalendarScope(account.scopes) || !account.refreshTokenEncrypted) {
    throw new CalendarNotConnectedError("Connect Google Calendar first.");
  }
  const current = account.accessTokenEncrypted ? decryptSecret(account.accessTokenEncrypted) : null;
  if (current && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() - EXPIRY_MARGIN_MS > Date.now()) {
    return current;
  }
  const refreshToken = decryptSecret(account.refreshTokenEncrypted);
  if (!refreshToken) {
    // The secret changed since the token was stored, so it can no longer be read.
    await forgetCalendarGrant(account.id, account.scopes);
    throw new CalendarNotConnectedError("Connect Google Calendar again.");
  }
  try {
    const tokens = await refreshGoogleAccessToken(refreshToken);
    await db.update(oauthAccounts).set({
      accessTokenEncrypted: encryptSecret(tokens.access_token),
      accessTokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000),
      ...(tokens.refresh_token ? { refreshTokenEncrypted: encryptSecret(tokens.refresh_token) } : {}),
      updatedAt: new Date(),
    }).where(eq(oauthAccounts.id, account.id));
    return tokens.access_token;
  } catch (error) {
    if (error instanceof GoogleGrantRevokedError) {
      await forgetCalendarGrant(account.id, account.scopes);
      throw new CalendarNotConnectedError("Google Calendar access was removed. Connect it again.");
    }
    throw error;
  }
}
