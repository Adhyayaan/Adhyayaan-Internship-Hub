import type Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type {
  ChatCompletion,
  ChatCompletionContentPart,
  ChatCompletionCreateParams,
} from "openai/resources/chat/completions";

const imageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;

function attachmentSource(url = "") {
  return /^data:([^;]+);base64,(.+)$/.exec(url);
}

function userBlock(part: ChatCompletionContentPart): Anthropic.ContentBlockParam {
  if (part.type === "text") return { type: "text", text: part.text };
  if (part.type === "image_url") {
    const source = attachmentSource(part.image_url.url);
    const mediaType = imageTypes.find((type) => type === source?.[1]);
    if (source && mediaType) {
      return { type: "image", source: { type: "base64", media_type: mediaType, data: source[2]! } };
    }
  }
  if (part.type === "file") {
    const source = attachmentSource(part.file.file_data);
    if (source?.[1] === "application/pdf") {
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data: source[2]! } };
    }
  }
  throw new Error("This attachment format is unavailable on Anthropic.");
}

function textContent(content: string | Array<{ text: string } | { refusal: string }>) {
  return typeof content === "string" ? content : content.map((part) => "text" in part ? part.text : part.refusal).join("\n");
}

export function anthropicRequest(body: ChatCompletionCreateParams, model: string): Anthropic.MessageCreateParamsNonStreaming {
  const system: string[] = [];
  const messages: Anthropic.MessageParam[] = [];
  for (const message of body.messages) {
    if (message.role === "system" || message.role === "developer") {
      system.push(textContent(message.content));
      continue;
    }
    const role = message.role === "assistant" ? "assistant" : "user";
    const content: Anthropic.ContentBlockParam[] = [];
    if (message.role === "tool") {
      content.push({ type: "tool_result", tool_use_id: message.tool_call_id, content: textContent(message.content) });
    } else if (message.role === "user") {
      if (typeof message.content === "string") {
        if (message.content) content.push({ type: "text", text: message.content });
      } else content.push(...message.content.map(userBlock));
    } else if (message.content) {
      const value = textContent(message.content);
      if (value) content.push({ type: "text", text: value });
    }
    if (message.role === "assistant") {
      for (const call of message.tool_calls ?? []) {
        if (call.type !== "function") throw new Error("This tool type is unavailable on Anthropic.");
        content.push({
          type: "tool_use",
          id: call.id,
          name: call.function.name,
          input: JSON.parse(call.function.arguments || "{}"),
        });
      }
    }
    if (!content.length) continue;
    const previous = messages.at(-1);
    if (previous?.role === role && Array.isArray(previous.content)) previous.content.push(...content);
    else messages.push({ role, content });
  }

  const tools: Anthropic.Tool[] = (body.tools ?? []).map((tool) => {
    if (tool.type !== "function") throw new Error("This tool type is unavailable on Anthropic.");
    return {
      name: tool.function.name,
      description: tool.function.description,
      input_schema: { ...tool.function.parameters, type: "object" },
    };
  });
  const request: Anthropic.MessageCreateParamsNonStreaming = {
    model,
    system: system.join("\n\n"),
    messages,
    max_tokens: body.max_completion_tokens ?? body.max_tokens ?? 4096,
  };
  if (tools.length) {
    request.tools = tools;
    const choice = body.tool_choice;
    const parallel = body.parallel_tool_calls === false ? { disable_parallel_tool_use: true } : {};
    if (choice === "none") request.tool_choice = { type: "none" };
    else if (choice === "required") request.tool_choice = { type: "any", ...parallel };
    else if (typeof choice === "object" && choice.type === "function") {
      request.tool_choice = { type: "tool", name: choice.function.name, ...parallel };
    } else request.tool_choice = { type: "auto", ...parallel };
  }
  const format = body.response_format;
  if (format?.type === "json_schema") {
    const schema = format.json_schema.schema;
    if (schema?.type !== "object") throw new Error("Anthropic requires an object response schema.");
    request.output_config = { format: jsonSchemaOutputFormat({ ...schema, type: "object" }) };
  } else if (format?.type === "json_object") {
    request.system += "\n\nReturn exactly one valid JSON object, with no markdown fences or surrounding text.";
  }
  return request;
}

export function anthropicCompletion(message: Anthropic.Message, format?: ChatCompletionCreateParams["response_format"]): ChatCompletion {
  const text = message.content.flatMap((block) => block.type === "text" ? [block.text] : []).join("");
  const toolCalls = message.content.flatMap((block) => block.type === "tool_use" ? [{
    id: block.id,
    type: "function" as const,
    function: { name: block.name, arguments: JSON.stringify(block.input) },
  }] : []);
  const declined = message.stop_reason === "refusal";
  if (!declined) {
    if (!text && !toolCalls.length) throw new Error("Anthropic returned an empty response.");
    if (format?.type === "json_schema" || format?.type === "json_object") {
      const value: unknown = JSON.parse(text);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Anthropic returned an invalid JSON object.");
    }
  }
  const inputTokens = message.usage.input_tokens + (message.usage.cache_creation_input_tokens ?? 0) + (message.usage.cache_read_input_tokens ?? 0);
  return {
    id: message.id,
    object: "chat.completion",
    model: message.model,
    created: Math.floor(Date.now() / 1000),
    choices: [{
      index: 0,
      logprobs: null,
      finish_reason: declined ? "content_filter" : message.stop_reason === "max_tokens" ? "length" : toolCalls.length ? "tool_calls" : "stop",
      message: { role: "assistant", content: declined ? null : text || null, refusal: declined ? text : null, tool_calls: toolCalls },
    }],
    usage: {
      prompt_tokens: inputTokens,
      completion_tokens: message.usage.output_tokens,
      total_tokens: inputTokens + message.usage.output_tokens,
    },
  };
}

/** Text deltas, then one last chunk with the message's token usage (in the OpenAI shape). */
export async function* anthropicTextStream(events: AsyncIterable<Anthropic.RawMessageStreamEvent>) {
  let model = "";
  let inputTokens = 0;
  let outputTokens = 0;
  for await (const event of events) {
    if (event.type === "message_start") {
      const usage = event.message.usage;
      model = event.message.model;
      inputTokens = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
      outputTokens = usage.output_tokens;
    }
    // Cumulative for the message.
    if (event.type === "message_delta") outputTokens = event.usage.output_tokens;
    if (event.type === "message_stop") {
      yield { choices: [], model, usage: { prompt_tokens: inputTokens, completion_tokens: outputTokens } };
      return;
    }
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield { choices: [{ delta: { content: event.delta.text } }] };
    }
    if (event.type === "content_block_start" && event.content_block.type === "text" && event.content_block.text) {
      yield { choices: [{ delta: { content: event.content_block.text } }] };
    }
  }
  throw new Error("Anthropic closed the response stream before it finished.");
}
