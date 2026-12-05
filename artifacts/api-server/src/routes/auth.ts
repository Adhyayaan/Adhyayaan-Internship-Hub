import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { db, learnerSessions, learners, oauthAccounts, type Learner } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { RegisterBody, LoginBody, GetSessionResponse, CompleteInitialPasswordChangeBody, CompleteProfileBody, GetAuthProvidersResponse, GetGoogleAccountResponse, DisconnectGoogleAccountResponse } from "@workspace/api-zod";
import { publicUser, hashPassword, verifyPassword, createSession, clearSession } from "../lib/auth";
import {
  OAUTH_STATE_COOKIE, OAUTH_STATE_MAX_AGE_MS, createOAuthState, encryptSecret, exchangeGoogleCode, fetchGoogleProfile,
  googleAuthorizationUrl, googleConfig, grantedScopes, hasCalendarScope, openOAuthState, safeNextPath, sealOAuthState, stateMatches,
  type GoogleIntent, type GoogleProfile, type GoogleTokens,
} from "../lib/google-oauth";
import { logger } from "../lib/logger";
import { googleAccountStatus, unlinkGoogleAccount } from "../lib/google-calendar";

const router: IRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please try again in 15 minutes." } });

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
  await createSession(req, res, user.id);
  res.json(GetSessionResponse.parse({ user: publicUser(user) }));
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
  if (created) return created;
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
  res.json({ success: true });
});
export default router;
