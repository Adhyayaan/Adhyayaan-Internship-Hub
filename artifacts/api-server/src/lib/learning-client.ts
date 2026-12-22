import { learningV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

/** What the learner's practice says about the level to pitch help at, from Learning. */
export type PracticeContext = { difficulty: number; weakConcepts: string[]; teachingPlan: string[]; profilePrompt: string | null };

/**
 * Learning's practice context for the AI mentor. If Learning cannot answer, the mentor still helps at the
 * starting level: personalisation is lost for that answer, nothing is shown that the learner may not see.
 */
export async function practiceContextOf(caller: ServiceName, learnerId: string, courseId?: string): Promise<PracticeContext> {
  try {
    const reply = await rpc(caller, "learning", learningV1.LearnerRecordsService).getPracticeContext({ learnerId, courseId: courseId ?? "" });
    return { difficulty: reply.difficulty, weakConcepts: reply.weakConcepts, teachingPlan: reply.teachingPlan, profilePrompt: reply.profilePrompt || null };
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Practice context unavailable; using the starting level");
    return { difficulty: 1, weakConcepts: [], teachingPlan: [], profilePrompt: null };
  }
}
