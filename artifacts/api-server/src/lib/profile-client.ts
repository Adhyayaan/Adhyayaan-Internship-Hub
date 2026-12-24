import { profileV1 } from "@workspace/contracts";
import type { ServiceName } from "../services/registry";
import { courses } from "./catalog";
import { matchCourses } from "./course-match";
import type { AiProfile } from "./learning-profile-derive";
import { logger } from "./logger";
import { rpc } from "./rpc/client";

/**
 * The learner's AI profile from Profile, or null when there is none or Profile cannot answer. Only
 * personalisation hangs on it: callers fall back to the older teaching signals, so a Profile outage
 * changes how help is worded, never who may see what.
 */
export async function aiProfileOf(caller: ServiceName, learnerId: string): Promise<{ profile: AiProfile; prompt: string } | null> {
  try {
    const reply = await rpc(caller, "profile", profileV1.LearnerProfileService).getAiProfile({ learnerId });
    return reply.found ? { profile: JSON.parse(reply.aiProfileJson) as AiProfile, prompt: reply.prompt } : null;
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Learning profile unavailable; continuing without it");
    return null;
  }
}

export async function aiProfilePromptOf(caller: ServiceName, learnerId: string): Promise<string | null> {
  return (await aiProfileOf(caller, learnerId))?.prompt ?? null;
}

/**
 * Internships that fit the learner, best first, from Profile. Without Profile the same pure ranking runs on the
 * subject alone, as Profile itself does before a learning profile exists.
 */
export async function courseMatchesOf(caller: ServiceName, learner: { id: string; discipline: string }, exclude: string[], limit: number) {
  try {
    const reply = await rpc(caller, "profile", profileV1.LearnerProfileService).matchCourses({
      learnerId: learner.id, discipline: learner.discipline, excludeCourseIds: exclude, limit,
    });
    return reply.matches.flatMap((match) => courses.find((course) => course.id === match.courseId) ?? []);
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Course matches unavailable; ranking by subject");
    const ranked = matchCourses({ courses, exclude, limit, discipline: learner.discipline, context: null, scales: {}, interests: null });
    return ranked.flatMap((match) => courses.find((course) => course.id === match.courseId) ?? []);
  }
}
