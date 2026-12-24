import { aiConversations, aiMessages, aiUsage } from "@workspace/db";
import { del, erasureHandler, nul, type ErasurePlan } from "../run";

/** What erasing a learner means in AI (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  rules: [del(aiConversations, aiConversations.userId), del(aiMessages, aiMessages.userId), nul(aiUsage, aiUsage.userId)],
};

export const handler = erasureHandler("ai", plan);
