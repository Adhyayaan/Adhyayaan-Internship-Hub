import OpenAI from "openai";

/**
 * All AI text generation goes through OpenRouter (OpenAI-compatible API).
 *
 * Settings (environment):
 *   OPENROUTER_API_KEY      required; without it AI features answer with their usual "could not respond" errors
 *   OPENROUTER_TEXT_MODEL   default openai/gpt-5.4-mini: answers, practice papers, evaluations, feedback, reports
 *   OPENROUTER_BOOK_MODEL   default openai/gpt-5.6-terra: the offline study-book generator script
 *
 * Model ids are OpenRouter's ("provider/model"), see https://openrouter.ai/models.
 * Live speaking practice is the exception: it needs OpenAI's realtime voice API (routes/live.ts).
 */
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const AI_MODEL = process.env.OPENROUTER_TEXT_MODEL || "openai/gpt-5.4-mini";
export const BOOK_MODEL = process.env.OPENROUTER_BOOK_MODEL || "openai/gpt-5.6-terra";

if (!process.env.OPENROUTER_API_KEY) {
  console.warn("OPENROUTER_API_KEY is not set: AI answers, practice papers and evaluations will fail until it is.");
}

export const ai = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY || "not-configured",
  baseURL: OPENROUTER_BASE_URL,
  defaultHeaders: { "X-Title": "Adhyayaan" },
  maxRetries: 2,
});
