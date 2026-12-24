import { identityV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

/**
 * Tells Identity the learner passed the assessment gate, right after the caller's transaction committed
 * (which also emitted assessment.submitted or profile.core_completed). The call makes the gate open on
 * the learner's next request; if it fails, Identity's consumer applies the event a moment later.
 */
export async function reportAssessmentCompleted(caller: ServiceName, learnerId: string, completedAt: Date): Promise<void> {
  try {
    await rpc(caller, "identity", identityV1.IdentityService).markAssessmentCompleted({ learnerId, completedAt: completedAt.toISOString() });
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error), learnerId }, "Identity did not take the assessment result now; its event will");
  }
}
