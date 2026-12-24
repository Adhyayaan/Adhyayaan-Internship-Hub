import type { ConsumerGroup } from "../../services/messaging";
import type { EventHandler } from "./consumer";

/** Each consumer group's handler, loaded only in the process that runs the group. */
export const CONSUMER_HANDLERS: Record<ConsumerGroup, () => Promise<EventHandler>> = {
  profile: async () => (await import("../profile")).handleProfileEvent,
  "identity-assessments": async () => (await import("../identity/assessment-results")).handleAssessmentResult,
  "identity-directory": async () => (await import("../identity/directory")).handleIdentityDirectory,
  "profile-directory": async () => (await import("../profile-directory")).handleProfileDirectory,
  "learning-directory": async () => (await import("../learning-directory")).handleLearningDirectory,
  "communication-directory": async () => (await import("../communication/directory")).handleCommunicationDirectory,
  "projects-directory": async () => (await import("../projects-directory")).handleProjectsDirectory,
  "profile-erasure": async () => (await import("../erasure/plans/profile")).handler,
  "courses-erasure": async () => (await import("../erasure/plans/courses")).handler,
  "reels-erasure": async () => (await import("../erasure/plans/reels")).handler,
  "learning-erasure": async () => (await import("../erasure/plans/learning")).handler,
  "projects-erasure": async () => (await import("../erasure/plans/projects")).handler,
  "communication-erasure": async () => (await import("../erasure/plans/communication")).handler,
  "ai-erasure": async () => (await import("../erasure/plans/ai")).handler,
  "jobhunt-erasure": async () => (await import("../erasure/plans/jobhunt")).handler,
  "identity-erasure": async () => (await import("../identity/erasure")).handleErasureCompleted,
  "ai-usage": async () => (await import("../ai-usage-store")).handleAiUsage,
  notifications: async () => (await import("../communication/notifications")).handleNotificationRequested,
};
