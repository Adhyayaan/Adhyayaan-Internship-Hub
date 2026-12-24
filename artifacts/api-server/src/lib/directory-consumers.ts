import type { EnrollmentDirectoryTable, LearnerDirectoryTable } from "@workspace/db";
import type { EventHandler } from "./kafka/consumer";
import { applyEnrollment, applyLearner, enrollmentFromEvent, learnerFromEvent } from "./projections";

/** A consumer that keeps a service's directory tables current from learner.changed and enrollment.changed. */
export function directoryHandler(tables: { learners?: LearnerDirectoryTable; enrollments?: EnrollmentDirectoryTable }): EventHandler {
  return async (event, tx) => {
    if (event.type === "learner.changed" && tables.learners) await applyLearner(tx, tables.learners, learnerFromEvent(event));
    if (event.type === "enrollment.changed" && tables.enrollments) await applyEnrollment(tx, tables.enrollments, enrollmentFromEvent(event));
  };
}

export type DirectoryTables = { learners?: LearnerDirectoryTable; enrollments?: EnrollmentDirectoryTable };
