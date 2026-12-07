import { createHash, randomBytes } from "node:crypto";

/** Reset links work for 30 minutes and once only. */
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
/** At most this many links are sent to one account per hour, whoever asks. */
export const RESET_REQUESTS_PER_HOUR = 3;
export const RESET_REQUESTED_MESSAGE =
  "If an account uses this email, we have sent a link to reset its password. Check your inbox and spam folder. The link works for 30 minutes.";

export function newResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A reset token as sent: 43 base64url characters. Anything else is rejected without a lookup. */
export function isWellFormedResetToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** "priya.sen@gmail.com" -> "pr•••••••@gmail.com" */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  const local = email.slice(0, at);
  const keep = local.length <= 2 ? 1 : 2;
  return `${local.slice(0, keep)}${"•".repeat(Math.max(3, local.length - keep))}${email.slice(at)}`;
}

/**
 * The web app origin for links in emails. It comes from PUBLIC_APP_ORIGIN, never from the request,
 * so a forged Host header cannot point a reset link at another site.
 */
export function appOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env.PUBLIC_APP_ORIGIN?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || (url.protocol === "http:" && env.NODE_ENV !== "production")) return url.origin;
    } catch { /* fall through */ }
    return null;
  }
  return env.NODE_ENV === "production" ? null : "http://localhost:5173";
}

/** The link goes in the URL fragment, which browsers never send to servers or in Referer headers. */
export function resetLink(origin: string, token: string): string {
  return `${origin}/reset-password#token=${token}`;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(heading: string, paragraphs: string[], button?: { href: string; label: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.55">${escapeHtml(p)}</p>`).join("");
  const action = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="background:#c2410c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${escapeHtml(button.label)}</a></p>`
      + `<p style="margin:0 0 16px;font-size:13px;color:#555;line-height:1.5">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${escapeHtml(button.href)}</span></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1f2433">`
    + `<div style="max-width:520px;margin:0 auto;padding:32px 24px"><p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7a6a55;margin:0 0 12px">Adhyayaan</p>`
    + `<h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(heading)}</h1>${body}${action}</div></body></html>`;
}

export function resetEmail(name: string, link: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  const lines = [
    `Hello ${first},`,
    "We received a request to reset the password for your Adhyayaan account. Use the link below to choose a new password. It works once, for 30 minutes.",
    "If you did not ask for this, you can ignore this email. Your password stays the same.",
  ];
  return {
    subject: "Reset your Adhyayaan password",
    text: `${lines[0]}\n\n${lines[1]}\n\n${link}\n\n${lines[2]}\n`,
    html: layout("Reset your password", lines, { href: link, label: "Choose a new password" }),
  };
}

export function passwordChangedEmail(name: string, forgotLink: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  const lines = [
    `Hello ${first},`,
    "The password for your Adhyayaan account was just changed, and every other device was signed out.",
    "If you did not do this, reset your password straight away and tell your college coordinator.",
  ];
  return {
    subject: "Your Adhyayaan password was changed",
    text: `${lines.join("\n\n")}\n\n${forgotLink}\n`,
    html: layout("Your password was changed", lines, { href: forgotLink, label: "Reset my password" }),
  };
}
