import { identityEnrollmentDirectory, learnerSessions, oauthAccounts, passwordResetTokens, superadminGuidePasswordAudit, superadminRoleAudit } from "@workspace/db";
import { del, nul, type ErasurePlan } from "../run";

/** What erasing a learner means in Identity (run when the erasure is requested, by lib/identity/erasure.ts). */
export const plan: ErasurePlan = {
  rules: [
    del(learnerSessions, learnerSessions.userId), del(passwordResetTokens, passwordResetTokens.userId), del(oauthAccounts, oauthAccounts.userId),
    nul(superadminRoleAudit, superadminRoleAudit.actorId), nul(superadminRoleAudit, superadminRoleAudit.targetId),
    nul(superadminGuidePasswordAudit, superadminGuidePasswordAudit.actorId), nul(superadminGuidePasswordAudit, superadminGuidePasswordAudit.targetId),
  ],
  enrollmentDirectory: identityEnrollmentDirectory,
};
