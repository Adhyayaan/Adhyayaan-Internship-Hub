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

type AccountEmail = {
  heading: string;
  preheader: string;
  greeting: string;
  description: string;
  action: { href: string; label: string };
  notice: { heading: string; body: string };
};

function accountEmailLayout({ heading, preheader, greeting, description, action, notice }: AccountEmail) {
  const href = escapeHtml(action.href);
  const logo = escapeHtml(new URL("/adhyayaan-logo.png", action.href).href);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light only">
  <title>${escapeHtml(heading)} | Adhyayaan</title>
  <style>
    @media (max-width:480px) {
      .email-gutter { padding: 20px 12px !important; }
      .email-section { padding-left: 20px !important; padding-right: 20px !important; }
      .email-title { font-size: 29px !important; line-height: 35px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f7f2e9;font-family:Arial,Helvetica,sans-serif;color:#181d3b;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f7f2e9">
    <tr><td align="center" class="email-gutter" style="padding:40px 16px;">
      <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#fffdf8"
        style="width:100%;max-width:560px;border:1px solid #e1d8c9;border-radius:16px;border-collapse:separate;text-align:left;">
        <tr><td class="email-section" bgcolor="#ffffff" style="padding:14px 36px;border-radius:16px 16px 0 0;">
          <img src="${logo}" width="174" height="58" alt="Adhyayaan" style="display:block;border:0;color:#202969;font-size:19px;font-weight:bold;">
        </td></tr>
        <tr><td class="email-section" bgcolor="#202969" style="padding:26px 36px 28px;border-top:4px solid #efb62f;color:#ffffff;">
          <p style="margin:0 0 8px;color:#ffdc88;font-size:12px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;">Account security</p>
          <h1 class="email-title" style="margin:0;font-size:34px;line-height:40px;font-weight:bold;">${escapeHtml(heading)}</h1>
        </td></tr>
        <tr><td class="email-section" style="padding:28px 36px 32px;font-size:16px;line-height:25px;">
          <p style="margin:0 0 10px;font-weight:bold;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 20px;">${escapeHtml(description)}</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr><td bgcolor="#202969" style="border-radius:8px;mso-padding-alt:13px 20px;">
              <a href="${href}" style="display:inline-block;padding:13px 20px;color:#ffffff;font-size:16px;line-height:20px;font-weight:bold;text-decoration:none;">${escapeHtml(action.label)}</a>
            </td></tr>
          </table>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;">
            <tr><td bgcolor="#f8efdd" style="padding:14px 16px;border-left:3px solid #efb62f;border-radius:6px;font-size:14px;line-height:21px;">
              <p style="margin:0 0 4px;font-weight:bold;">${escapeHtml(notice.heading)}</p>
              <p style="margin:0;">${escapeHtml(notice.body)}</p>
            </td></tr>
          </table>
          <p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #e1d8c9;color:#44485d;font-size:13px;line-height:20px;">
            You can also copy this link into your browser.<br>
            <a href="${href}" dir="ltr" style="color:#202969;word-break:break-all;overflow-wrap:anywhere;">${href}</a>
          </p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}

export function resetEmail(name: string, link: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  const greeting = `Hello ${first},`;
  const description = "Use the link below to choose a new password for your Adhyayaan account. It works once and expires in 30 minutes.";
  const notice = { heading: "If you didn’t request a reset", body: "You can ignore this email. Your password stays the same." };
  return {
    subject: "Reset your Adhyayaan password",
    text: `${greeting}\n\n${description}\n\n${link}\n\n${notice.heading}\n${notice.body}\n`,
    html: accountEmailLayout({
      heading: "Reset your password", preheader: "Use this one-time link within 30 minutes.", greeting, description,
      action: { href: link, label: "Choose a new password" }, notice,
    }),
  };
}

export function passwordChangedEmail(name: string, forgotLink: string) {
  const first = name.trim().split(/\s+/)[0] || "there";
  const greeting = `Hello ${first},`;
  const description = "Your Adhyayaan password was updated, and we signed out your other devices.";
  const notice = { heading: "If you didn’t make this change", body: "Reset your password straight away and tell your college coordinator." };
  return {
    subject: "Your Adhyayaan password was changed",
    text: `${greeting}\n\n${description}\n\n${notice.heading}\n${notice.body}\n\n${forgotLink}\n`,
    html: accountEmailLayout({
      heading: "Your password was changed", preheader: "We signed out your other devices.", greeting, description,
      action: { href: forgotLink, label: "Reset my password" }, notice,
    }),
  };
}
