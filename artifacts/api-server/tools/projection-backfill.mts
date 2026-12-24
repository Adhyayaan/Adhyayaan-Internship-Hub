/**
 * Seeds a service's read-only directories (learner and enrolment projections) from Identity's and
 * Learning's gRPC snapshots. Run on the service's host, with its own database and signing key:
 *
 *   SERVICE=profile DATABASE_URL=<profile db> SERVICE_KEYS_DIR=/etc/adhyayaan/keys SERVICE_DOMAIN=adhyayaan.internal \
 *     tsx tools/projection-backfill.mts profile
 *   SERVICE=all DATABASE_URL=<local db> tsx tools/projection-backfill.mts --all      # development, single process
 *
 * Idempotent and safe beside the running consumer (newer versions win). See docs/migration-progress.md.
 */
import { pool } from "@workspace/db";
import { backfillDirectories, DIRECTORY_SERVICES, type DirectoryService } from "../src/lib/directory-backfill";
import { loadServiceIdentity } from "../src/lib/service-identity";
import { runtime } from "../src/lib/runtime";

const args = process.argv.slice(2);
const targets = args.includes("--all") ? DIRECTORY_SERVICES : args.filter((arg): arg is DirectoryService => (DIRECTORY_SERVICES as string[]).includes(arg));
if (!targets.length) { console.error(`Usage: projection-backfill.mts <${DIRECTORY_SERVICES.join("|")}>... | --all`); process.exit(2); }

// The single process serves Identity and Learning in memory (it loads content first, as the RPC modules need it).
if (runtime.mode === "all") await (await import("../src/single-process")).startSingleProcess();
else loadServiceIdentity();
try {
  for (const service of targets) console.log(JSON.stringify({ service, ...(await backfillDirectories(service, (line) => console.error(line))) }));
} finally {
  await pool.end();
}
