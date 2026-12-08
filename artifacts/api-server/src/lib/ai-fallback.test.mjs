import assert from "node:assert/strict";
import test from "node:test";
import { isAccountProblem, openAIModel, shouldFallBack } from "./ai-fallback.ts";

test("falls back for OpenRouter account and service problems, not for bad requests", () => {
  for (const status of [undefined, 401, 402, 403, 404, 408, 429, 500, 502, 503]) assert.equal(shouldFallBack(status), true, String(status));
  for (const status of [400, 413, 422]) assert.equal(shouldFallBack(status), false, String(status));
  assert.equal(isAccountProblem(401), true);
  assert.equal(isAccountProblem(402), true);
  assert.equal(isAccountProblem(429), false);
});

test("maps OpenRouter model ids to OpenAI ones", () => {
  assert.equal(openAIModel("openai/gpt-5.4-mini", "gpt-5.4-mini"), "gpt-5.4-mini");
  assert.equal(openAIModel("anthropic/claude-sonnet-5.5", "gpt-5.4-mini"), "gpt-5.4-mini");
  assert.equal(openAIModel("gpt-5.4-mini", "x"), "gpt-5.4-mini");
});
