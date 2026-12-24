import { learningProfileAttempts, learningProfiles, profileAccessAudit, profileActivity, profileConsents, profileDetails, profileEnrollmentDirectory, profileLearnerDirectory, profileSignals } from "@workspace/db";
import { del, nul, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Profile (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  rules: [
    del(learningProfiles, learningProfiles.userId), del(learningProfileAttempts, learningProfileAttempts.userId),
    del(profileActivity, profileActivity.learnerId), del(profileConsents, profileConsents.learnerId), del(profileDetails, profileDetails.learnerId),
    del(profileSignals, profileSignals.learnerId), nul(profileAccessAudit, profileAccessAudit.viewerId), nul(profileAccessAudit, profileAccessAudit.learnerId),
  ],
  learnerDirectory: profileLearnerDirectory,
  enrollmentDirectory: profileEnrollmentDirectory,
};

export const handler = erasureHandler("profile", plan);
