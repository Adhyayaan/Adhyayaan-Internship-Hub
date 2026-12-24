import { eq, sql } from "drizzle-orm";
import { db, learners, type Learner } from "@workspace/db";
import { emitEvent } from "../events";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The learner.changed payload: the account's full state as other services may copy it. */
export function learnerChangedPayload(row: Learner) {
  return {
    learnerId: row.id,
    version: String(row.version),
    details: { name: row.name, college: row.college, discipline: row.discipline, lifeStage: row.lifeStage, role: row.role },
    email: row.email,
    erased: row.erasedAt !== null,
    mustChangePassword: row.mustChangePassword,
    assessmentRequired: row.assessmentRequired,
    assessmentCompletedAt: row.assessmentCompletedAt?.toISOString() ?? "",
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Call in the transaction of every change to a learner row. Bumps the version under the row lock and
 * emits learner.changed with the full new state, so projections converge whatever order they see
 * events and snapshots in. Returns the updated row.
 */
export async function publishLearnerChange(tx: Transaction, learnerId: string): Promise<Learner | null> {
  const [row] = await tx.update(learners).set({ version: sql`${learners.version} + 1` }).where(eq(learners.id, learnerId)).returning();
  if (!row) return null;
  await emitEvent(tx, { type: "learner.changed", learnerId: row.id, key: `${row.id}:${row.version}`, payload: learnerChangedPayload(row) });
  return row;
}
