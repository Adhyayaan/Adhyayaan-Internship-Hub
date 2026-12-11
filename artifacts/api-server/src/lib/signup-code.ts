import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/** A code works for 10 minutes. */
export const CODE_TTL_MS = 10 * 60 * 1000;
/** Wait this long before another code goes to the same address. */
export const RESEND_COOLDOWN_MS = 60 * 1000;
/** At most this many codes go to one address per window, whoever asks. */
export const CODES_PER_WINDOW = 5;
export const CODE_WINDOW_MS = 60 * 60 * 1000;
/** Wrong guesses allowed against one code; then a new code is needed. */
export const MAX_CODE_ATTEMPTS = 5;

/** Stages where the learner is enrolled somewhere, so the institution is required. */
export const STUDYING_STAGES: ReadonlySet<string> = new Set(["school", "diploma", "undergraduate", "postgraduate", "doctoral"]);

export function newSignupCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** The email is part of the hash, so one stored hash says nothing about codes for other addresses. */
export function hashSignupCode(email: string, code: string): string {
  return createHash("sha256").update(`${email}\n${code}`).digest("hex");
}

export function signupCodeMatches(email: string, code: string, storedHash: string): boolean {
  const a = Buffer.from(hashSignupCode(email, code), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type CodeSendState = { sendCount: number; windowStartedAt: Date; lastSentAt: Date } | undefined;

/**
 * Whether another code may go to this address now. Returns the seconds to wait when it may not,
 * else the send count and window start to store with the new code.
 */
export function nextCodeSend(state: CodeSendState, now: Date):
  | { ok: true; sendCount: number; windowStartedAt: Date }
  | { ok: false; retryAfterSeconds: number } {
  if (!state) return { ok: true, sendCount: 1, windowStartedAt: now };
  const sinceLast = now.getTime() - state.lastSentAt.getTime();
  if (sinceLast < RESEND_COOLDOWN_MS) return { ok: false, retryAfterSeconds: Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000) };
  const windowEnds = state.windowStartedAt.getTime() + CODE_WINDOW_MS;
  if (now.getTime() >= windowEnds) return { ok: true, sendCount: 1, windowStartedAt: now };
  if (state.sendCount >= CODES_PER_WINDOW) return { ok: false, retryAfterSeconds: Math.ceil((windowEnds - now.getTime()) / 1000) };
  return { ok: true, sendCount: state.sendCount + 1, windowStartedAt: state.windowStartedAt };
}
