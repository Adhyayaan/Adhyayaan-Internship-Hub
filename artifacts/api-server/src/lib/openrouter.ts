import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParams } from "openai/resources/chat/completions";
import { anthropicCompletion, anthropicRequest, anthropicTextStream } from "./anthropic-text";
import { isAccountProblem, openAIModel, shouldFallBack } from "./ai-fallback";
import { logger } from "./logger";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const AI_MODEL = process.env.OPENROUTER_TEXT_MODEL || "openai/gpt-5.4-mini";
export const BOOK_MODEL = process.env.OPENROUTER_BOOK_MODEL || "openai/gpt-5.6-terra";
const anthropicModel = process.env.ANTHROPIC_TEXT_MODEL || "claude-sonnet-4-6";
const anthropicBookModel = process.env.ANTHROPIC_BOOK_MODEL || anthropicModel;
const fallbackModel = process.env.OPENAI_FALLBACK_MODEL || "gpt-5.4-mini";
const accountCooldownMs = 10 * 60_000;

type Body = ChatCompletionCreateParams;
type Options = Pick<NonNullable<Parameters<OpenAI["chat"]["completions"]["create"]>[1]>, "timeout" | "signal">;
type TextChunk = { choices: Array<{ delta: { content?: string | null } }> };
type Provider = {
  name: "Anthropic" | "OpenRouter" | "OpenAI";
  skipUntil: number;
  complete: (body: Body, options?: Options) => Promise<ChatCompletion>;
  stream: (body: Body, options?: Options) => Promise<AsyncIterable<TextChunk>>;
};

function compatibleProvider(name: Provider["name"], client: OpenAI, modelFor: (model: string) => string): Provider {
  return {
    name,
    skipUntil: 0,
    complete: async (body, options) => client.chat.completions.create({ ...body, model: modelFor(body.model), stream: false }, options),
    stream: async (body, options) => client.chat.completions.create({ ...body, model: modelFor(body.model), stream: true }, options),
  };
}

const providers: Provider[] = [];
if (process.env.ANTHROPIC_API_KEY) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0 });
  const requestFor = (body: Body) => anthropicRequest(body, body.model === BOOK_MODEL ? anthropicBookModel : anthropicModel);
  providers.push({
    name: "Anthropic",
    skipUntil: 0,
    complete: async (body, options) => {
      const message = await client.messages.create({ ...requestFor(body), stream: false }, options);
      return anthropicCompletion(message, body.response_format);
    },
    stream: async (body, options) => {
      const events = await client.messages.create({ ...requestFor(body), stream: true }, options);
      return anthropicTextStream(events);
    },
  });
}
if (process.env.OPENROUTER_API_KEY) {
  providers.push(compatibleProvider("OpenRouter", new OpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: OPENROUTER_BASE_URL,
    defaultHeaders: { "X-Title": "Adhyayaan" },
    maxRetries: 1,
  }), (model) => model));
}
const directOpenAIKey = process.env.OPENAI_API_KEY;
const integrationKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
if (directOpenAIKey || integrationKey) {
  providers.push(compatibleProvider("OpenAI", new OpenAI({
    apiKey: directOpenAIKey || integrationKey,
    baseURL: directOpenAIKey ? undefined : process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.replace(/\/+$/, "") || "https://api.openai.com/v1",
    maxRetries: 2,
  }), (model) => openAIModel(model, fallbackModel)));
}

export const textAiConfigured = () => providers.length > 0;

async function withFallback<T>(run: (provider: Provider) => Promise<T>, options?: Options): Promise<T> {
  const now = Date.now();
  const available = providers.filter((provider) => provider.skipUntil <= now);
  for (const [index, provider] of available.entries()) {
    options?.signal?.throwIfAborted();
    try {
      return await run(provider);
    } catch (error) {
      const next = available[index + 1];
      if (!next || options?.signal?.aborted || error instanceof OpenAI.APIUserAbortError || error instanceof Anthropic.APIUserAbortError) {
        throw error;
      }
      const status = error instanceof OpenAI.APIError || error instanceof Anthropic.APIError ? error.status : undefined;
      const anthropicRequestError = provider.name === "Anthropic" && status === 400;
      if (!anthropicRequestError && !shouldFallBack(status)) throw error;
      const creditError = anthropicRequestError && error instanceof Error && /credit balance/i.test(error.message);
      if (isAccountProblem(status) || creditError) provider.skipUntil = Date.now() + accountCooldownMs;
      logger.warn({ provider: provider.name, nextProvider: next.name, status }, "Text AI provider failed");
    }
  }
  throw new Error("Text AI is unavailable. Configure ANTHROPIC_API_KEY, OPENROUTER_API_KEY, or OPENAI_API_KEY.");
}

/** Resolve only after the first text delta so a provider can fail over before the route sends headers. */
async function startTextStream(stream: AsyncIterable<TextChunk>): Promise<AsyncIterable<TextChunk>> {
  const iterator = stream[Symbol.asyncIterator]();
  let first = await iterator.next();
  while (!first.done && !first.value.choices[0]?.delta.content) first = await iterator.next();
  if (first.done) throw new Error("The text AI provider returned an empty stream.");
  const firstChunk = first.value;
  return (async function* () {
    try {
      yield firstChunk;
      for (let chunk = await iterator.next(); !chunk.done; chunk = await iterator.next()) yield chunk.value;
    } finally {
      await iterator.return?.();
    }
  })();
}

function create(body: Body & { stream: true }, options?: Options): Promise<AsyncIterable<TextChunk>>;
function create(body: Body, options?: Options): Promise<ChatCompletion>;
function create(body: Body, options?: Options) {
  if (body.stream) return withFallback(async (provider) => startTextStream(await provider.stream(body, options)), options);
  return withFallback((provider) => provider.complete(body, options), options);
}

/** Shared text generation for platform features. Voice and speech use their own APIs. */
export const ai = { chat: { completions: { create } } };
