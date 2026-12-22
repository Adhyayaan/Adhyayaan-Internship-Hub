import { and, eq, getTableColumns, inArray, isNotNull } from "drizzle-orm";
import type { AnyPgColumn, AnyPgTable, PgTable } from "drizzle-orm/pg-core";
import { aiActiveRequests, db, erasedSubjects, eventOutbox, type EnrollmentDirectoryTable, type LearnerDirectoryTable } from "@workspace/db";
import type { ServiceName } from "../../services/registry";
import { emitEvent } from "../events";
import type { EventHandler } from "../kafka/consumer";
import { applyLearner } from "../projections";
import { queueStorageDeletions, type StoredFile } from "../storage-deletions";
import { lockSubject } from "./subject-lock";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * What a service does to one learner-keyed column. These mirror the foreign keys to learners that the
 * shared database enforced (cascade → delete, set null → null), which phase 3 drops: the erasure
 * event path replaces them. src/lib/erasure/plans.test.mjs fail if a learner-keyed column has
 * no rule, or a rule disagrees with the schema.
 */
export type ErasureRule = { table: AnyPgTable; column: AnyPgColumn; action: "delete" | "null" };
/** Rows of the learner's enrolments that another service keeps (cross-owner foreign keys to learning_enrollments). */
export type EnrollmentRule = { table: AnyPgTable; column: AnyPgColumn };
/** Work a rule cannot express (events, key rotation). Runs first, before any rule. Returns counts and an after-commit step. */
type Custom = (tx: Transaction, learnerId: string, requestId: string) => Promise<{ deleted?: number; anonymised?: number; afterCommit?: () => void }>;

export type ErasurePlan = {
  rules: ErasureRule[];
  /** Which enrolments are the learner's, as this service knows them (its directory and own rows). */
  enrollmentsOf?: (tx: Transaction, learnerId: string) => Promise<string[]>;
  byEnrollment?: EnrollmentRule[];
  /** Stored files whose rows the rules delete, collected before deleting (directly or by cascade). */
  files?: (tx: Transaction, learnerId: string, enrollmentIds: string[]) => Promise<StoredFile[]>;
  learnerDirectory?: LearnerDirectoryTable;
  enrollmentDirectory?: EnrollmentDirectoryTable;
  custom?: Custom;
};

export const del = (table: AnyPgTable, column: AnyPgColumn): ErasureRule => ({ table, column, action: "delete" });
export const nul = (table: AnyPgTable, column: AnyPgColumn): ErasureRule => ({ table, column, action: "null" });
const ids = (rows: { id: string }[]) => [...new Set(rows.map((row) => row.id))];
export const directoryEnrollments = (table: EnrollmentDirectoryTable) => async (tx: Transaction, learnerId: string) =>
  ids(await tx.select({ id: table.id }).from(table).where(eq(table.learnerId, learnerId)));


export type ErasureResult = { deleted: number; anonymised: number; afterCommit?: () => void };

const count = (result: unknown) => (result as { rowCount?: number | null }).rowCount ?? 0;
const keyOf = (table: AnyPgTable, column: AnyPgColumn) => {
  const entry = Object.entries(getTableColumns(table as PgTable)).find(([, candidate]) => candidate === column);
  if (!entry) throw new Error(`Erasure rule: column ${column.name} is not in its table`);
  return entry[0];
};

/**
 * Erases one learner from one service's tables, in the caller's transaction: the plan's custom step,
 * files queued for removal, rows of the learner's enrolments, every learner-keyed column, the
 * service's directories, its share of the platform tables, and finally the tombstone that makes its
 * consumers drop any later or replayed event about the learner. Idempotent.
 */
export async function eraseInService(tx: Transaction, service: ServiceName, plan: ErasurePlan, learnerId: string, requestId: string): Promise<ErasureResult> {
  await lockSubject(tx, service, learnerId, "exclusive");
  let deleted = 0;
  let anonymised = 0;
  const custom = plan.custom ? await plan.custom(tx, learnerId, requestId) : {};
  deleted += custom.deleted ?? 0;
  anonymised += custom.anonymised ?? 0;

  const enrollmentIds = plan.enrollmentsOf ? await plan.enrollmentsOf(tx, learnerId) : [];
  if (plan.files) await queueStorageDeletions(tx, service, await plan.files(tx, learnerId, enrollmentIds), `erasure:${requestId}`);
  if (enrollmentIds.length) {
    for (const rule of plan.byEnrollment ?? []) deleted += count(await tx.delete(rule.table as PgTable).where(inArray(rule.column, enrollmentIds)));
  }
  for (const rule of plan.rules) {
    deleted += rule.action === "delete" ? count(await tx.delete(rule.table as PgTable).where(eq(rule.column, learnerId))) : 0;
    if (rule.action === "null") {
      anonymised += count(await tx.update(rule.table as PgTable).set({ [keyOf(rule.table, rule.column)]: null }).where(eq(rule.column, learnerId)));
    }
  }
  if (plan.enrollmentDirectory) {
    const directory = plan.enrollmentDirectory;
    deleted += count(await tx.delete(directory).where(eq(directory.learnerId, learnerId)));
    anonymised += count(await tx.update(directory).set({ guideId: null }).where(eq(directory.guideId, learnerId)));
  }
  if (plan.learnerDirectory) {
    // Kept as an erased row (id only) at the highest version, so no snapshot or event can bring the person back.
    await applyLearner(tx, plan.learnerDirectory, {
      id: learnerId, name: "", email: "", college: "", discipline: "", role: "student", assessmentCompletedAt: null,
      createdAt: new Date(0), erased: true, version: Number.MAX_SAFE_INTEGER,
    });
    anonymised += 1;
  }
  deleted += count(await tx.delete(aiActiveRequests).where(eq(aiActiveRequests.userId, learnerId)));
  // Published events about the learner are no longer needed; unpublished ones stay (order) and consumers drop them.
  deleted += count(await tx.delete(eventOutbox).where(and(eq(eventOutbox.producer, service), eq(eventOutbox.learnerId, learnerId), isNotNull(eventOutbox.publishedAt))));
  await tx.insert(erasedSubjects).values({ service, learnerId, requestId }).onConflictDoNothing();
  return { deleted, anonymised, afterCommit: custom.afterCommit };
}

type Requested = { requestId: string; learnerId: string; services: string[] };

/** The `<service>-erasure` consumer: erase, then tell Identity (erasure.completed, in the same transaction). */
export const erasureHandler = (service: ServiceName, plan: ErasurePlan): EventHandler => async (event, tx) => {
  const request = event.payload as Requested;
  if (!request.services.includes(service)) return;
  const result = await eraseInService(tx, service, plan, request.learnerId, request.requestId);
  await emitEvent(tx, {
    type: "erasure.completed", producer: service, learnerId: null, partitionKey: request.learnerId, key: `${request.requestId}:${service}`,
    payload: { requestId: request.requestId, learnerId: request.learnerId, service, rowsDeleted: String(result.deleted), rowsAnonymised: String(result.anonymised) },
  });
  return result.afterCommit;
};
