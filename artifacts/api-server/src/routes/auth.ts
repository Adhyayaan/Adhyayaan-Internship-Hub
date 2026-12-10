import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { db, learnerSessions, learners, oauthAccounts, passwordResetTokens, type Learner } from "@workspace/db";
import { and, count, eq, gt, isNull, ne } from "drizzle-orm";
import { RegisterBody, LoginBody, GetSessionResponse, CompleteInitialPasswordChangeBody, CompleteProfileBody, RequestPasswordResetBody, CheckPasswordResetTokenBody, CheckPasswordResetTokenResponse, ResetPasswordBody, GetAuthProvidersResponse, GetGoogleAccountResponse, DisconnectGoogleAccountResponse } from "@workspace/api-zod";
import { publicUser, hashPassword, verifyPassword, createSession, clearSession } from "../lib/auth";
import {
  OAUTH_STATE_COOKIE, OAUTH_STATE_MAX_AGE_MS, createOAuthState, encryptSecret, exchangeGoogleCode, fetchGoogleProfile,
  googleAuthorizationUrl, googleConfig, grantedScopes, hasCalendarScope, openOAuthState, safeNextPath, sealOAuthState, stateMatches,
  type GoogleIntent, type GoogleProfile, type GoogleTokens,
} from "../lib/google-oauth";
import { logger } from "../lib/logger";
import { googleAccountStatus, unlinkGoogleAccount } from "../lib/google-calendar";
import { sendMail } from "../lib/mailer";
import { publishChatSessionRevocation } from "../lib/chat-realtime";
import {
  RESET_REQUESTED_MESSAGE, RESET_REQUESTS_PER_HOUR, RESET_TOKEN_TTL_MS, appOrigin, hashResetToken, isWellFormedResetToken,
  maskEmail, newResetToken, passwordChangedEmail, resetEmail, resetLink, welcomeEmail,
} from "../lib/password-reset";

const router: IRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please try again in 15 minutes." } });

/** Sends the onboarding email after the reply; a failure never blocks sign-up. */
function sendWelcomeEmail(user: Learner): void {
  const origin = appOrigin();
  if (origin) void sendMail({ to: user.email, ...welcomeEmail(user.name, `${origin}/`) }, "welcome");
}

router.get("/auth/me", (req, res) => {
  res.json(GetSessionResponse.parse({ user: req.learner ? publicUser(req.learner) : null }));
});
router.post("/auth/register", limiter, async (req, res): Promise<void> => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Use a valid email, a name, and a password of 10–128 characters." }); return; }
  const data = parsed.data;
  if (data.name.trim().length < 2) { res.status(400).json({ error: "Please enter your name." }); return; }
  const passwordHash = await hashPassword(data.password);
  const [user] = await db.insert(learners).values({
    id: randomUUID(), name: data.name.trim(), email: data.email.toLowerCase().trim(), passwordHash,
    college: data.college.trim(), discipline: data.discipline.trim(), assessmentRequired: true,
  }).onConflictDoNothing({ target: learners.email }).returning();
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
  await createSession(req, res, user.id);
  res.json(GetSessionResponse.parse({ user: publicUser(user) }));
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
  const [user] = await db.update(learners)
    .set({ passwordHash, mustChangePassword: false })
    .where(and(eq(learners.id, req.learner.id), eq(learners.mustChangePassword, true)))
    .returning();
  if (!user) { res.status(409).json({ error: "The initial password was already changed. Sign in again." }); return; }
  await db.delete(learnerSessions).where(eq(learnerSessions.userId, user.id));
  await publishChatSessionRevocation(user.id);
  await createSession(req, res, user.id);
  res.json(GetSessionResponse.parse({ user: publicUser(user) }));
});
/* ------------------------------------------------------------------ */
/* Forgotten password                                                  */
/* ------------------------------------------------------------------ */

const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many reset requests. Please try again in 15 minutes." } });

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
    await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, updated.id), ne(passwordResetTokens.id, claimed.id)));
    await tx.delete(learnerSessions).where(eq(learnerSessions.userId, updated.id));
    return updated;
  });
  if (!user) { res.status(400).json({ error: invalid }); return; }
  await publishChatSessionRevocation(user.id);
  await createSession(req, res, user.id);
  const origin = appOrigin();
  if (origin) void sendMail({ to: user.email, ...passwordChangedEmail(user.name, `${origin}/forgot-password`) });
  res.set("Cache-Control", "no-store").json(GetSessionResponse.parse({ user: publicUser(user) }));
});

/* ------------------------------------------------------------------ */
/* Google sign-in                                                      */
/* ------------------------------------------------------------------ */

router.get("/auth/providers", (_req, res) => {
  res.json(GetAuthProvidersResponse.parse({ google: !!googleConfig() }));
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
  const parsed = CompleteProfileBody.safeParse({
    college: typeof req.body?.college === "string" ? req.body.college.trim() : req.body?.college,
    discipline: typeof req.body?.discipline === "string" ? req.body.discipline.trim() : req.body?.discipline,
  });
  if (!parsed.success) { res.status(400).json({ error: "Enter your college and discipline (at least 2 characters each)." }); return; }
  const [user] = await db.update(learners).set({ college: parsed.data.college, discipline: parsed.data.discipline })
    .where(eq(learners.id, req.learner.id)).returning();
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

function startGoogle(req: Request, res: Response, intent: GoogleIntent, next: string) {
  const state = createOAuthState(next, intent);
  res.cookie(OAUTH_STATE_COOKIE, sealOAuthState(state), stateCookieOptions(req));
  res.redirect(googleAuthorizationUrl(req, state, { loginHint: intent === "calendar" ? req.learner?.email : undefined }));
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
  const [created] = await db.insert(learners).values({
    id: randomUUID(), name: profile.name.slice(0, 100), email: profile.email, passwordHash: "",
    college: "", discipline: "", assessmentRequired: true,
  }).onConflictDoNothing({ target: learners.email }).returning();
  if (created) { sendWelcomeEmail(created); return created; }
  const [raced] = await db.select().from(learners).where(eq(learners.email, profile.email)).limit(1);
  return raced!;
}

router.get("/auth/google/start", limiter, (req, res): void => {
  const next = safeNextPath(req.query.next);
  if (!googleConfig()) { res.redirect(loginWithError("unavailable", next)); return; }
  const intent: GoogleIntent = req.query.intent === "calendar" || req.query.intent === "link" ? req.query.intent : "signin";
  if (intent !== "signin" && !req.learner) { res.redirect(loginWithError("signin_required", next)); return; }
  startGoogle(req, res, intent, next);
});

router.get("/auth/google/callback", async (req, res): Promise<void> => {
  const saved = openOAuthState(req.cookies?.[OAUTH_STATE_COOKIE]);
  res.clearCookie(OAUTH_STATE_COOKIE, { ...stateCookieOptions(req), maxAge: undefined });
  if (!saved) { res.redirect(loginWithError("expired")); return; }
  if (typeof req.query.error === "string") {
    res.redirect(saved.intent === "signin" ? loginWithError("cancelled", saved.next) : linkResult(saved.intent, saved.next, "cancelled"));
    return;
  }
  if (!stateMatches(saved.state, req.query.state) || typeof req.query.code !== "string") { res.redirect(loginWithError("failed", saved.next)); return; }
  try {
    const tokens = await exchangeGoogleCode(req, req.query.code, saved.verifier);
    const profile = await fetchGoogleProfile(tokens.access_token);
    if (!profile.emailVerified) { res.redirect(loginWithError("unverified", saved.next)); return; }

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
    await createSession(req, res, user.id);
    // Guides are asked for Calendar access straight after sign-in, so they can create Meet sessions.
    if (user.role === "guide" && !hasCalendarScope(scopes)) {
      req.learner = user;
      startGoogle(req, res, "calendar", saved.next);
      return;
    }
    res.redirect(saved.next);
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Google sign-in failed");
    res.redirect(loginWithError("failed", saved.next));
  }
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  await clearSession(req, res);
  if (req.learner) void publishChatSessionRevocation(req.learner.id);
  res.json({ success: true });
});
export default router;
