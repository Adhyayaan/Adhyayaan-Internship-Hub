import OpenAI from "openai";
import { logger } from "./logger";
import { isAccountProblem, openAIModel, shouldFallBack } from "./ai-fallback";

/**
 * All AI text generation goes through OpenRouter (OpenAI-compatible API), with OpenAI as a fallback.
 *
 * Settings (environment):
 *   OPENROUTER_API_KEY      the main provider; when it is missing, expired or out of credit, requests go to OpenAI
 *   OPENROUTER_TEXT_MODEL   default openai/gpt-5.4-mini: answers, practice papers, evaluations, feedback, reports
 *   OPENROUTER_BOOK_MODEL   default openai/gpt-5.6-terra: the offline study-book generator script
 *   OPENAI_API_KEY or AI_INTEGRATIONS_OPENAI_API_KEY   the fallback (the second is the key live practice already uses)
 *   AI_INTEGRATIONS_OPENAI_BASE_URL                    optional fallback base URL, default https://api.openai.com/v1
 *   OPENAI_FALLBACK_MODEL   used for non-OpenAI OpenRouter models, default gpt-5.4-mini
 *
 * Model ids are OpenRouter's ("provider/model"), see https://openrouter.ai/models. On the fallback, "openai/x" becomes "x".
 * Live speaking practice is the exception: it always uses OpenAI's realtime voice API (routes/live.ts).
 */
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const AI_MODEL = process.env.OPENROUTER_TEXT_MODEL || "openai/gpt-5.4-mini";
export const BOOK_MODEL = process.env.OPENROUTER_BOOK_MODEL || "openai/gpt-5.6-terra";
const FALLBACK_MODEL = process.env.OPENAI_FALLBACK_MODEL || "gpt-5.4-mini";
/** How long to skip OpenRouter after an account problem (expired key, no credit). */
const SKIP_MS = 10 * 60_000;

const openRouterKey = process.env.OPENROUTER_API_KEY;
const openAIKey = process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY;

if (!openRouterKey && !openAIKey) {
  console.warn("Neither OPENROUTER_API_KEY nor an OpenAI key is set: AI answers, practice papers and evaluations will fail until one is.");
} else if (!openRouterKey) {
  console.warn("OPENROUTER_API_KEY is not set: AI requests will go straight to OpenAI.");
}

const openRouter = new OpenAI({
  apiKey: openRouterKey || "not-configured",
  baseURL: OPENROUTER_BASE_URL,
  defaultHeaders: { "X-Title": "Adhyayaan" },
  // One retry here; the fallback is the main safety net.
  maxRetries: 1,
});

const openAI = openAIKey ? new OpenAI({
  apiKey: openAIKey,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.replace(/\/+$/, "") || "https://api.openai.com/v1",
  maxRetries: 2,
}) : null;

let skipOpenRouterUntil = 0;

type Create = OpenAI["chat"]["completions"]["create"];
type Body = Parameters<Create>[0];
type Options = Parameters<Create>[1];

async function create(body: Body, options?: Options) {
  if (openRouterKey && Date.now() >= skipOpenRouterUntil) {
    try {
      return await openRouter.chat.completions.create(body, options);
    } catch (error) {
      // A cancelled request is the caller's choice, and a bad request would fail on OpenAI too.
      if (!openAI || error instanceof OpenAI.APIUserAbortError || options?.signal?.aborted) throw error;
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      if (!shouldFallBack(status)) throw error;
      if (isAccountProblem(status)) skipOpenRouterUntil = Date.now() + SKIP_MS;
      logger.warn({ status, model: body.model, skipMinutes: isAccountProblem(status) ? SKIP_MS / 60_000 : 0 }, "OpenRouter failed; using OpenAI");
    }
  }
  if (!openAI) return openRouter.chat.completions.create(body, options);
  return openAI.chat.completions.create({ ...body, model: openAIModel(body.model, FALLBACK_MODEL) }, options);
}

/** Use like an OpenAI client: ai.chat.completions.create(...), streaming included. */
export const ai = { chat: { completions: { create: create as unknown as Create } } };
