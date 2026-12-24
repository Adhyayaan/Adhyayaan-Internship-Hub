import { eq, sql } from "drizzle-orm";
import { db, enrollments, type LearningEnrollment as Enrollment } from "@workspace/db";
import { emitEvent } from "./events";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function enrollmentChangedPayload(row: Pick<Enrollment, "id" | "userId" | "courseId" | "guideId" | "status" | "hours" | "createdAt" | "mentorshipKeyEpoch" | "mentorshipGuideAssignedAt"> & { version: number }, deleted = false) {
  return {
    enrollmentId: row.id, version: String(row.version), learnerId: row.userId, courseId: row.courseId, guideId: row.guideId ?? "",
    status: row.status, deleted, createdAt: row.createdAt.toISOString(), hours: row.hours, mentorshipKeyEpoch: row.mentorshipKeyEpoch,
    guideAssignedAt: row.guideId ? row.mentorshipGuideAssignedAt?.toISOString() ?? "" : "",
  };
}

/**
 * Call in the transaction of every change to an enrolment (Learning owns them). Bumps the version under
 * the row lock and emits enrollment.changed with the full state; per-learner order holds (partition key).
 */
export async function publishEnrollmentChange(tx: Transaction, enrollmentId: string): Promise<Enrollment | null> {
  const [row] = await tx.update(enrollments).set({ version: sql`${enrollments.version} + 1` }).where(eq(enrollments.id, enrollmentId)).returning();
  if (!row) return null;
  await emitEvent(tx, { type: "enrollment.changed", learnerId: row.userId, key: `${row.id}:${row.version}`, payload: enrollmentChangedPayload(row) });
  return row;
}
