/** Resend's free tier sends 100 emails a day (3,000 a month). Raise MAIL_DAILY_LIMIT on a paid plan. */
export const DEFAULT_MAIL_DAILY_LIMIT = 100;
/** Welcome emails stop at this share of the day's budget, so password emails can still go out. */
export const WELCOME_MAIL_SHARE = 0.8;
/** Weekly digests stop at half the day's budget; unsent ones wait for a later day that week. */
export const DIGEST_MAIL_SHARE = 0.5;

export type MailPriority = "account" | "welcome" | "digest";

/**
 * Counts emails per UTC day and says whether one more may be sent.
 * shortcut: the count lives in process memory, so a restart or a second API process resets it; move it to the database if the API ever runs more than one process.
 */
export function createMailQuota(limit: number, welcomeShare = WELCOME_MAIL_SHARE) {
  let day = "";
  let sent = 0;
  return (priority: MailPriority, now = new Date()): boolean => {
    const today = now.toISOString().slice(0, 10);
    if (today !== day) { day = today; sent = 0; }
    const cap = priority === "account" ? limit : Math.floor(limit * (priority === "welcome" ? welcomeShare : DIGEST_MAIL_SHARE));
    if (sent >= cap) return false;
    sent++;
    return true;
  };
}

export function mailDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const configured = Number(env.MAIL_DAILY_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAIL_DAILY_LIMIT;
}
