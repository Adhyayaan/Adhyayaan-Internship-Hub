import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { externalSideEffectsOff } from "./side-effects";

/**
 * Google sign-in (OAuth 2.0 authorization code flow with PKCE).
 *
 * Configuration:
 * - GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: a "Web application" OAuth client from Google Cloud Console.
 * - GOOGLE_REDIRECT_URI (optional): defaults to `${PUBLIC_APP_ORIGIN}/api/auth/google/callback`. It must be
 *   listed exactly under "Authorized redirect URIs" for the OAuth client.
 * Tokens and the short-lived sign-in state are encrypted with a key derived from SESSION_SECRET.
 */

export const GOOGLE_BASE_SCOPES = ["openid", "email", "profile"];
/** Lets the API create Calendar events with Google Meet links for a guide's sessions. */
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const OAUTH_STATE_COOKIE = "adhyayaan_oauth";
export const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;

/** signin: sign in or sign up. link: add Google to the signed-in account. calendar: also grant Calendar access. */
export type GoogleIntent = "signin" | "link" | "calendar";
export const GOOGLE_INTENTS: readonly GoogleIntent[] = ["signin", "link", "calendar"];

export interface OAuthState {
  state: string;
  verifier: string;
  next: string;
  intent: GoogleIntent;
  expiresAt: number;
  /** Set when the phone app started the sign-in: the session comes back in an app link, checked against this nonce. */
  client?: "mobile";
  nonce?: string;
}

/** A random value the app makes per sign-in; the return link must echo it or the app ignores the link. */
export function validMobileNonce(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value) ? value : null;
}

export interface GoogleTokens {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !process.env.SESSION_SECRET) return null;
  return { clientId, clientSecret };
}

export function googleRedirectUri(req: Request) {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (configured) return configured;
  const origin = process.env.PUBLIC_APP_ORIGIN?.trim() || `${req.protocol}://${req.get("x-forwarded-host") ?? req.get("host")}`;
  return `${origin.replace(/\/$/, "")}/api/auth/google/callback`;
}

/** Only same-site relative paths are allowed after sign-in, so the flow cannot redirect elsewhere. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (value.length > 500 || /[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

/* ---------------------------------------------------------------- */
/* Encryption (AES-256-GCM)                                          */
/* ---------------------------------------------------------------- */

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required for Google sign-in.");
  return createHash("sha256").update(`adhyayaan:google-oauth:${secret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url")).join(".");
}

export function decryptSecret(sealed: string): string | null {
  try {
    const [iv, tag, body] = sealed.split(".").map((part) => Buffer.from(part, "base64url"));
    if (!iv || !tag || !body) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- */
/* Authorization request                                             */
/* ---------------------------------------------------------------- */

export function createOAuthState(next: string, intent: GoogleIntent): OAuthState {
  return {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    next: safeNextPath(next),
    intent,
    expiresAt: Date.now() + OAUTH_STATE_MAX_AGE_MS,
  };
}

export function sealOAuthState(state: OAuthState) {
  return encryptSecret(JSON.stringify(state));
}

export function openOAuthState(sealed: unknown): OAuthState | null {
  if (typeof sealed !== "string" || sealed.length > 2000) return null;
  const plain = decryptSecret(sealed);
  if (!plain) return null;
  try {
    const parsed = JSON.parse(plain) as OAuthState;
    if (typeof parsed.state !== "string" || typeof parsed.verifier !== "string" || parsed.expiresAt < Date.now()) return null;
    if (!GOOGLE_INTENTS.includes(parsed.intent)) return null;
    return { ...parsed, next: safeNextPath(parsed.next) };
  } catch {
    return null;
  }
}

export function stateMatches(expected: string, received: unknown) {
  if (typeof received !== "string") return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function googleAuthorizationUrl(req: Request, state: OAuthState, options: { loginHint?: string } = {}) {
  const config = googleConfig();
  if (!config) throw new Error("Google sign-in is not configured.");
  const challenge = createHash("sha256").update(state.verifier).digest("base64url");
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: googleRedirectUri(req),
    response_type: "code",
    scope: (state.intent === "calendar" ? [...GOOGLE_BASE_SCOPES, GOOGLE_CALENDAR_SCOPE] : GOOGLE_BASE_SCOPES).join(" "),
    state: state.state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    include_granted_scopes: "true",
  });
  if (state.intent === "calendar") {
    // A refresh token is needed to create meetings later without the guide present.
    params.set("access_type", "offline");
    params.set("prompt", "consent");
  } else {
    params.set("prompt", "select_account");
  }
  if (options.loginHint) params.set("login_hint", options.loginHint);
  return `${AUTH_URL}?${params.toString()}`;
}

/* ---------------------------------------------------------------- */
/* Token exchange and profile                                        */
/* ---------------------------------------------------------------- */

export async function exchangeGoogleCode(req: Request, code: string, verifier: string): Promise<GoogleTokens> {
  return tokenForCode({ code, redirect_uri: googleRedirectUri(req), code_verifier: verifier });
}

/** Thrown when Google refuses an authorization code (wrong client, already used or expired), so the caller can answer 400. */
export class GoogleCodeRejectedError extends Error {}

/**
 * The phone app's Google SDK (requested with offlineAccess for this web client) hands the server a one-time code.
 * Such codes carry no redirect URI and no PKCE verifier; only this server's client secret can redeem them.
 */
export async function exchangeNativeGoogleCode(code: string): Promise<GoogleTokens> {
  return tokenForCode({ code, redirect_uri: "" });
}

async function tokenForCode(params: Record<string, string>): Promise<GoogleTokens> {
  const config = googleConfig();
  if (!config) throw new Error("Google sign-in is not configured.");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 400) throw new GoogleCodeRejectedError("Google did not accept the sign-in code.");
  if (!response.ok) throw new Error(`Google token exchange failed (HTTP ${response.status}).`);
  const tokens = await response.json() as GoogleTokens;
  if (!tokens.access_token) throw new Error("Google did not return an access token.");
  return tokens;
}

/** Thrown when Google no longer accepts a refresh token (revoked access, password change, or a test-mode token expiry). */
export class GoogleGrantRevokedError extends Error {}

export async function refreshGoogleAccessToken(refreshToken: string): Promise<GoogleTokens> {
  const config = googleConfig();
  if (!config) throw new Error("Google sign-in is not configured.");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (body.error === "invalid_grant") throw new GoogleGrantRevokedError("Google Calendar access was revoked.");
    throw new Error(`Google token refresh failed (HTTP ${response.status}).`);
  }
  const tokens = await response.json() as GoogleTokens;
  if (!tokens.access_token) throw new Error("Google did not return an access token.");
  return tokens;
}

export async function fetchGoogleProfile(accessToken: string): Promise<GoogleProfile> {
  const response = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google profile request failed (HTTP ${response.status}).`);
  const body = await response.json() as { sub?: string; email?: string; email_verified?: boolean | string; name?: string };
  if (!body.sub || !body.email) throw new Error("Google did not share an email address.");
  return {
    sub: body.sub,
    email: body.email.toLowerCase().trim(),
    emailVerified: body.email_verified === true || body.email_verified === "true",
    name: (body.name ?? "").trim() || body.email.split("@")[0]!,
  };
}

/** Best effort: asks Google to drop the grant. Unlinking goes ahead even if Google cannot be reached. */
export async function revokeGoogleToken(token: string) {
  if (externalSideEffectsOff()) return;
  try {
    await fetch(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // The link is removed locally either way; the user can also remove access at myaccount.google.com.
  }
}

export function grantedScopes(tokens: GoogleTokens, previous = ""): string {
  return [...new Set([...previous.split(" "), ...(tokens.scope ?? "").split(" ")].filter(Boolean))].sort().join(" ");
}

export function hasCalendarScope(scopes: string) {
  return scopes.split(" ").includes(GOOGLE_CALENDAR_SCOPE);
}
