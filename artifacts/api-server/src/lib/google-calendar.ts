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
} from "./google-oauth";
import { meetEventBody, meetUrlOf, type GoogleEvent, type MeetEventRequest } from "./google-meet-event";

/**
 * Creates Google Calendar events with Meet links on a user's own calendar, using the
 * refresh token stored when they granted the calendar.events scope.
 */

const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
/** Refresh a little before Google's expiry so a request never starts with a token about to lapse. */
const EXPIRY_MARGIN_MS = 60_000;

export class CalendarNotConnectedError extends Error {}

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

async function calendarFetch(token: string, url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 401 || response.status === 403) {
    const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(`Google Calendar refused the request (HTTP ${response.status}): ${body.error?.message ?? "no detail"}`);
  }
  if (!response.ok) throw new Error(`Google Calendar request failed (HTTP ${response.status}).`);
  return response.json() as Promise<GoogleEvent>;
}

/** Creates the event, invites the attendees by email and returns its Meet link. */
export async function createMeetEvent(userId: string, request: MeetEventRequest) {
  const token = await calendarAccessToken(userId);
  const params = new URLSearchParams({ conferenceDataVersion: "1", sendUpdates: "all" });
  let event = await calendarFetch(token, `${EVENTS_URL}?${params}`, {
    method: "POST",
    body: JSON.stringify(meetEventBody(request)),
  });
  // Meet links are usually ready at once; if Google is still creating one, check again briefly.
  for (let attempt = 0; !meetUrlOf(event) && attempt < 3; attempt += 1) {
    if (event.conferenceData?.createRequest?.status?.statusCode === "failure") break;
    await new Promise((resolve) => setTimeout(resolve, 700));
    event = await calendarFetch(token, `${EVENTS_URL}/${encodeURIComponent(event.id)}`);
  }
  const meetingUrl = meetUrlOf(event);
  if (!meetingUrl) throw new Error("Google Calendar created the event without a Meet link.");
  return { meetingUrl, eventUrl: event.htmlLink ?? "https://calendar.google.com/calendar", eventId: event.id };
}
