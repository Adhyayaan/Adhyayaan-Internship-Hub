import { Code, ConnectError } from "@connectrpc/connect";
import { profileV1 } from "@workspace/contracts";
// The learning-profile modules read the catalogue at import, and RPC modules load before content does.
const learningProfile = () => import("../lib/learning-profile");
import { PERSONALISATION_PURPOSES, profileSignalsForPurpose, type PersonalisationPurpose } from "../lib/profile";
import { defineRpc } from "../lib/rpc/define";

export const profileRpc = defineRpc({
  owner: "profile",
  service: profileV1.SignalsService,
  callers: {
    // The services that personalise: Courses (course order), Learning (practice level), AI (context), Reels (feed).
    getSignals: ["courses", "learning", "ai", "reels"],
  },
  impl: {
    async getSignals({ learnerId, purpose }) {
      if (!learnerId || !(PERSONALISATION_PURPOSES as readonly string[]).includes(purpose)) {
        throw new ConnectError("Give learnerId and a known purpose.", Code.InvalidArgument);
      }
      const result = await profileSignalsForPurpose(learnerId, purpose as PersonalisationPurpose);
      return { consented: result.granted, signalsJson: JSON.stringify(result.signals) };
    },
  },
});

export const learnerProfileRpc = defineRpc({
  owner: "profile",
  service: profileV1.LearnerProfileService,
  callers: {
    // AI features and Learning's study help word their answers for the learner.
    getAiProfile: ["ai", "learning"],
    // Learning's dashboard suggests internships that fit.
    matchCourses: ["learning"],
  },
  impl: {
    async getAiProfile({ learnerId }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      const [{ learnerAiProfile }, { aiProfilePrompt }] = await Promise.all([learningProfile(), import("../lib/learning-profile-derive")]);
      const profile = await learnerAiProfile(learnerId);
      return profile ? { found: true, aiProfileJson: JSON.stringify(profile), prompt: aiProfilePrompt(profile) } : { found: false };
    },
    async matchCourses({ learnerId, discipline, excludeCourseIds, limit }) {
      if (!learnerId) throw new ConnectError("Give learnerId.", Code.InvalidArgument);
      const { profileCourseMatches } = await learningProfile();
      const result = await profileCourseMatches({ id: learnerId, discipline }, excludeCourseIds, Math.min(Math.max(limit || 4, 1), 20));
      return { basedOn: result.basedOn, matches: result.items.map((item) => ({ courseId: item.course.id, fit: item.fit, reasons: item.reasons })) };
    },
  },
});
