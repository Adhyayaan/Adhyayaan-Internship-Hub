// Fills the Profile service's tables from existing activity. Safe to repeat.
// Run: pnpm --filter @workspace/api-server run profile:backfill (uses DATABASE_URL; check which database it points to first).
import { pool } from "@workspace/db";
import { backfillProfile } from "../lib/profile-backfill";

try {
  await backfillProfile((line) => console.log(line));
} finally {
  await pool.end();
}
