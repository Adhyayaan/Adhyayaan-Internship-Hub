import { db } from "@workspace/db";
import { identityV1, learningV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import type { DirectoryTables } from "./directory-consumers";
import { applyEnrollment, applyLearner } from "./projections";
import { rpc } from "./rpc/client";

export type DirectoryService = "identity" | "profile" | "learning" | "communication" | "projects";
export const DIRECTORY_SERVICES: DirectoryService[] = ["identity", "profile", "learning", "communication", "projects"];

async function tablesOf(service: DirectoryService): Promise<DirectoryTables> {
  switch (service) {
    case "identity": return (await import("./identity/directory")).TABLES;
    case "profile": return (await import("./profile-directory")).TABLES;
    case "learning": return (await import("./learning-directory")).TABLES;
    case "communication": return (await import("./communication/directory")).TABLES;
    case "projects": return (await import("./projects-directory")).TABLES;
  }
}

/**
 * Seeds a service's directories from the owners' snapshots (Identity's learners, Learning's
 * enrolments). Safe to run while the directory consumer is running and to repeat: rows are applied
 * only when newer, so the snapshot and the event stream converge. Run it before a service's reads
 * switch to its directory, and after restoring a directory from backup.
 */
export async function backfillDirectories(service: DirectoryService, log: (line: string) => void = () => {}): Promise<{ learners: number; enrollments: number }> {
  // Communication also keeps a mentorship room per enrolment, seeded with Learning's key epoch so existing keys stay valid.
  const applyRoom = service === "communication" ? (await import("./communication/rooms")).applyEnrollmentToRoom : null;
  const tables = await tablesOf(service);
  const caller = service as ServiceName;
  let learnerCount = 0;
  let enrollmentCount = 0;
  if (tables.learners) {
    const table = tables.learners;
    for await (const page of rpc(caller, "identity", identityV1.IdentityService).snapshotLearners({ pageSize: 1000 })) {
      await db.transaction(async (tx) => {
        for (const learner of page.learners) {
          await applyLearner(tx, table, {
            id: learner.id, name: learner.name, email: learner.email, college: learner.college, discipline: learner.discipline, role: learner.role,
            assessmentCompletedAt: learner.assessmentCompletedAt ? new Date(learner.assessmentCompletedAt) : null,
            createdAt: new Date(learner.createdAt), erased: false, version: Number(learner.version),
          });
        }
      });
      learnerCount += page.learners.length;
      log(`${service}: ${learnerCount} learners`);
    }
  }
  if (tables.enrollments) {
    const table = tables.enrollments;
    for await (const page of rpc(caller, "learning", learningV1.EnrollmentService).snapshotEnrollments({ pageSize: 1000 })) {
      await db.transaction(async (tx) => {
        for (const row of page.enrollments) {
          await applyEnrollment(tx, table, {
            id: row.id, learnerId: row.learnerId, courseId: row.courseId, guideId: row.guideId || null, status: row.status, hours: row.hours,
            createdAt: new Date(row.createdAt), deleted: false, version: Number(row.version),
          });
          if (applyRoom) {
            await applyRoom(tx, {
              enrollmentId: row.id, learnerId: row.learnerId, guideId: row.guideId || null, version: Number(row.version),
              keyEpoch: row.mentorshipKeyEpoch, guideAssignedAt: row.guideAssignedAt ? new Date(row.guideAssignedAt) : null,
            });
          }
        }
      });
      enrollmentCount += page.enrollments.length;
      log(`${service}: ${enrollmentCount} enrolments`);
    }
  }
  return { learners: learnerCount, enrollments: enrollmentCount };
}
