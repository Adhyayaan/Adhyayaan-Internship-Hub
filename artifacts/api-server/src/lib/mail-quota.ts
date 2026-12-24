/** Resend's free tier sends 100 emails a day (3,000 a month). Raise MAIL_DAILY_LIMIT on a paid plan. */
export const DEFAULT_MAIL_DAILY_LIMIT = 100;
/** Welcome emails stop at this share of the day's budget, so password emails can still go out. */
export const WELCOME_MAIL_SHARE = 0.8;
/** Weekly digests stop at half the day's budget; unsent ones wait for a later day that week. */
export const DIGEST_MAIL_SHARE = 0.5;

export type MailPriority = "account" | "welcome" | "digest";

/** How many emails of this kind may go out today, out of the daily limit. */
export function mailCap(limit: number, priority: MailPriority, welcomeShare = WELCOME_MAIL_SHARE): number {
  return priority === "account" ? limit : Math.floor(limit * (priority === "welcome" ? welcomeShare : DIGEST_MAIL_SHARE));
}

/**
 * Counts emails per UTC day in this process and says whether one more may be sent. The server
 * keeps the count in the database instead (claimMailQuota), shared by every process that sends mail.
 */
export function createMailQuota(limit: number, welcomeShare = WELCOME_MAIL_SHARE) {
  let day = "";
  let sent = 0;
  return (priority: MailPriority, now = new Date()): boolean => {
    const today = now.toISOString().slice(0, 10);
    if (today !== day) { day = today; sent = 0; }
    const cap = mailCap(limit, priority, welcomeShare);
    if (sent >= cap) return false;
    sent++;
    return true;
  };
}

export function mailDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const configured = Number(env.MAIL_DAILY_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_MAIL_DAILY_LIMIT;
}
