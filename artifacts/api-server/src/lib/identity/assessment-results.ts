import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db, learners } from "@workspace/db";
import type { EventHandler } from "../kafka/consumer";
import { publishLearnerChange } from "./learner-events";

type Executor = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Records a completed assessment gate; only a later time moves it, so repeats and reorderings are harmless. */
export async function recordAssessmentCompleted(tx: Executor, learnerId: string, at: Date): Promise<void> {
  const updated = await tx.update(learners).set({ assessmentCompletedAt: at })
    .where(and(eq(learners.id, learnerId), or(isNull(learners.assessmentCompletedAt), lt(learners.assessmentCompletedAt, at))))
    .returning({ id: learners.id });
  if (updated.length) await publishLearnerChange(tx, learnerId);
}

/** Consumer group "identity-assessments": assessment.submitted (Learning) and profile.core_completed (Profile). */
export const handleAssessmentResult: EventHandler = async (event, tx) => {
  if (!event.learnerId) return;
  const at = event.type === "profile.core_completed"
    ? new Date(String((event.payload as { completedAt?: string }).completedAt || event.occurredAt.toISOString()))
    : event.occurredAt;
  await recordAssessmentCompleted(tx, event.learnerId, at);
};
