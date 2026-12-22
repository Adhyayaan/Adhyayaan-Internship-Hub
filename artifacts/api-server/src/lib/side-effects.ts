import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * EXTERNAL_SIDE_EFFECTS=off (local development, `pnpm local`) keeps the platform from reaching real people or
 * third-party accounts: email is written to LOCAL_MAIL_DIR instead of sent, Google Calendar events are refused as
 * if no calendar were connected, and Google grants are not revoked. Unset (production) means on.
 * The platform has no SMS or payment integration; anything added later must check this too.
 */
export const externalSideEffectsOff = (env: NodeJS.ProcessEnv = process.env) => env.EXTERNAL_SIDE_EFFECTS === "off";

/** LOCAL_EMAIL=resend (an explicit opt-in in .local/local.env) sends real email through Resend while the rest stays off. */
export const emailOff = (env: NodeJS.ProcessEnv = process.env) => externalSideEffectsOff(env) && env.LOCAL_EMAIL !== "resend";

/** Writes a message that would have been sent to LOCAL_MAIL_DIR (one JSON file each) and returns its path. */
export function captureLocally(kind: string, message: object, env: NodeJS.ProcessEnv = process.env): string {
  const dir = env.LOCAL_MAIL_DIR?.trim() || path.join(process.cwd(), ".local-mail");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${new Date().toISOString().replaceAll(":", "-")}-${kind}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.json`);
  writeFileSync(file, `${JSON.stringify(message, null, 2)}\n`, { mode: 0o600 });
  return file;
}
