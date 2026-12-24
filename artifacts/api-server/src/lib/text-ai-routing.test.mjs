import assert from "node:assert/strict";
import test from "node:test";
import "../../test/ts-resolve.mjs";

process.env.NODE_ENV = "production";
process.env.LOG_LEVEL = "silent";
process.env.ANTHROPIC_API_KEY = "test-anthropic";
process.env.ANTHROPIC_BASE_URL = "https://api.anthropic.com";
process.env.ANTHROPIC_TEXT_MODEL = "test-claude";
process.env.ANTHROPIC_BOOK_MODEL = "test-claude-books";
process.env.OPENROUTER_API_KEY = "test-openrouter";
process.env.OPENAI_API_KEY = "test-openai";
process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";

const prompt = {
  model: "openai/test-model",
  messages: [{ role: "user", content: "Hello" }],
};
const anthropic = "api.anthropic.com";
const openRouter = "openrouter.ai";
const openAI = "api.openai.com";

async function mockGateway(t, reply) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const request = new Request(input, init);
    const call = { host: new URL(request.url).hostname, body: await request.json() };
    calls.push(call);
    return reply(call);
  });
  const { ai, BOOK_MODEL, textAiConfigured } = await import(`./openrouter.ts?${encodeURIComponent(t.name)}`);
  // Every call carries a usage tag; recording it is covered by ai-usage.test.mjs.
  const create = (body, options = {}) => ai.chat.completions.create(body, { usage: { area: "mentor", userId: null }, ...options });
  return { create, calls, BOOK_MODEL, textAiConfigured };
}

function claudeMessage(content, stopReason = "end_turn") {
  return Response.json({
    id: "msg_test",
    model: "test-claude",
    type: "message",
    role: "assistant",
    content,
    stop_reason: stopReason,
    usage: { input_tokens: 12, output_tokens: 8 },
  });
}

function openAIMessage(text) {
  return Response.json({ choices: [{ message: { content: text } }] });
}

function sse(events) {
  const messages = events.map((event) => {
    const name = event.type ? `event: ${event.type}\n` : "";
    return `${name}data: ${JSON.stringify(event)}\n\n`;
  });
  return new Response(messages.join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

const delta = (text) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
const overloaded = { type: "error", error: { type: "overloaded_error", message: "Overloaded" } };

test("Anthropic receives structured text requests and their attachments first", async (t) => {
  const { create, calls, BOOK_MODEL } = await mockGateway(t, () => claudeMessage([{ type: "text", text: '{"score":1}' }]));
  const result = await create({
    ...prompt,
    model: BOOK_MODEL,
    max_completion_tokens: 128,
    messages: [
      { role: "system", content: "Extract facts." },
      { role: "system", content: "Cite the evidence." },
      { role: "user", content: [
        { type: "text", text: "Read these attachments." },
        { type: "file", file: { file_data: "data:application/pdf;base64,QQ==" } },
        { type: "image_url", image_url: { url: "data:image/png;base64,Qg==" } },
      ] },
    ],
    response_format: { type: "json_schema", json_schema: { name: "score", strict: true, schema: {
      type: "object", properties: { score: { type: "integer", minimum: 1 } }, required: ["score"], additionalProperties: false,
    } } },
  });
  assert.deepEqual(calls.map(({ host }) => host), [anthropic]);
  const { body } = calls[0];
  assert.equal(body.model, "test-claude-books");
  assert.equal(body.max_tokens, 128);
  assert.equal(body.system, "Extract facts.\n\nCite the evidence.");
  assert.deepEqual(body.messages[0].content.map(({ type }) => type), ["text", "document", "image"]);
  assert.equal(body.messages[0].content[1].source.data, "QQ==");
  assert.equal(body.output_config.format.type, "json_schema");
  assert.equal(body.output_config.format.schema.properties.score.type, "integer");
  assert.equal(result.choices[0].message.content, '{"score":1}');
  assert.equal(result.usage.total_tokens, 20);
});

test("Anthropic tool calls and multiple tool results round-trip", async (t) => {
  const { create, calls } = await mockGateway(t, () => claudeMessage([
    { type: "tool_use", id: "toolu_return", name: "lookup", input: { topic: "Science" } },
  ], "tool_use"));
  const toolCall = (id) => ({ id, type: "function", function: { name: "lookup", arguments: "{}" } });
  const result = await create({
    ...prompt,
    messages: [
      ...prompt.messages,
      { role: "assistant", tool_calls: [toolCall("toolu_1"), toolCall("toolu_2")] },
      { role: "tool", tool_call_id: "toolu_1", content: "First result" },
      { role: "tool", tool_call_id: "toolu_2", content: "Second result" },
    ],
    tools: [{ type: "function", function: { name: "lookup", parameters: { type: "object" } } }],
    tool_choice: "required",
  });
  assert.equal(calls[0].body.tool_choice.type, "any");
  assert.deepEqual(calls[0].body.messages[2].content.map(({ tool_use_id }) => tool_use_id), ["toolu_1", "toolu_2"]);
  assert.equal(result.choices[0].finish_reason, "tool_calls");
  assert.deepEqual(JSON.parse(result.choices[0].message.tool_calls[0].function.arguments), { topic: "Science" });
});

test("provider failures fall through in order and account problems are skipped temporarily", async (t) => {
  const { create, calls, textAiConfigured } = await mockGateway(t, ({ host }) => {
    if (host === openAI) return openAIMessage("OpenAI response");
    return Response.json({ error: { message: "Invalid credentials" } }, { status: 401 });
  });
  assert.equal(textAiConfigured(), true);
  const response = await create(prompt);
  assert.deepEqual(calls.map(({ host }) => host), [anthropic, openRouter, openAI]);
  assert.equal(calls[1].body.model, "openai/test-model");
  assert.equal(calls[2].body.model, "test-model");
  assert.equal(response.choices[0].message.content, "OpenAI response");
  await create(prompt);
  assert.deepEqual(calls.map(({ host }) => host), [anthropic, openRouter, openAI, openAI]);
});

test("a caller cancellation stops the provider chain", async (t) => {
  const abort = new AbortController();
  const { create, calls } = await mockGateway(t, () => {
    abort.abort();
    return Response.json({ error: { message: "Overloaded" } }, { status: 529 });
  });
  await assert.rejects(create(prompt, { signal: abort.signal }));
  assert.deepEqual(calls.map(({ host }) => host), [anthropic]);
});

test("a stream failure before text uses the next provider", async (t) => {
  const { create, calls } = await mockGateway(t, ({ host }) => host === anthropic
    ? sse([overloaded])
    : sse([{ choices: [{ delta: { content: "OpenRouter response" } }] }]));
  const stream = await create({ ...prompt, stream: true });
  const output = [];
  for await (const chunk of stream) output.push(chunk.choices[0].delta.content);
  assert.deepEqual(output, ["OpenRouter response"]);
  assert.deepEqual(calls.map(({ host }) => host), [anthropic, openRouter]);
});

test("a stream failure after text does not combine providers", async (t) => {
  const { create, calls } = await mockGateway(t, () => sse([delta("First part"), overloaded]));
  const iterator = (await create({ ...prompt, stream: true }))[Symbol.asyncIterator]();
  assert.equal((await iterator.next()).value.choices[0].delta.content, "First part");
  await assert.rejects(iterator.next());
  assert.deepEqual(calls.map(({ host }) => host), [anthropic]);
});

test("a Claude stream completes and returns all text through the shared gateway", async (t) => {
  const { create, calls } = await mockGateway(t, () => sse([delta("Hello"), delta(" world"), { type: "message_stop" }]));
  const stream = await create({ ...prompt, stream: true });
  const output = [];
  // The last chunk carries only the token usage, as OpenAI streams do with include_usage.
  for await (const chunk of stream) output.push(chunk.choices[0]?.delta.content ?? "");
  assert.equal(output.join(""), "Hello world");
  assert.deepEqual(calls.map(({ host }) => host), [anthropic]);
});
