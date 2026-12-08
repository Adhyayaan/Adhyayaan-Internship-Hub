/**
 * Rules for falling back from OpenRouter to OpenAI. Pure, so they can be tested without network calls.
 */

/** OpenRouter answered, but the problem is its account or service, not the request: OpenAI may still answer. */
export function shouldFallBack(status: number | undefined) {
  if (status === undefined) return true; // network error or timeout reaching OpenRouter
  return status === 401 || status === 402 || status === 403 || status === 404 || status === 408 || status === 429 || status >= 500;
}

/**
 * Account problems (expired key, no credit, blocked) will not fix themselves in seconds,
 * so OpenRouter is skipped for a while instead of adding a failed round trip to every request.
 */
export function isAccountProblem(status: number | undefined) {
  return status === 401 || status === 402 || status === 403;
}

/** OpenRouter ids look like "openai/gpt-5.4-mini"; OpenAI wants "gpt-5.4-mini". Other providers' models map to the fallback model. */
export function openAIModel(model: string, fallbackModel: string) {
  if (model.startsWith("openai/")) return model.slice("openai/".length);
  return model.includes("/") ? fallbackModel : model;
}
