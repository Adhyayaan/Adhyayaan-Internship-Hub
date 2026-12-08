/**
 * Shared rules for falling back between text providers.
 */

/** Account, network and service problems can be retried on another provider. */
export function shouldFallBack(status: number | undefined) {
  if (status === undefined) return true;
  return status === 401 || status === 402 || status === 403 || status === 404 || status === 408 || status === 429 || status >= 500;
}

/**
 * Account problems (expired key, no credit, blocked) will not fix themselves in seconds,
 * so the provider is skipped for a while instead of adding a failed round trip to every request.
 */
export function isAccountProblem(status: number | undefined) {
  return status === 401 || status === 402 || status === 403;
}

/** OpenRouter ids look like "openai/gpt-5.4-mini"; OpenAI wants "gpt-5.4-mini". Other providers' models map to the fallback model. */
export function openAIModel(model: string, fallbackModel: string) {
  if (model.startsWith("openai/")) return model.slice("openai/".length);
  return model.includes("/") ? fallbackModel : model;
}
