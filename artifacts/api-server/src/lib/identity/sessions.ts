import { createHash, randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { and, eq, gt } from "drizzle-orm";
import { db, learners, learnerSessions, type Learner } from "@workspace/db";
import { emitEvent } from "../events";

/** Session storage. Identity's own code: only the gateway process (which hosts Identity) uses it. */
const cookieName = "adhyayaan_session";
export const sessionDigest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(req: Request, res: Response, userId: string) {
  const old = req.cookies?.[cookieName];
  if (typeof old === "string") await db.delete(learnerSessions).where(eq(learnerSessions.tokenHash, sessionDigest(old)));
  const token = randomBytes(32).toString("base64url");
  const maxAge = 7 * 24 * 60 * 60 * 1000;
  await db.transaction(async (tx) => {
    await tx.insert(learnerSessions).values({ tokenHash: sessionDigest(token), userId, expiresAt: new Date(Date.now() + maxAge) });
    await emitEvent(tx, { type: "session.started", learnerId: userId });
  });
  const secure = req.secure || process.env.NODE_ENV === "production";
  // HTTPS previews can be embedded cross-site; Origin checks protect mutations.
  res.cookie(cookieName, token, { httpOnly: true, secure, sameSite: secure ? "none" : "lax", maxAge, path: "/" });
}

export async function clearSession(req: Request, res: Response) {
  const token = req.cookies?.[cookieName];
  if (typeof token === "string") await db.delete(learnerSessions).where(eq(learnerSessions.tokenHash, sessionDigest(token)));
  const secure = req.secure || process.env.NODE_ENV === "production";
  res.clearCookie(cookieName, { path: "/", httpOnly: true, sameSite: secure ? "none" : "lax", secure });
}

/** Gateway: the learner from the session cookie. */
export async function loadLearner(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[cookieName];
    if (typeof token === "string" && token.length < 128) {
      const learner = await getLearnerForSessionToken(token);
      if (learner) {
        req.learner = learner;
        req.sessionDigest = sessionDigest(token);
      }
    }
    next();
  } catch (error) { next(error); }
}

export async function getLearnerForSessionToken(token: string): Promise<Learner | null> {
  if (!token || token.length >= 128) return null;
  return getLearnerForSessionDigest(sessionDigest(token));
}

/** The learner for a session, looked up by its token hash. */
export async function getLearnerForSessionDigest(tokenHash: string): Promise<Learner | null> {
  if (!/^[0-9a-f]{64}$/.test(tokenHash)) return null;
  const [row] = await db.select({ user: learners, skippedAt: learnerSessions.assessmentSkippedAt }).from(learnerSessions)
    .innerJoin(learners, eq(learnerSessions.userId, learners.id))
    .where(and(eq(learnerSessions.tokenHash, tokenHash), gt(learnerSessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  // A student who postponed the assessment in this sign-in is not held at the gate until they sign in again.
  return row.skippedAt ? { ...row.user, assessmentRequired: false } : row.user;
}

/** Postpones the learning assessment for one session. */
export async function markSessionAssessmentSkipped(tokenHash: string) {
  await db.update(learnerSessions).set({ assessmentSkippedAt: new Date() }).where(eq(learnerSessions.tokenHash, tokenHash));
}
