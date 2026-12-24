import assert from "node:assert/strict";
import test from "node:test";
import "../../test/ts-resolve.mjs";

process.env.LOG_LEVEL = "silent";
const { reportPeriod, usagePayload } = await import("./ai-usage.ts");
const { anthropicTextStream } = await import("./anthropic-text.ts");

const tag = { area: "mentor", userId: "u1" };

test("a call's usage becomes an event payload, and a call with no usage records nothing", () => {
  assert.deepEqual(usagePayload(tag, "Anthropic", "claude-x", { prompt_tokens: 1200, completion_tokens: 340 }),
    { area: "mentor", provider: "Anthropic", model: "claude-x", inputTokens: 1200, outputTokens: 340 });
  assert.equal(usagePayload(tag, "OpenAI", "gpt", undefined), null);
  assert.equal(usagePayload(tag, "OpenAI", "gpt", { prompt_tokens: 0, completion_tokens: 0 }), null);
  const odd = usagePayload(tag, "OpenAI", "", { prompt_tokens: -5, completion_tokens: 2.6 });
  assert.equal(odd.inputTokens, 0);
  assert.equal(odd.outputTokens, 3);
  assert.equal(odd.model, "unknown");
});

test("report days are India dates, and the period ends with today in India", () => {
  // 19:00 UTC on 24 December is 00:30 on 25 December in India.
  const period = reportPeriod(7, new Date("2026-12-24T19:00:00Z"));
  assert.equal(period.to, "2026-12-25");
  assert.equal(period.from, "2026-12-19");
  assert.equal(period.keys.length, 7);
  assert.equal(period.start.toISOString(), "2026-12-18T18:30:00.000Z");
  assert.equal(period.end.toISOString(), "2026-12-25T18:30:00.000Z");
  assert.equal(period.previousStart.toISOString(), "2026-12-11T18:30:00.000Z");
  const late = reportPeriod(1, new Date("2026-12-24T18:29:59Z"));
  assert.equal(late.to, "2026-12-24");
});

test("an Anthropic stream ends with a chunk carrying the message's token usage", async () => {
  async function* events() {
    yield { type: "message_start", message: { model: "claude-x", usage: { input_tokens: 100, cache_read_input_tokens: 20, output_tokens: 1 } } };
    yield { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } };
    yield { type: "message_delta", usage: { output_tokens: 42 } };
    yield { type: "message_stop" };
  }
  const chunks = [];
  for await (const chunk of anthropicTextStream(events())) chunks.push(chunk);
  assert.equal(chunks[0].choices[0].delta.content, "Hi");
  assert.deepEqual(chunks.at(-1), { choices: [], model: "claude-x", usage: { prompt_tokens: 120, completion_tokens: 42 } });
});
