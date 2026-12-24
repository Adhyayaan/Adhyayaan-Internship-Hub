import type { ServiceName } from "../services/registry";
import { logger } from "./logger";
import { owns } from "./runtime";

/**
 * Every platform feature that calls text AI, and the service whose code makes the call. The usage event
 * goes out through that service's outbox, so this must match where the calling code runs.
 */
export const AI_AREAS = {
  mentor: "ai",
  adhya: "ai",
  "live-review": "ai",
  "study-teacher": "learning",
  "project-brief": "projects",
  "project-evaluation": "projects",
  "jobhunt-syllabus": "jobhunt",
  "jobhunt-notices": "jobhunt",
  "study-book-generation": "courses",
} as const satisfies Record<string, ServiceName>;
export type AiArea = keyof typeof AI_AREAS;

/** What a text AI call is for and who it is for (null when no person asked: shared content, scheduled work). */
export type AiUsageTag = { area: AiArea; userId: string | null };

/** Token counts as the OpenAI-shaped responses report them (Anthropic's are converted to this shape). */
export type TokenUsage = { prompt_tokens?: number | null; completion_tokens?: number | null } | null | undefined;

const tokens = (value: number | null | undefined) => Math.min(Math.max(Math.round(Number(value) || 0), 0), 2 ** 31 - 1);

/** The event payload for one call, or null when the provider reported no usage. */
export function usagePayload(tag: AiUsageTag, provider: string, model: string, usage: TokenUsage) {
  const inputTokens = tokens(usage?.prompt_tokens);
  const outputTokens = tokens(usage?.completion_tokens);
  if (!inputTokens && !outputTokens) return null;
  return { area: tag.area, provider, model: (model || "unknown").slice(0, 120), inputTokens, outputTokens };
}

/**
 * Records the tokens one text AI call used as an ai.usage_recorded event (AI keeps the report). Never throws:
 * a lost usage row must not fail the learner's request.
 */
export async function recordAiUsage(tag: AiUsageTag, provider: string, model: string, usage: TokenUsage): Promise<void> {
  const payload = usagePayload(tag, provider, model, usage);
  if (!payload) return;
  const producer = AI_AREAS[tag.area];
  // Another service's outbox would be published under a topic this process may not write.
  if (!owns(producer)) {
    logger.warn({ area: tag.area, producer }, "AI usage tagged with an area of another service; not recorded");
    return;
  }
  try {
    // Loaded here so the shared AI client does not pull the database into everything that imports it.
    const [{ db }, { emitEvent }] = await Promise.all([import("@workspace/db"), import("./events")]);
    await emitEvent(db, {
      type: "ai.usage_recorded", producer, learnerId: tag.userId, partitionKey: tag.userId ?? tag.area, payload,
    });
  } catch (error) {
    logger.warn({ err: error, area: tag.area }, "Could not record AI usage");
  }
}

const DAY_MS = 86_400_000;
// India has one offset all year (UTC+5:30, no daylight saving).
const IST_MS = 330 * 60_000;

/** The India dates of a period of `days` days ending today, and the instants it starts and ends. */
export function reportPeriod(days: number, now = new Date()) {
  const todayStart = Math.floor((now.getTime() + IST_MS) / DAY_MS) * DAY_MS - IST_MS;
  const start = new Date(todayStart - (days - 1) * DAY_MS);
  const end = new Date(todayStart + DAY_MS);
  const dayKey = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);
  const keys = Array.from({ length: days }, (_, i) => dayKey(start.getTime() + i * DAY_MS));
  return { start, end, previousStart: new Date(start.getTime() - days * DAY_MS), from: keys[0]!, to: keys[keys.length - 1]!, keys };
}
