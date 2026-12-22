import { reelComments, reelEvents, reelInteractions, reelLikes, reels, reelSaves } from "@workspace/db";
import { del, nul, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Reels (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  rules: [
    del(reelComments, reelComments.userId), nul(reelComments, reelComments.removedBy), del(reelEvents, reelEvents.userId),
    del(reelInteractions, reelInteractions.userId), del(reelLikes, reelLikes.userId), del(reelSaves, reelSaves.userId),
    nul(reels, reels.createdBy),
  ],
};

export const handler = erasureHandler("reels", plan);
