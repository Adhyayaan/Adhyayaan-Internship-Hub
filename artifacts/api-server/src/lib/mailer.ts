import { logger } from "./logger";
import { mailCap, mailDailyLimit, type MailPriority } from "./mail-quota";
import { captureLocally, externalSideEffectsOff } from "./side-effects";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const MAIL_TIMEOUT_MS = 15_000;

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

type MailQuota = (priority: MailPriority) => Promise<boolean>;
/** Today's budget is shared by every process that sends mail, so it is counted in the database. */
let withinQuota: MailQuota = async (priority) => (await import("./shared-limits")).claimMailQuota(mailCap(mailDailyLimit(), priority));

/** Replaces the quota check; tests use it to run without a database. */
export function setMailQuota(quota: MailQuota) {
  withinQuota = quota;
}

/**
 * Submits one email to Resend and reports whether its API accepted the request. Digest and welcome emails give way first when the daily quota runs low.
 * With an idempotency key, Resend sends at most one email per key for 24 hours after it first accepts one, so a retry inside that window cannot
 * send twice. Failed requests are not stored, so they can be retried with the same key. After 24 hours the key is forgotten.
 */
export async function sendMail(message: MailMessage, priority: MailPriority = "account", idempotencyKey?: string): Promise<boolean> {
  if (!await withinQuota(priority)) {
    logger.warn({ subject: message.subject, priority }, "Daily email quota reached; email not sent");
    return false;
  }
  if (externalSideEffectsOff()) {
    const file = captureLocally("mail", { ...message, priority, idempotencyKey });
    logger.info({ subject: message.subject, file }, "External side effects are off; email written locally, not sent");
    return true;
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!apiKey || !from) {
    logger.error({ subject: message.subject }, "Resend is not configured. Set RESEND_API_KEY and MAIL_FROM.");
    return false;
  }
  try {
    const response = await fetch(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "Adhyayaan",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({ ...message, from, to: [message.to] }),
      signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
      redirect: "error",
    });
    const result = await response.json().catch(() => null);
    const data = typeof result === "object" && result !== null ? result : {};
    if (response.ok && "id" in data && typeof data.id === "string" && data.id) return true;

    const errorName = "name" in data && typeof data.name === "string" && /^[a-z_]+$/.test(data.name) ? data.name : undefined;
    // Resend stores only accepted requests, so this key already sent an email (an earlier attempt with a different body).
    if (idempotencyKey && response.status === 409 && errorName === "invalid_idempotent_request") {
      logger.info({ subject: message.subject }, "Resend already accepted this email");
      return true;
    }
    logger.error({
      status: response.status,
      errorName,
      subject: message.subject,
    }, "Resend did not confirm email submission");
  } catch (error) {
    logger.error({ errorName: error instanceof Error ? error.name : undefined, subject: message.subject }, "Could not reach the Resend email API");
  }
  return false;
}
