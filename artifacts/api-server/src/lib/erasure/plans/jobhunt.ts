import { careerApplications, careerPreferences, careerProfiles, careerQualifications, jobhuntNotices, jobhuntSources, savedCareerJobs } from "@workspace/db";
import { del, nul, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Jobhunt (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  rules: [
    del(careerApplications, careerApplications.userId), del(careerPreferences, careerPreferences.userId), del(careerProfiles, careerProfiles.userId),
    del(careerQualifications, careerQualifications.userId), del(savedCareerJobs, savedCareerJobs.userId),
    nul(jobhuntNotices, jobhuntNotices.createdBy), nul(jobhuntNotices, jobhuntNotices.reviewedBy), nul(jobhuntSources, jobhuntSources.createdBy),
  ],
};

export const handler = erasureHandler("jobhunt", plan);
