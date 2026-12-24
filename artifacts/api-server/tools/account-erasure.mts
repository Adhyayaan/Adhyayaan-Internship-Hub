/**
 * Account erasure, operator-run on the Identity host (docs/migration-progress.md, "Account erasure"):
 *
 *   SERVICE=identity DATABASE_URL=<identity db> tsx tools/account-erasure.mts request <learner-id> --by "<who asked>" --reason "<why>"
 *   SERVICE=identity DATABASE_URL=<identity db> tsx tools/account-erasure.mts status <request-id | learner-id>
 *   SERVICE=identity DATABASE_URL=<identity db> tsx tools/account-erasure.mts overdue [--hours 24]
 *
 * `request` signs the person out, blanks the account and asks every service to erase (erasure.requested);
 * the Identity process records each service's answer and deletes the account row after the last one.
 * Nothing here can be undone. Every request is kept in identity_erasure_requests as the audit record.
 */
import { pool } from "@workspace/db";
import { ErasureRefusedError, erasureStatus, overdueErasures, requestErasure } from "../src/lib/identity/erasure";

const [command, target] = process.argv.slice(2);
const option = (name: string) => { const at = process.argv.indexOf(`--${name}`); return at >= 0 ? process.argv[at + 1] ?? "" : ""; };
const usage = () => { console.error("Usage: account-erasure.mts request <learner-id> --by <who> --reason <why> | status <id> | overdue [--hours N]"); process.exit(2); };

try {
  if (command === "request" && target) {
    const result = await requestErasure({ learnerId: target, requestedBy: option("by"), reason: option("reason") });
    console.log(JSON.stringify(result));
    if (!result.created) console.error("This account is already being erased; the existing request is shown.");
  } else if (command === "status" && target) {
    const found = await erasureStatus(target);
    if (!found.length) { console.error("No erasure request matches."); process.exitCode = 1; }
    console.log(JSON.stringify(found, null, 2));
  } else if (command === "overdue") {
    const hours = Number(option("hours") || 24);
    if (!Number.isFinite(hours) || hours < 0) usage();
    const overdue = await overdueErasures(hours * 60 * 60_000);
    console.log(JSON.stringify(overdue, null, 2));
    if (overdue.length) process.exitCode = 1;
  } else usage();
} catch (error) {
  if (!(error instanceof ErasureRefusedError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
