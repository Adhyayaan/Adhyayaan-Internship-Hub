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

// Email clients ignore CSS variables, so these mirror the web app's tokens in src/index.css.
const C = {
  canvas: "#f7f2e9", card: "#fdfaf5", border: "#e0d7ca", ink: "#161b3b", muted: "#5c6079",
  navy: "#202969", coral: "#e65a35", turmeric: "#f0a919", ledger: "#2c6d6a", note: "#f8efdd",
};
const FONT = "Lato,'Segoe UI',Helvetica,Arial,sans-serif";

type AccountEmail = {
  /** security: a calm card for password emails. welcome: a branded header and numbered first steps. */
  tone: "security" | "welcome";
  heading: string;
  preheader: string;
  greeting: string;
  description: string;
  steps?: { title: string; body: string }[];
  /** Heading above the steps. Defaults to "Your first steps". */
  stepsHeading?: string;
  /** A one-time code, shown large above the button. */
  code?: string;
  action: { href: string; label: string };
  /** Short facts under the button, such as when a link expires. */
  facts?: string[];
  notice?: { heading: string; body: string };
  /** Why the reader got this email, shown in the footer. */
  reason: string;
};

function brandStripe() {
  const cell = (color: string) => `<td height="6" bgcolor="${color}" style="height:6px;line-height:6px;font-size:0;">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>${cell(C.coral)}${cell(C.turmeric)}${cell(C.ledger)}</tr></table>`;
}

function stepsHtml(steps: NonNullable<AccountEmail["steps"]>, heading: string) {
  const rows = steps.map((step, i) => {
    const first = i === 0;
    const badge = first
      ? `background-color:${C.coral};color:#ffffff;border:2px solid ${C.coral};`
      : `background-color:${C.card};color:${C.navy};border:2px solid ${C.navy};`;
    return `<tr>
              <td width="40" valign="top" style="padding:0 14px 18px 0;">
                <div style="${badge}width:28px;height:28px;border-radius:16px;text-align:center;font-size:14px;line-height:28px;font-weight:bold;">${i + 1}</div>
              </td>
              <td valign="top" style="padding:3px 0 18px;">
                <p style="margin:0 0 2px;color:${C.ink};font-size:16px;line-height:22px;font-weight:bold;">${escapeHtml(step.title)}</p>
                <p style="margin:0;color:${C.muted};font-size:15px;line-height:22px;">${escapeHtml(step.body)}</p>
              </td>
            </tr>`;
  }).join("\n");
  return `<p style="margin:4px 0 14px;color:${C.ink};font-size:18px;line-height:24px;font-weight:bold;">${escapeHtml(heading)}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${rows}
          </table>`;
}

function accountEmail(email: AccountEmail): { text: string; html: string } {
  const { tone, heading, preheader, greeting, description, steps, stepsHeading = "Your first steps", code, action, facts, notice, reason } = email;
  const href = escapeHtml(action.href);
  const origin = new URL(action.href).origin;
  const logo = escapeHtml(`${origin}/adhyayaan-logo.png`);
  const welcome = tone === "welcome";

  const header = welcome
    ? `<tr><td>${brandStripe()}</td></tr>
        <tr><td class="email-section" bgcolor="${C.navy}" style="padding:30px 36px 32px;color:#ffffff;">
          <h1 class="email-title" style="margin:0 0 8px;font-size:32px;line-height:38px;font-weight:bold;color:#ffffff;">${escapeHtml(heading)}</h1>
          <p style="margin:0;color:#e4e6f3;font-size:16px;line-height:24px;">${escapeHtml(preheader)}</p>
        </td></tr>`
    : `<tr><td height="6" bgcolor="${C.navy}" style="height:6px;line-height:6px;font-size:0;border-radius:16px 16px 0 0;">&nbsp;</td></tr>
        <tr><td class="email-section" style="padding:30px 36px 0;">
          <p style="margin:0 0 12px;"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#e7f0ef;color:${C.ledger};font-size:13px;line-height:18px;font-weight:bold;">Account security</span></p>
          <h1 class="email-title" style="margin:0;color:${C.navy};font-size:30px;line-height:36px;font-weight:bold;">${escapeHtml(heading)}</h1>
        </td></tr>`;

  const factsHtml = facts?.length
    ? `<p style="margin:12px 0 0;color:${C.muted};font-size:14px;line-height:20px;">${facts.map(escapeHtml).join(" &nbsp;&middot;&nbsp; ")}</p>`
    : "";
  const noticeHtml = notice
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px;">
            <tr><td bgcolor="${C.note}" style="padding:14px 16px;border-left:4px solid ${C.turmeric};border-radius:6px;font-size:14px;line-height:21px;color:${C.ink};">
              <p style="margin:0 0 4px;font-weight:bold;">${escapeHtml(notice.heading)}</p>
              <p style="margin:0;">${escapeHtml(notice.body)}</p>
            </td></tr>
          </table>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(heading)} | Adhyayaan</title>
  <style>
    @media (max-width:480px) {
      .email-gutter { padding: 20px 10px 28px !important; }
      .email-section { padding-left: 20px !important; padding-right: 20px !important; }
      .email-title { font-size: 26px !important; line-height: 32px !important; }
      .email-button { width: 100% !important; }
      .email-button a { display: block !important; text-align: center !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${C.canvas};font-family:${FONT};color:${C.ink};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${C.canvas}">
    <tr><td align="center" class="email-gutter" style="padding:32px 16px 40px;">
      <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;text-align:left;">
        <tr><td style="padding:0 4px 18px;">
          <a href="${escapeHtml(origin)}/" style="text-decoration:none;"><img src="${logo}" width="150" height="50" alt="Adhyayaan" style="display:block;border:0;color:${C.navy};font-family:${FONT};font-size:20px;font-weight:bold;"></a>
        </td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${C.card}"
            style="width:100%;border:1px solid ${C.border};border-radius:16px;border-collapse:separate;overflow:hidden;">
        ${header}
        <tr><td class="email-section" style="padding:${welcome ? "28px" : "20px"} 36px 32px;font-size:16px;line-height:25px;color:${C.ink};">
          <p style="margin:0 0 8px;font-weight:bold;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 24px;">${escapeHtml(description)}</p>
          ${steps?.length ? stepsHtml(steps, stepsHeading) : ""}
          ${code ? `<p style="margin:0 0 24px;padding:16px;border:1px dashed ${C.border};border-radius:10px;background-color:${C.canvas};text-align:center;color:${C.navy};font-family:Consolas,Menlo,monospace;font-size:34px;line-height:40px;font-weight:bold;letter-spacing:10px;">${escapeHtml(code)}</p>` : ""}
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" class="email-button" style="margin-top:${steps?.length ? "4px" : "0"};">
            <tr><td bgcolor="${C.navy}" style="border-radius:8px;mso-padding-alt:14px 24px;">
              <a href="${href}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;text-decoration:none;border-radius:8px;">${escapeHtml(action.label)}</a>
            </td></tr>
          </table>
          ${factsHtml}
          ${noticeHtml}
          <p style="margin:28px 0 0;padding-top:16px;border-top:1px solid ${C.border};color:${C.muted};font-size:13px;line-height:20px;">
            If the button does not work, copy this link into your browser:<br>
            <a href="${href}" dir="ltr" style="color:${C.navy};word-break:break-all;overflow-wrap:anywhere;">${href}</a>
          </p>
        </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:20px 8px 0;color:${C.muted};font-size:13px;line-height:20px;">
          <p style="margin:0 0 6px;">${escapeHtml(reason)}</p>
          <p style="margin:0;"><strong style="color:${C.ink};">Adhyayaan</strong> &middot; Project-based internships for college students in West Bengal</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    greeting, description,
    ...(code ? [`Your code: ${code}`] : []),
    ...(steps?.length ? [stepsHeading, ...steps.map((s, i) => `${i + 1}. ${s.title}: ${s.body}`)] : []),
    `${action.label}: ${action.href}`,
    ...(facts?.length ? [facts.join(" · ")] : []),
    ...(notice ? [`${notice.heading}\n${notice.body}`] : []),
    `--\n${reason}\nAdhyayaan`,
  ].join("\n\n") + "\n";
  return { text, html };
}

const greetingFor = (name: string) => `Hello ${name.trim().split(/\s+/)[0] || "there"},`;

export function resetEmail(name: string, link: string) {
  return {
    subject: "Reset your Adhyayaan password",
    ...accountEmail({
      tone: "security", heading: "Reset your password", preheader: "Use this one-time link within 30 minutes.",
      greeting: greetingFor(name),
      description: "We received a request to reset the password for your Adhyayaan account. Use the button below to choose a new one.",
      action: { href: link, label: "Choose a new password" },
      facts: ["Works once", "Expires in 30 minutes"],
      notice: { heading: "If you didn’t request a reset", body: "You can ignore this email. Your password stays the same." },
      reason: "You received this email because someone asked to reset the password for this Adhyayaan account.",
    }),
  };
}

export function passwordChangedEmail(name: string, forgotLink: string) {
  return {
    subject: "Your Adhyayaan password was changed",
    ...accountEmail({
      tone: "security", heading: "Your password was changed", preheader: "We signed out your other devices.",
      greeting: greetingFor(name),
      description: "The password for your Adhyayaan account was changed, and we signed out your other devices.",
      action: { href: forgotLink, label: "Reset my password" },
      notice: { heading: "If you didn’t make this change", body: "Reset your password straight away and tell your college coordinator." },
      reason: "You received this email because the password for this Adhyayaan account was changed.",
    }),
  };
}

export function welcomeEmail(name: string, appLink: string) {
  return {
    subject: "Welcome to Adhyayaan",
    ...accountEmail({
      tone: "welcome", heading: "Welcome to Adhyayaan", preheader: "Your account is ready. Here is how to begin.",
      greeting: greetingFor(name),
      description: "Your account is ready. Adhyayaan helps you learn through real projects, with a guide to support you.",
      steps: [
        { title: "Take the learning assessment", body: "Answer it once when you first sign in. It shapes your study guidance. It is not an exam." },
        { title: "Choose an internship pathway", body: "Pick a 60-hour or 120-hour pathway that fits your discipline." },
        { title: "Learn, log and build", body: "Study the lessons, log your practical hours, and build your project portfolio with your guide." },
      ],
      action: { href: appLink, label: "Start learning" },
      reason: "You received this email because you created an Adhyayaan account with this address.",
    }),
  };
}

export function signupCodeEmail(code: string, appLink: string) {
  return {
    subject: `${code} is your Adhyayaan signup code`,
    ...accountEmail({
      tone: "security", heading: "Confirm your email", preheader: "Enter this code on the signup page within 10 minutes.",
      greeting: "Hello,",
      description: "Enter this code on the Adhyayaan signup page to confirm that this email address is yours.",
      code,
      action: { href: appLink, label: "Open the signup page" },
      facts: ["Works once", "Expires in 10 minutes"],
      notice: { heading: "If you didn’t try to sign up", body: "You can ignore this email. No account is created without the code." },
      reason: "You received this email because someone started creating an Adhyayaan account with this address.",
    }),
  };
}

/** Most notices listed in one digest; the rest are counted and left to the Saved page. */
const DIGEST_MAX_ITEMS = 8;

export function jobhuntDigestEmail(name: string, items: { postId: string; title: string; kind: "closes" | "opens"; day: string }[], origin: string) {
  const shown = items.slice(0, DIGEST_MAX_ITEMS);
  const more = items.length - shown.length;
  const day = (d: string) => new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  return {
    subject: items.length === 1 ? "JobHunt this week: 1 notice to watch" : `JobHunt this week: ${items.length} notices to watch`,
    ...accountEmail({
      tone: "welcome", heading: "Your JobHunt week", preheader: "Saved and tracked notices that open or close in the next 7 days.",
      greeting: greetingFor(name),
      description: "Here are the notices you saved or track that open or close in the next 7 days.",
      stepsHeading: "Dates to watch",
      steps: shown.map((item) => ({
        title: item.title,
        body: `${item.kind === "closes" ? "Applications close" : "Applications open"} ${day(item.day)}.`,
      })),
      action: { href: `${origin}/jobhunt/saved`, label: "Open JobHunt" },
      ...(more > 0 ? { facts: [`And ${more} more in JobHunt`] } : {}),
      notice: { heading: "Check the official notice", body: "Dates come from official notices and can change. Always confirm on the official notice before you apply." },
      reason: "You received this email because you turned on “Weekly email” in your JobHunt career profile. Turn it off there to stop these emails.",
    }),
  };
}

/** Daily email of guide notes the student has not read yet. Each item is the note's bell notification: who wrote it, and the start of the note. */
export function logbookNotesDigestEmail(name: string, notes: { title: string; body: string }[], origin: string) {
  const shown = notes.slice(0, DIGEST_MAX_ITEMS);
  const more = notes.length - shown.length;
  return {
    subject: notes.length === 1 ? "You have 1 unread note from your guide" : `You have ${notes.length} unread notes from your guide`,
    ...accountEmail({
      tone: "welcome", heading: "Notes from your guide", preheader: "Feedback on your logbook that you have not read yet.",
      greeting: greetingFor(name),
      description: "Your guide left feedback on your logbook entries. Read it in your logbook, and reply to your guide there if you have questions.",
      stepsHeading: notes.length === 1 ? "Unread note" : "Unread notes",
      steps: shown.map((note) => ({ title: note.title, body: note.body })),
      action: { href: `${origin}/logbook`, label: "Open your logbook" },
      ...(more > 0 ? { facts: [`And ${more} more in your logbook`] } : {}),
      reason: "You received this email because you turned on “Email me unread guide notes” in your notification settings. Turn it off there to stop these emails.",
    }),
  };
}
