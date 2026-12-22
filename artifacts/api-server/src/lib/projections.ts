import { sql } from "drizzle-orm";
import { db, type EnrollmentDirectoryTable, type LearnerDirectoryTable } from "@workspace/db";
import type { DeliveredEvent } from "./events";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Transaction | typeof db;

/** A learner as projections store it, from learner.changed or an Identity snapshot. */
export type LearnerRecord = {
  id: string; name: string; email: string; college: string; discipline: string; role: string;
  assessmentCompletedAt: Date | null; createdAt: Date; erased: boolean; version: number;
};
export type EnrollmentRecord = {
  id: string; learnerId: string; courseId: string; guideId: string | null; status: string; hours: number; createdAt: Date;
  deleted: boolean; version: number;
};

/** Writes the row only if it is new or newer than the stored version: events and snapshots converge in any order. */
export async function applyLearner(executor: Executor, table: LearnerDirectoryTable, record: LearnerRecord): Promise<void> {
  const values = record.erased
    ? { id: record.id, name: "", email: "", college: "", discipline: "", role: "student", assessmentCompletedAt: null, createdAt: record.createdAt, erased: true, version: record.version }
    : record;
  const { id: _id, ...set } = values;
  // An erased row stays erased: a replayed older event or a stale snapshot cannot restore the person.
  await executor.insert(table).values(values).onConflictDoUpdate({
    target: table.id, set, setWhere: sql`${table.version} < excluded.version and not ${table.erased}`,
  });
}

export async function applyEnrollment(executor: Executor, table: EnrollmentDirectoryTable, record: EnrollmentRecord): Promise<void> {
  const { id: _id, ...set } = record;
  await executor.insert(table).values(record).onConflictDoUpdate({ target: table.id, set, setWhere: sql`${table.version} < excluded.version` });
}

export function learnerFromEvent(event: DeliveredEvent): LearnerRecord {
  const p = event.payload as { learnerId: string; version: string; details?: Record<string, string>; email: string; erased: boolean; assessmentCompletedAt: string; createdAt: string };
  return {
    id: p.learnerId, name: p.details?.name ?? "", email: p.email, college: p.details?.college ?? "", discipline: p.details?.discipline ?? "",
    role: p.details?.role ?? "student", assessmentCompletedAt: p.assessmentCompletedAt ? new Date(p.assessmentCompletedAt) : null,
    createdAt: p.createdAt ? new Date(p.createdAt) : event.occurredAt, erased: p.erased, version: Number(p.version),
  };
}

export function enrollmentFromEvent(event: DeliveredEvent): EnrollmentRecord {
  const p = event.payload as { enrollmentId: string; version: string; learnerId: string; courseId: string; guideId: string; status: string; deleted: boolean; createdAt: string; hours: number };
  return {
    id: p.enrollmentId, learnerId: p.learnerId, courseId: p.courseId, guideId: p.guideId || null, status: p.status, hours: p.hours,
    createdAt: new Date(p.createdAt), deleted: p.deleted, version: Number(p.version),
  };
}
