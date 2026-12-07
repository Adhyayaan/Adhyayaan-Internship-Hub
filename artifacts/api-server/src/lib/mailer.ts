import nodemailer, { type Transporter } from "nodemailer";
import { logger } from "./logger";

/**
 * Outgoing email over SMTP. Configure with SMTP_HOST, SMTP_PORT (465 uses TLS from the start,
 * other ports upgrade with STARTTLS), SMTP_USER, SMTP_PASS and MAIL_FROM (for example
 * "Adhyayaan <no-reply@example.com>"). Without them, development servers write the message to the
 * log so links can still be tested; production servers log an error and send nothing.
 */
let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!host || !from) {
    transporter = null;
    return null;
  }
  const port = Number(process.env.SMTP_PORT ?? 587) || 587;
  const user = process.env.SMTP_USER?.trim();
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465 && port !== 25,
    auth: user ? { user, pass: process.env.SMTP_PASS ?? "" } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return transporter;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends one email. Resolves to false when it was not sent; never throws. */
export async function sendMail(message: MailMessage): Promise<boolean> {
  const transport = getTransporter();
  if (!transport) {
    if (process.env.NODE_ENV !== "production") {
      logger.info({ to: message.to, subject: message.subject, text: message.text },
        "SMTP is not configured, so this email was not sent. Development copy follows");
    } else {
      logger.error({ subject: message.subject }, "SMTP is not configured: set SMTP_HOST and MAIL_FROM to send email");
    }
    return false;
  }
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM, ...message });
    return true;
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : String(error), subject: message.subject }, "Could not send email");
    return false;
  }
}
