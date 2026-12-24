import { sql } from "drizzle-orm";
import type { db } from "@workspace/db";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Serialises a service's erasure of a learner with its consumers' writes about them. Consumers take
 * the lock shared before checking the tombstone; erasure takes it exclusive. Without it, a consumer
 * could check (no tombstone yet), the erasure commit, and the consumer then write the data back.
 * Transaction-scoped: released at commit or rollback.
 */
export async function lockSubject(tx: Transaction, service: string, learnerId: string, mode: "shared" | "exclusive"): Promise<void> {
  const key = sql`hashtextextended(${`erasure:${service}:${learnerId}`}, 0)`;
  await tx.execute(mode === "shared" ? sql`select pg_advisory_xact_lock_shared(${key})` : sql`select pg_advisory_xact_lock(${key})`);
}
