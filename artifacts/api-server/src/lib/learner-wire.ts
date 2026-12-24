import { create } from "@bufbuild/protobuf";
import type { Learner } from "@workspace/db";
import { identityV1 } from "@workspace/contracts";

/** An account as it crosses service boundaries: everything except the password hash. */
export function learnerToWire(learner: Learner & { version?: number }): identityV1.Learner {
  return create(identityV1.LearnerSchema, {
    id: learner.id, name: learner.name, email: learner.email, role: learner.role, college: learner.college,
    discipline: learner.discipline, lifeStage: learner.lifeStage, mustChangePassword: learner.mustChangePassword,
    assessmentRequired: learner.assessmentRequired, assessmentCompletedAt: learner.assessmentCompletedAt?.toISOString() ?? "",
    createdAt: learner.createdAt.toISOString(), version: BigInt(learner.version ?? 0),
  });
}

/** The Learner shape route handlers use. The password hash is never known outside Identity. */
export function learnerFromWire(wire: identityV1.Learner): Learner {
  return {
    id: wire.id, name: wire.name, email: wire.email, passwordHash: "", role: wire.role as Learner["role"], college: wire.college,
    discipline: wire.discipline, lifeStage: wire.lifeStage, mustChangePassword: wire.mustChangePassword,
    assessmentRequired: wire.assessmentRequired, assessmentCompletedAt: wire.assessmentCompletedAt ? new Date(wire.assessmentCompletedAt) : null,
    createdAt: new Date(wire.createdAt), version: Number(wire.version),
  } as Learner;
}
