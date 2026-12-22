import { communicationV1 } from "@workspace/contracts";
import { logger } from "../logger";
import { rpc } from "../rpc/client";

/**
 * Tells Communication a learner's sessions ended, so their open chat sockets re-check now. A failure is
 * logged, not raised: the sign-out has happened, and every socket re-checks its session with Identity
 * on its heartbeat, so access still ends (fail closed), only later.
 */
export async function revokeRealtimeSessions(learnerId: string): Promise<void> {
  try {
    await rpc("identity", "communication", communicationV1.RealtimeService).revokeUserSessions({ learnerId });
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error), learnerId }, "Could not reach Communication to close chat sockets");
  }
}
