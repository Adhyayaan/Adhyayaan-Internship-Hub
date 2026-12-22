import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response, NextFunction } from "express";
import type { Learner } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { rpc } from "./rpc/client";
import { learnerFromAssertion, USER_ASSERTION_HEADER, verifyUserAssertion, type Signer } from "./service-identity";

/**
 * Request identity and role checks every service uses. No database access: the learner arrives
 * from the gateway's assertion (src/lib/identity/sessions.ts holds Identity's own session code).
 */
const scrypt = promisify(scryptCallback);

declare global {
  namespace Express {
    interface Request {
      learner?: Learner;
      /** SHA-256 of the session token: how a service refers to this sign-in without seeing the cookie. */
      sessionDigest?: string;
    }
  }
}

export function publicUser(user: Learner) {
  return {
    id: user.id, name: user.name, email: user.email, college: user.college, discipline: user.discipline, lifeStage: user.lifeStage,
    assessmentRequired: user.assessmentRequired, assessmentCompletedAt: user.assessmentCompletedAt?.toISOString() ?? null,
    isAdmin: user.role === "admin" || user.role === "superadmin",
    isGuide: user.role === "guide",
    isSuperadmin: user.role === "superadmin",
    mustChangePassword: user.mustChangePassword,
  };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const hash = await scrypt(password, salt, 64) as Buffer;
  const buffer = Buffer.from(expected, "hex");
  return hash.length === buffer.length && timingSafeEqual(hash, buffer);
}

/** Behind the gateway: the learner comes from the gateway's signed assertion, never from a cookie. */
export function loadAssertedLearner(audience: ServiceName) {
  return (req: Request, res: Response, next: NextFunction) => {
    const claims = verifyUserAssertion(req.get(USER_ASSERTION_HEADER), audience);
    if (!claims) {
      res.status(401).json({ error: "This service only accepts requests from the Adhyayaan gateway." });
      return;
    }
    if (claims.learner) req.learner = learnerFromAssertion(claims.learner);
    if (claims.sid) req.sessionDigest = claims.sid;
    next();
  };
}

/** Postpones the learning assessment for the signed-in session only (Identity records it). */
export async function skipAssessmentForSession(req: Request, caller: Signer) {
  if (!req.sessionDigest || !req.learner) return;
  await rpc(caller, "identity", identityV1.IdentityService).markAssessmentSkipped({ sessionDigest: req.sessionDigest });
  req.learner = { ...req.learner, assessmentRequired: false };
}

export function requireLearner(req: Request, res: Response, next: NextFunction) {
  if (!req.learner) { res.status(401).json({ error: "Please sign in to save your learning progress." }); return; }
  next();
}

export function requireStudent(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "student") { res.status(403).json({ error: "Student access is required for this learning area." }); return; }
    next();
  });
}

export function requireGuide(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "guide") { res.status(403).json({ error: "Internship Guide access is required." }); return; }
    next();
  });
}

export function checkAssessment(req: Request, res: Response, next: NextFunction) {
  if (req.learner?.role === "student" && req.learner.assessmentRequired && !req.learner.assessmentCompletedAt) {
    res.status(403).json({ error: "Complete your learning assessment first.", code: "ASSESSMENT_REQUIRED" });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "admin" && req.learner?.role !== "superadmin") { res.status(403).json({ error: "Administrator access is required." }); return; }
    next();
  });
}

export function requireSuperadmin(req: Request, res: Response, next: NextFunction) {
  requireLearner(req, res, () => {
    if (req.learner?.role !== "superadmin") { res.status(403).json({ error: "Superadmin access is required." }); return; }
    next();
  });
}

export function requireTemporaryPasswordChangeComplete(req: Request, res: Response, next: NextFunction) {
  if (req.learner?.mustChangePassword) {
    res.status(403).json({ error: "Change your temporary password before using the platform.", code: "PASSWORD_CHANGE_REQUIRED" });
    return;
  }
  next();
}
