import { studyBookEditions } from "@workspace/db";
import { del, nul, erasureHandler, type ErasurePlan } from "../run";

/** What erasing a learner means in Courses (see ../run.ts and plans.test.mjs). */
export const plan: ErasurePlan = {
  // A guide's own study-book editions go with them (learning_study_book_locales follow by cascade).
  rules: [del(studyBookEditions, studyBookEditions.guideId), nul(studyBookEditions, studyBookEditions.createdBy)],
};

export const handler = erasureHandler("courses", plan);
