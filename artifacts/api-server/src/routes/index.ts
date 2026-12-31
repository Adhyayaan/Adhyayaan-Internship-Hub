import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import learningRouter from "./learning";
import aiRouter from "./ai-mentor";
import speechRouter from "./speech";
import liveRouter from "./live";
import studyRouter from "./study";
import studyBooksRouter from "./study-books";
import studyMediaRouter from "./study-media";
import studyImagesRouter from "./study-images";
import assessmentRouter from "./assessment";
import learningProfileRouter from "./learning-profile";
import profileRouter from "./profile";
import adminLearnersRouter from "./admin-learners";
import adminGuidesRouter from "./admin-guides";
import adminEnrollmentsRouter from "./admin-enrollments";
import superadminAccountsRouter from "./superadmin-accounts";
import superadminLearningRouter from "./superadmin-learning";
import guideLearningRouter from "./guide-learning";
import guideReportsRouter from "./guide-reports";
import coursesRouter from "./courses";
import practiceRouter from "./practice";
import gamesRouter from "./games";
import mentorshipRouter from "./mentorship";
import supportGroupsRouter from "./support-groups";
import guideSupportReviewRouter from "./guide-support-review";
import projectWorkRouter from "./project-work";
import jobhuntProfileRouter from "./jobhunt-profile";
import jobhuntJobsRouter from "./jobhunt-jobs";
import jobhuntApplicationsRouter from "./jobhunt-applications";
import jobhuntExamsRouter from "./jobhunt-exams";
import jobhuntStudyRouter from "./jobhunt-study";
import adhyaRouter from "./adhya";
import superadminAiUsageRouter from "./superadmin-ai-usage";
import superadminJobhuntRouter from "./superadmin-jobhunt";
import superadminJobhuntSourcesRouter from "./superadmin-jobhunt-sources";
import notificationsRouter from "./notifications";
import reelsRouter from "./reels";
import { checkAssessment, requireTemporaryPasswordChangeComplete } from "../lib/auth";

export const ROUTERS = {
  health: healthRouter, auth: authRouter, assessment: assessmentRouter, learningProfile: learningProfileRouter,
  profile: profileRouter, adminLearners: adminLearnersRouter, adminGuides: adminGuidesRouter, adminEnrollments: adminEnrollmentsRouter,
  superadminAccounts: superadminAccountsRouter, superadminLearning: superadminLearningRouter, superadminJobhunt: superadminJobhuntRouter,
  superadminJobhuntSources: superadminJobhuntSourcesRouter, notifications: notificationsRouter, guideLearning: guideLearningRouter,
  guideReports: guideReportsRouter, courses: coursesRouter, practice: practiceRouter, games: gamesRouter,
  mentorship: mentorshipRouter, supportGroups: supportGroupsRouter, guideSupportReview: guideSupportReviewRouter, projectWork: projectWorkRouter,
  jobhuntProfile: jobhuntProfileRouter, jobhuntJobs: jobhuntJobsRouter, jobhuntApplications: jobhuntApplicationsRouter,
  jobhuntExams: jobhuntExamsRouter, jobhuntStudy: jobhuntStudyRouter, adhya: adhyaRouter, learning: learningRouter,
  ai: aiRouter, speech: speechRouter, live: liveRouter, study: studyRouter, studyBooks: studyBooksRouter,
  studyMedia: studyMediaRouter, reels: reelsRouter, studyImages: studyImagesRouter, superadminAiUsage: superadminAiUsageRouter,
} satisfies Record<string, IRouter>;
export type RouterName = keyof typeof ROUTERS;

const PASSWORD_GATE = Symbol("password gate");
const ASSESSMENT_GATE = Symbol("assessment gate");
export const ASSESSMENT_PATHS = ["/dashboard", "/enrollments", "/logs", "/ai", "/practice", "/study", "/study-books", "/jobhunt", "/reels"];

/** Mount order matters: each gate applies to every router mounted after it. */
const ORDER: (RouterName | typeof PASSWORD_GATE | typeof ASSESSMENT_GATE)[] = [
  "health", "auth", PASSWORD_GATE, "assessment", "learningProfile", "profile", "adminLearners", "adminGuides", "adminEnrollments",
  "superadminAccounts", "superadminLearning", "superadminJobhunt", "superadminJobhuntSources", "superadminAiUsage", "notifications", "guideLearning",
  "guideReports", "mentorship", "supportGroups", "guideSupportReview", "projectWork", ASSESSMENT_GATE,
  "jobhuntProfile", "jobhuntJobs", "jobhuntApplications", "jobhuntExams", "jobhuntStudy", "adhya", "courses", "learning", "ai", "practice", "games",
  "speech", "live", "study", "studyBooks", "studyMedia", "reels", "studyImages",
];

/** The /api router with every gate in place, mounting only the routers a process serves. */
export function buildRouter(include: (name: RouterName) => boolean = () => true): IRouter {
  const router: IRouter = Router();
  for (const step of ORDER) {
    if (step === PASSWORD_GATE) router.use(requireTemporaryPasswordChangeComplete);
    else if (step === ASSESSMENT_GATE) router.use(ASSESSMENT_PATHS, checkAssessment);
    else if (include(step)) router.use(ROUTERS[step]);
  }
  return router;
}
