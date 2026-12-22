import { learningV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { rpc } from "./rpc/client";

/**
 * Enrolments as Learning has them now, for services that decide access from them (who may read a conversation,
 * which learners a guide may give a project). Never a projection. Learning unreachable: the call throws and the
 * request fails (closed).
 */
export type LiveEnrollment = {
  id: string; userId: string; courseId: string; guideId: string | null; status: string; hours: number;
  createdAt: Date; mentorshipGuideAssignedAt: Date | null;
  /** Learning's row version, and the key epoch that seeds a new conversation. */
  version: number; seedKeyEpoch: string;
};

const fromWire = (row: learningV1.Enrollment): LiveEnrollment => ({
  id: row.id, userId: row.learnerId, courseId: row.courseId, guideId: row.guideId || null, status: row.status, hours: row.hours,
  createdAt: new Date(row.createdAt), mentorshipGuideAssignedAt: row.guideAssignedAt ? new Date(row.guideAssignedAt) : null,
  version: Number(row.version), seedKeyEpoch: row.mentorshipKeyEpoch || "initial",
});

export async function listLiveEnrollments(caller: ServiceName, request: Partial<Omit<learningV1.ListEnrollmentsRequest, "$typeName">>) {
  const { enrollments } = await rpc(caller, "learning", learningV1.EnrollmentService).listEnrollments(request);
  return enrollments.map(fromWire);
}

export async function liveEnrollment(caller: ServiceName, enrollmentId: string): Promise<LiveEnrollment | null> {
  return (await listLiveEnrollments(caller, { enrollmentIds: [enrollmentId] }))[0] ?? null;
}

/** The student's own enrolments, or the ones assigned to the guide; newest first. */
export async function liveEnrollmentsOf(caller: ServiceName, user: { id: string; role: string }): Promise<LiveEnrollment[]> {
  const rows = await listLiveEnrollments(caller, user.role === "student" ? { learnerIds: [user.id] } : { guideId: user.id });
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Of these enrolments, the ones assigned to the guide in the course. */
export async function liveGuideAssignments(caller: ServiceName, guideId: string, courseId: string, enrollmentIds: string[]): Promise<LiveEnrollment[]> {
  if (!enrollmentIds.length) return [];
  return listLiveEnrollments(caller, { enrollmentIds, guideId, courseId });
}
