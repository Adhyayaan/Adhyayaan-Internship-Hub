import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { sharedStore } from "../lib/shared-limits";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { db, learnerSessions, learners, oauthAccounts, passwordResetTokens, signupCodes, type Learner } from "@workspace/db";
import { and, count, eq, gt, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { RequestRegistrationCodeBody, RequestRegistrationCodeResponse, RegisterBody, LoginBody, GetSessionResponse, CompleteInitialPasswordChangeBody, CompleteProfileBody, RequestPasswordResetBody, CheckPasswordResetTokenBody, CheckPasswordResetTokenResponse, ResetPasswordBody, GetAuthProvidersResponse, SignInWithGoogleNativeBody, ConnectGoogleCalendarNativeBody, GetGoogleAccountResponse, DisconnectGoogleAccountResponse } from "@workspace/api-zod";
import { publicUser, hashPassword, verifyPassword } from "../lib/auth";
import { clearSession, createSession } from "../lib/identity/sessions";
import {
  GoogleCodeRejectedError, OAUTH_STATE_COOKIE, OAUTH_STATE_MAX_AGE_MS, createOAuthState, encryptSecret, exchangeGoogleCode, exchangeNativeGoogleCode, fetchGoogleProfile,
  googleAuthorizationUrl, googleConfig, grantedScopes, hasCalendarScope, openOAuthState, safeNextPath, sealOAuthState, stateMatches,
  validMobileNonce, type GoogleIntent, type GoogleProfile, type GoogleTokens, type OAuthState,
} from "../lib/google-oauth";
import { emitEvent, learnerDetails } from "../lib/events";
import { publishLearnerChange } from "../lib/identity/learner-events";
import { logger } from "../lib/logger";
import { googleAccountStatus, unlinkGoogleAccount } from "../lib/identity/google-account";
import { sendMail } from "../lib/mailer";
import { revokeRealtimeSessions } from "../lib/identity/realtime";
import {
  RESET_REQUESTED_MESSAGE, RESET_REQUESTS_PER_HOUR, RESET_TOKEN_TTL_MS, appOrigin, hashResetToken, isWellFormedResetToken,
  maskEmail, newResetToken, passwordChangedEmail, resetEmail, resetLink, signupCodeEmail, welcomeEmail,
} from "../lib/password-reset";
import {
  CODE_TTL_MS, MAX_CODE_ATTEMPTS, RESEND_COOLDOWN_MS, STUDYING_STAGES, hashSignupCode, newSignupCode, nextCodeSend, signupCodeMatches,
} from "../lib/signup-code";

const router: IRouter = Router();
const limiter = rateLimit({ store: sharedStore("auth"), windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please try again in 15 minutes." } });
/** Signup has its own budget, so failed codes cannot lock out sign-in from the same network. */
const registerLimiter = rateLimit({ store: sharedStore("auth-register"), windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please try again in 15 minutes." } });
/** Per network; the per-address cap and cooldown live in signup_codes. */
const codeLimiter = rateLimit({ store: sharedStore("auth-code"), windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many signup codes were requested from this network. Please try again in an hour." } });

const trimmed = (value: unknown) => typeof value === "string" ? value.trim() : value;
const normalEmail = (email: string) => email.toLowerCase().trim();

/** Sends the onboarding email after the reply; a failure never blocks sign-up. */
function sendWelcomeEmail(user: Learner): void {
  const origin = appOrigin();
  if (origin) void sendMail({ to: user.email, ...welcomeEmail(user.name, `${origin}/`) }, "welcome");
}

router.get("/auth/me", (req, res) => {
  res.json(GetSessionResponse.parse({ user: req.learner ? publicUser(req.learner) : null }));
});
router.post("/auth/register/code", codeLimiter, async (req, res): Promise<void> => {
  const parsed = RequestRegistrationCodeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid email address." }); return; }
  const email = normalEmail(parsed.data.email);
  const [existing] = await db.select({ id: learners.id }).from(learners).where(eq(learners.email, email)).limit(1);
  if (existing) { res.status(409).json({ error: "An account with this email already exists. Please sign in." }); return; }
  const origin = appOrigin();
  if (!origin) { logger.error("PUBLIC_APP_ORIGIN is not set; signup codes cannot be emailed"); res.status(503).json({ error: "We could not send the code. Please try again later." }); return; }

  const now = new Date();
  const [state] = await db.select().from(signupCodes).where(eq(signupCodes.email, email)).limit(1);
  const send = nextCodeSend(state, now);
  const wait = (seconds: number) => {
    res.set("Retry-After", String(seconds));
    res.status(429).json({ error: `Please wait ${seconds < 120 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`} before asking for another code.` });
  };
  if (!send.ok) { wait(send.retryAfterSeconds); return; }
  const code = newSignupCode();
  const values = {
    codeHash: hashSignupCode(email, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), attempts: 0,
    sendCount: send.sendCount, windowStartedAt: send.windowStartedAt, lastSentAt: now, requestedIp: req.ip ?? null,
  };
  // The cooldown check is repeated in the upsert, so two requests at once cannot both send.
  const [saved] = await db.insert(signupCodes).values({ email, ...values }).onConflictDoUpdate({
    target: signupCodes.email, set: values, setWhere: lte(signupCodes.lastSentAt, new Date(now.getTime() - RESEND_COOLDOWN_MS)),
  }).returning({ email: signupCodes.email });
  if (!saved) { wait(Math.ceil(RESEND_COOLDOWN_MS / 1000)); return; }

  const sent = await sendMail({ to: email, ...signupCodeEmail(code, `${origin}/register`) });
  if (!sent) {
    if (process.env.NODE_ENV === "production") { res.status(503).json({ error: "We could not send the code. Please try again in a few minutes." }); return; }
    // Local development often has no mail service; the code goes to the server log instead.
    logger.warn({ email: maskEmail(email), code }, "Signup code not emailed (development): use the code from this log");
  }
  res.status(202).json(RequestRegistrationCodeResponse.parse({
    message: `We sent a 6-digit code to ${maskEmail(email)}. It works for 10 minutes. Check your spam folder too.`,
    resendAfterSeconds: Math.ceil(RESEND_COOLDOWN_MS / 1000), expiresInSeconds: Math.ceil(CODE_TTL_MS / 1000),
  }));
});

router.post("/auth/register", registerLimiter, async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse({ ...req.body, name: trimmed(req.body?.name), college: trimmed(req.body?.college), discipline: trimmed(req.body?.discipline), code: trimmed(req.body?.code) });
  if (!parsed.success) { res.status(400).json({ error: "Enter your name, a valid email, a password of 10–128 characters, your current status, your course or qualification, and the 6-digit code." }); return; }
  const data = parsed.data;
  if (STUDYING_STAGES.has(data.lifeStage) && data.college.length < 2) { res.status(400).json({ error: "Enter the name of your school, college or university." }); return; }
  const email = normalEmail(data.email);

  // Each check uses up one try, atomically, so parallel guesses cannot get past the limit.
  const [pending] = await db.update(signupCodes).set({ attempts: sql`${signupCodes.attempts} + 1` })
    .where(and(eq(signupCodes.email, email), lt(signupCodes.attempts, MAX_CODE_ATTEMPTS), gt(signupCodes.expiresAt, new Date())))
    .returning();
  if (!pending || !signupCodeMatches(email, data.code, pending.codeHash)) {
    const left = pending ? MAX_CODE_ATTEMPTS - pending.attempts : 0;
    res.status(400).json({ error: left > 0 ? `That code is not right. You have ${left} ${left === 1 ? "try" : "tries"} left.` : "This code has expired or was entered wrongly too many times. Ask for a new code." });
    return;
  }

  const passwordHash = await hashPassword(data.password);
  const user = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(learners).values({
      id: randomUUID(), name: data.name, email, passwordHash,
      lifeStage: data.lifeStage, college: data.college, discipline: data.discipline, assessmentRequired: true,
    }).onConflictDoNothing({ target: learners.email }).returning();
    if (inserted) {
      await emitEvent(tx, { type: "learner.registered", learnerId: inserted.id, key: inserted.id, payload: learnerDetails(inserted) });
      await publishLearnerChange(tx, inserted.id);
    }
    return inserted;
  });
  await db.delete(signupCodes).where(eq(signupCodes.email, email));
  if (!user) { res.status(409).json({ error: "An account with this email already exists. Please sign in." }); return; }
  await createSession(req, res, user.id);
  res.status(201).json(GetSessionResponse.parse({ user: publicUser(user) }));
  sendWelcomeEmail(user);
});
router.post("/auth/login", limiter, async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Please enter a valid email and password." }); return; }
  const [user] = await db.select().from(learners).where(eq(learners.email, parsed.data.email.toLowerCase().trim())).limit(1);
  // A dummy hash performs equivalent work when the email is unknown.
  const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? `${"0".repeat(32)}:${"0".repeat(128)}`);
  if (!user || !valid) { res.status(401).json({ error: "The email or password is incorrect." }); return; }
  const token = await createSession(req, res, user.id);
  // Native apps cannot read the httpOnly cookie, so they get the token in the body (opt-in; web stays cookie-only).
  const body = GetSessionResponse.parse({ user: publicUser(user) });
  res.json(req.get("x-client") === "mobile" ? { ...body, sessionToken: token } : body);
});
router.post("/auth/initial-password", limiter, async (req, res): Promise<void> => {
  if (!req.learner) { res.status(401).json({ error: "Please sign in first." }); return; }
  const parsed = CompleteInitialPasswordChangeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Use a new password of 10–128 characters." }); return; }
  if (!req.learner.mustChangePassword) {
    res.status(409).json({ error: "This account does not need an initial password change." });
    return;
  }
  if (await verifyPassword(parsed.data.newPassword, req.learner.passwordHash)) {
    res.status(400).json({ error: "Choose a password different from the temporary password." });
    return;
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const user = await db.transaction(async (tx) => {
    const [changed] = await tx.update(learners)
      .set({ passwordHash, mustChangePassword: false })
      .where(and(eq(learners.id, req.learner!.id), eq(learners.mustChangePassword, true)))
      .returning();
    if (changed) await publishLearnerChange(tx, changed.id);
    return changed;
  });
  if (!user) { res.status(409).json({ error: "The initial password was already changed. Sign in again." }); return; }
  await db.delete(learnerSessions).where(eq(learnerSessions.userId, user.id));
  await revokeRealtimeSessions(user.id);
  await createSession(req, res, user.id);
  res.json(GetSessionResponse.parse({ user: publicUser(user) }));
});
/* ------------------------------------------------------------------ */
/* Forgotten password                                                  */
/* ------------------------------------------------------------------ */

const resetLimiter = rateLimit({ store: sharedStore("auth-reset"), windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many reset requests. Please try again in 15 minutes." } });

/** Looks up the account and emails a link. Runs after the reply, so its timing says nothing about the account. */
async function sendResetLink(email: string, requestedIp: string | undefined): Promise<void> {
  const origin = appOrigin();
  if (!origin) {
    logger.error("PUBLIC_APP_ORIGIN is not set to an https origin, so password reset links cannot be sent");
    return;
  }
  const { token, tokenHash } = newResetToken();
  // Count and insert under a lock on the account row, so a burst of requests cannot pass the cap together.
  const user = await db.transaction(async (tx) => {
    const [found] = await tx.select().from(learners).where(eq(learners.email, email)).for("update").limit(1);
    if (!found) return null;
    const [recent] = await tx.select({ total: count() }).from(passwordResetTokens)
      .where(and(eq(passwordResetTokens.userId, found.id), gt(passwordResetTokens.createdAt, new Date(Date.now() - 60 * 60 * 1000))));
    if ((recent?.total ?? 0) >= RESET_REQUESTS_PER_HOUR) {
      logger.warn({ userId: found.id }, "Password reset limit reached for this account; no email sent");
      return null;
    }
    await tx.insert(passwordResetTokens).values({
      id: randomUUID(), userId: found.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS), requestedIp: requestedIp ?? null,
    });
    return found;
  });
  if (!user) return;
  await sendMail({ to: user.email, ...resetEmail(user.name, resetLink(origin, token)) });
}

router.post("/auth/password/forgot", resetLimiter, async (req, res): Promise<void> => {
  const parsed = RequestPasswordResetBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter the email address you use to sign in." }); return; }
  res.status(202).json({ message: RESET_REQUESTED_MESSAGE });
  void sendResetLink(parsed.data.email.toLowerCase().trim(), req.ip).catch((error) => {
    logger.error({ err: error instanceof Error ? error.message : String(error) }, "Could not create a password reset link");
  });
});

async function usableResetToken(token: string) {
  if (!isWellFormedResetToken(token)) return null;
  const [row] = await db.select({ token: passwordResetTokens, email: learners.email }).from(passwordResetTokens)
    .innerJoin(learners, eq(learners.id, passwordResetTokens.userId))
    .where(and(eq(passwordResetTokens.tokenHash, hashResetToken(token)), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

router.post("/auth/password/reset/check", limiter, async (req, res): Promise<void> => {
  const parsed = CheckPasswordResetTokenBody.safeParse(req.body);
  const row = parsed.success ? await usableResetToken(parsed.data.token) : null;
  res.set("Cache-Control", "no-store").json(CheckPasswordResetTokenResponse.parse({ valid: !!row, email: row ? maskEmail(row.email) : null }));
});

router.post("/auth/password/reset", limiter, async (req, res): Promise<void> => {
  const parsed = ResetPasswordBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Use a new password of 10–128 characters." }); return; }
  const invalid = "This reset link has expired or was already used. Ask for a new link.";
  if (!isWellFormedResetToken(parsed.data.token)) { res.status(400).json({ error: invalid }); return; }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const tokenHash = hashResetToken(parsed.data.token);
  const user = await db.transaction(async (tx) => {
    const [candidate] = await tx.select({ userId: passwordResetTokens.userId })
      .from(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, tokenHash)).limit(1);
    if (!candidate) return null;
    // All issuers and consumers take the account lock before changing any of its tokens.
    const [account] = await tx.select({ id: learners.id }).from(learners)
      .where(eq(learners.id, candidate.userId)).for("update").limit(1);
    if (!account) return null;
    const now = new Date();
    const [claimed] = await tx.update(passwordResetTokens).set({ usedAt: now })
      .where(and(eq(passwordResetTokens.tokenHash, tokenHash), eq(passwordResetTokens.userId, account.id),
        isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, now)))
      .returning();
    if (!claimed) return null;
    const [updated] = await tx.update(learners).set({ passwordHash, mustChangePassword: false })
      .where(eq(learners.id, claimed.userId)).returning();
    if (!updated) return null;
    await publishLearnerChange(tx, updated.id);
    await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, updated.id), ne(passwordResetTokens.id, claimed.id)));
    await tx.delete(learnerSessions).where(eq(learnerSessions.userId, updated.id));
    return updated;
  });
  if (!user) { res.status(400).json({ error: invalid }); return; }
  await revokeRealtimeSessions(user.id);
  await createSession(req, res, user.id);
  const origin = appOrigin();
  if (origin) void sendMail({ to: user.email, ...passwordChangedEmail(user.name, `${origin}/forgot-password`) });
  res.set("Cache-Control", "no-store").json(GetSessionResponse.parse({ user: publicUser(user) }));
});

/* ------------------------------------------------------------------ */
/* Google sign-in                                                      */
/* ------------------------------------------------------------------ */

router.get("/auth/providers", (_req, res) => {
  const config = googleConfig();
  res.json(GetAuthProvidersResponse.parse({ google: !!config, googleClientId: config?.clientId ?? null }));
});

router.get("/auth/google", async (req, res): Promise<void> => {
  if (!req.learner) { res.status(401).json({ error: "Please sign in first." }); return; }
  res.json(GetGoogleAccountResponse.parse(await googleAccountStatus(req.learner)));
});

router.delete("/auth/google", limiter, async (req, res): Promise<void> => {
  if (!req.learner) { res.status(401).json({ error: "Please sign in first." }); return; }
  if (!req.learner.passwordHash) {
    res.status(409).json({ error: "You sign in only with Google, so it cannot be disconnected. Ask your administrator to set a password first." });
    return;
  }
  await unlinkGoogleAccount(req.learner.id);
  res.json(DisconnectGoogleAccountResponse.parse(await googleAccountStatus(req.learner)));
});

router.post("/auth/profile", limiter, async (req, res): Promise<void> => {
  if (!req.learner) { res.status(401).json({ error: "Please sign in first." }); return; }
  const parsed = CompleteProfileBody.safeParse({ lifeStage: req.body?.lifeStage, college: trimmed(req.body?.college), discipline: trimmed(req.body?.discipline) });
  if (!parsed.success) { res.status(400).json({ error: "Choose your current status and enter your course or qualification (at least 2 characters)." }); return; }
  if (STUDYING_STAGES.has(parsed.data.lifeStage) && parsed.data.college.length < 2) { res.status(400).json({ error: "Enter the name of your school, college or university." }); return; }
  const learnerId = req.learner.id;
  const user = await db.transaction(async (tx) => {
    const [updated] = await tx.update(learners).set({ lifeStage: parsed.data.lifeStage, college: parsed.data.college, discipline: parsed.data.discipline })
      .where(eq(learners.id, learnerId)).returning();
    if (updated) {
      await emitEvent(tx, { type: "learner.details_updated", learnerId, payload: learnerDetails(updated) });
      await publishLearnerChange(tx, learnerId);
    }
    return updated;
  });
  res.json(GetSessionResponse.parse({ user: publicUser(user!) }));
});

function stateCookieOptions(req: Request) {
  const secure = req.secure || process.env.NODE_ENV === "production";
  // Lax: the cookie must come back on Google's top-level redirect to the callback.
  return { httpOnly: true, secure, sameSite: "lax" as const, path: "/api/auth/google", maxAge: OAUTH_STATE_MAX_AGE_MS };
}

function withParam(path: string, key: string, value: string) {
  const url = new URL(path, "http://local");
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

function loginWithError(code: string, next = "/") {
  const params = new URLSearchParams({ google: code });
  if (next !== "/") params.set("next", next);
  return `/login?${params.toString()}`;
}

function startGoogle(req: Request, res: Response, intent: GoogleIntent, next: string, app?: { client: "mobile"; nonce: string }) {
  const state = { ...createOAuthState(next, intent), ...app };
  res.cookie(OAUTH_STATE_COOKIE, sealOAuthState(state), stateCookieOptions(req));
  res.redirect(googleAuthorizationUrl(req, state, { loginHint: intent === "calendar" ? req.learner?.email : undefined }));
}

/** The phone app's return link: the session token (or the failure) and the nonce the app set when it started. */
function appReturn(saved: OAuthState, outcome: { token: string } | { error: string }) {
  const params = new URLSearchParams({ nonce: saved.nonce! });
  if ("token" in outcome) params.set("token", outcome.token); else params.set("error", outcome.error);
  return `adhyayaan:///auth/google-done?${params.toString()}`;
}

/** Where a signed-in user goes after linking: the page they came from, with the outcome for a toast. */
function linkResult(intent: GoogleIntent, next: string, outcome: "connected" | "declined" | "in_use" | "cancelled") {
  return intent === "calendar" ? withParam(next, "calendar", outcome === "cancelled" ? "declined" : outcome) : withParam(next, "google_link", outcome);
}

/** Saves Google's tokens on the link between a Google account and an Adhyayaan account. */
async function saveGoogleLink(userId: string, profile: GoogleProfile, tokens: GoogleTokens) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(oauthAccounts)
      .where(and(eq(oauthAccounts.userId, userId), eq(oauthAccounts.provider, "google"))).limit(1);
    const sameAccount = existing?.providerUserId === profile.sub;
    const scopes = grantedScopes(tokens, sameAccount ? existing?.scopes : "");
    const values = {
      email: profile.email,
      scopes,
      accessTokenEncrypted: encryptSecret(tokens.access_token),
      accessTokenExpiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
      // Google sends a refresh token only on consent; keep the stored one otherwise.
      ...(tokens.refresh_token ? { refreshTokenEncrypted: encryptSecret(tokens.refresh_token) } : sameAccount ? {} : { refreshTokenEncrypted: null }),
      updatedAt: new Date(),
    };
    if (existing && sameAccount) {
      await tx.update(oauthAccounts).set(values).where(eq(oauthAccounts.id, existing.id));
    } else {
      // A user links one Google account; signing in with a different one replaces the link.
      if (existing) await tx.delete(oauthAccounts).where(eq(oauthAccounts.id, existing.id));
      await tx.insert(oauthAccounts).values({ id: randomUUID(), userId, provider: "google", providerUserId: profile.sub, ...values });
    }
    return scopes;
  });
}

/** Finds the Adhyayaan account for a Google profile: by linked Google ID, then by verified email, else creates a student. */
async function accountForGoogle(profile: GoogleProfile): Promise<Learner> {
  const [linked] = await db.select({ user: learners }).from(oauthAccounts)
    .innerJoin(learners, eq(oauthAccounts.userId, learners.id))
    .where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.providerUserId, profile.sub))).limit(1);
  if (linked) return linked.user;
  const [byEmail] = await db.select().from(learners).where(eq(learners.email, profile.email)).limit(1);
  if (byEmail) return byEmail;
  // An empty password hash never verifies, so Google-created accounts sign in only with Google.
  const created = await db.transaction(async (tx) => {
    const [inserted] = await tx.insert(learners).values({
      id: randomUUID(), name: profile.name.slice(0, 100), email: profile.email, passwordHash: "",
      college: "", discipline: "", assessmentRequired: true,
    }).onConflictDoNothing({ target: learners.email }).returning();
    if (inserted) {
      await emitEvent(tx, { type: "learner.registered", learnerId: inserted.id, key: inserted.id, payload: learnerDetails(inserted) });
      await publishLearnerChange(tx, inserted.id);
    }
    return inserted;
  });
  if (created) { sendWelcomeEmail(created); return created; }
  const [raced] = await db.select().from(learners).where(eq(learners.email, profile.email)).limit(1);
  return raced!;
}

router.get("/auth/google/start", limiter, (req, res): void => {
  const next = safeNextPath(req.query.next);
  if (!googleConfig()) { res.redirect(loginWithError("unavailable", next)); return; }
  const intent: GoogleIntent = req.query.intent === "calendar" || req.query.intent === "link" ? req.query.intent : "signin";
  if (intent !== "signin" && !req.learner) { res.redirect(loginWithError("signin_required", next)); return; }
  // The phone app asks for sign-in only; it receives the session through its own link, not the cookie.
  if (req.query.client === "mobile") {
    const nonce = validMobileNonce(req.query.nonce);
    if (!nonce || intent !== "signin") { res.status(400).json({ error: "This sign-in link is not valid." }); return; }
    startGoogle(req, res, intent, next, { client: "mobile", nonce });
    return;
  }
  startGoogle(req, res, intent, next);
});

router.get("/auth/google/callback", async (req, res): Promise<void> => {
  const saved = openOAuthState(req.cookies?.[OAUTH_STATE_COOKIE]);
  res.clearCookie(OAUTH_STATE_COOKIE, { ...stateCookieOptions(req), maxAge: undefined });
  if (!saved) { res.redirect(loginWithError("expired")); return; }
  const fromApp = saved.client === "mobile" && !!saved.nonce;
  const fail = (code: string) => res.redirect(fromApp ? appReturn(saved, { error: code }) : loginWithError(code, saved.next));
  if (typeof req.query.error === "string") {
    if (fromApp) { fail("cancelled"); return; }
    res.redirect(saved.intent === "signin" ? loginWithError("cancelled", saved.next) : linkResult(saved.intent, saved.next, "cancelled"));
    return;
  }
  if (!stateMatches(saved.state, req.query.state) || typeof req.query.code !== "string") { fail("failed"); return; }
  try {
    const tokens = await exchangeGoogleCode(req, req.query.code, saved.verifier);
    const profile = await fetchGoogleProfile(tokens.access_token);
    if (!profile.emailVerified) { fail("unverified"); return; }

    if (saved.intent !== "signin") {
      if (!req.learner) { res.redirect(loginWithError("signin_required", saved.next)); return; }
      const [owner] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts)
        .where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.providerUserId, profile.sub))).limit(1);
      if (owner && owner.userId !== req.learner.id) { res.redirect(linkResult(saved.intent, saved.next, "in_use")); return; }
      const scopes = await saveGoogleLink(req.learner.id, profile, tokens);
      const granted = saved.intent === "link" || hasCalendarScope(scopes);
      res.redirect(linkResult(saved.intent, saved.next, granted ? "connected" : "declined"));
      return;
    }

    const user = await accountForGoogle(profile);
    const scopes = await saveGoogleLink(user.id, profile, tokens);
    const token = await createSession(req, res, user.id);
    if (fromApp) { res.redirect(appReturn(saved, { token })); return; }
    // Guides are asked for Calendar access straight after sign-in, so they can create Meet sessions.
    if (user.role === "guide" && !hasCalendarScope(scopes)) {
      req.learner = user;
      startGoogle(req, res, "calendar", saved.next);
      return;
    }
    res.redirect(saved.next);
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Google sign-in failed");
    fail("failed");
  }
});

/* The phone app's own Google SDK: it sends a one-time server code instead of using the browser redirect. */

const NATIVE_CODE_REJECTED = "Google did not accept this sign-in. Please try again.";

/** Redeems the app's code for Google's tokens and the verified profile, or answers the request and returns null. */
async function nativeGoogle(res: Response, code: string): Promise<{ tokens: GoogleTokens; profile: GoogleProfile } | null> {
  try {
    const tokens = await exchangeNativeGoogleCode(code);
    const profile = await fetchGoogleProfile(tokens.access_token);
    if (!profile.emailVerified) { res.status(400).json({ error: "Your Google account email is not verified. Verify it with Google, or use your email and password." }); return null; }
    return { tokens, profile };
  } catch (error) {
    if (error instanceof GoogleCodeRejectedError) { res.status(400).json({ error: NATIVE_CODE_REJECTED }); return null; }
    throw error;
  }
}

router.post("/auth/google/native", limiter, async (req, res): Promise<void> => {
  if (!googleConfig()) { res.status(503).json({ error: "Google sign-in is not available right now. Please use your email and password." }); return; }
  const parsed = SignInWithGoogleNativeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: NATIVE_CODE_REJECTED }); return; }
  const google = await nativeGoogle(res, parsed.data.code);
  if (!google) return;
  // The same account rules as the browser callback: linked Google ID, then verified email, else a new student.
  const user = await accountForGoogle(google.profile);
  await saveGoogleLink(user.id, google.profile, google.tokens);
  const token = await createSession(req, res, user.id);
  const body = GetSessionResponse.parse({ user: publicUser(user) });
  res.json(req.get("x-client") === "mobile" ? { ...body, sessionToken: token } : body);
});

router.post("/auth/google/native/calendar", limiter, async (req, res): Promise<void> => {
  if (!req.learner) { res.status(401).json({ error: "Please sign in first." }); return; }
  if (!googleConfig()) { res.status(503).json({ error: "Google is not available right now." }); return; }
  const parsed = ConnectGoogleCalendarNativeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: NATIVE_CODE_REJECTED }); return; }
  const google = await nativeGoogle(res, parsed.data.code);
  if (!google) return;
  const [owner] = await db.select({ userId: oauthAccounts.userId }).from(oauthAccounts)
    .where(and(eq(oauthAccounts.provider, "google"), eq(oauthAccounts.providerUserId, google.profile.sub))).limit(1);
  if (owner && owner.userId !== req.learner.id) { res.status(409).json({ error: "This Google account is already linked to another Adhyayaan account." }); return; }
  const scopes = await saveGoogleLink(req.learner.id, google.profile, google.tokens);
  if (!hasCalendarScope(scopes)) { res.status(400).json({ error: "Calendar access was not granted. Try again and allow Google Calendar." }); return; }
  res.json(GetGoogleAccountResponse.parse(await googleAccountStatus(req.learner)));
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  await clearSession(req, res);
  if (req.learner) void revokeRealtimeSessions(req.learner.id);
  res.json({ success: true });
});
export default router;
