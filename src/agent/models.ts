import type { ProviderConfig } from "../config/index.js";
import { resolveSecret } from "../config/index.js";

export interface ChatParams {
  messages: ModelMessage[];
  tools?: ToolDefinition[];
  signal?: AbortSignal;
}

export interface ModelMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_call_id?: string;
  tool_calls?: ModelToolCall[];
}

export interface ModelToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export type StreamChunk =
  | { type: "text"; content: string }
  | { type: "thinking"; content: string }
  | { type: "tool_call"; id: string; name: string; arguments: string }
  | { type: "done"; fullText: string }
  | { type: "usage"; inputTokens: number; outputTokens: number };

export interface ModelAdapter {
  chat(params: ChatParams): AsyncIterable<StreamChunk>;
  name: string;
}

/** Build adapter from first provider config. Uses provider.baseUrl + apiKey + style. */
export function resolveAdapter(
  modelId: string,
  provider: ProviderConfig,
): ModelAdapter {
  const apiKey = resolveSecret(provider.apiKey);
  const baseUrl = provider.baseUrl.replace(/\/$/, "");

  switch (provider.style) {
    case "openai":
      return createOpenAIAdapter(baseUrl, apiKey, modelId);
    case "anthropic":
      return createAnthropicAdapter(baseUrl, apiKey, modelId);
    default:
      throw new Error(
        `Unsupported provider style: ${(provider as ProviderConfig).style}. Use "openai" or "anthropic".`,
      );
  }
}

function modelNameOnly(modelId: string): string {
  return modelId.includes("/") ? modelId.split("/").slice(1).join("/") : modelId;
}

function createOpenAIAdapter(
  baseUrl: string,
  apiKey: string,
  modelId: string,
): ModelAdapter {
  const url = `${baseUrl}/v1/chat/completions`;
  const modelForApi = modelNameOnly(modelId);

  return {
    name: modelId,
    async *chat(params: ChatParams): AsyncIterable<StreamChunk> {
      const body: Record<string, unknown> = {
        model: modelForApi,
        messages: params.messages,
        stream: true,
        stream_options: { include_usage: true },
      };
      if (params.tools?.length) body.tools = params.tools;

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: params.signal,
      });

      if (!response.ok) {
        const err = await response.text();
        throw new Error(`OpenAI-style API error ${response.status}: ${err}`);
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let buffer = "";
      const toolCallBuffers = new Map<
        number,
        { id: string; name: string; args: string }
      >();

      let usageData: { inputTokens: number; outputTokens: number } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") break;

          try {
            const parsed = JSON.parse(data);

            if (parsed.usage) {
              usageData = {
                inputTokens: parsed.usage.prompt_tokens ?? 0,
                outputTokens: parsed.usage.completion_tokens ?? 0,
              };
            }

            const delta = parsed.choices?.[0]?.delta;
            if (!delta) continue;

            if (delta.content) {
              fullText += delta.content;
              yield { type: "text", content: delta.content };
            }

            if (delta.tool_calls) {
              for (const tc of delta.tool_calls) {
                const idx = tc.index ?? 0;
                if (tc.id) {
                  toolCallBuffers.set(idx, {
                    id: tc.id,
                    name: tc.function?.name ?? "",
                    args: "",
                  });
                }
                const buf = toolCallBuffers.get(idx);
                if (buf && tc.function?.name) buf.name = tc.function.name;
                if (buf && tc.function?.arguments)
                  buf.args += tc.function.arguments;
              }
            }
          } catch {
            // skip malformed SSE chunks
          }
        }
      }

      for (const [, tc] of toolCallBuffers) {
        yield {
          type: "tool_call",
          id: tc.id,
          name: tc.name,
          arguments: tc.args,
        };
      }

      if (usageData) {
        yield { type: "usage", ...usageData };
      }

      yield { type: "done", fullText };
    },
  };
}

function createAnthropicAdapter(
  baseUrl: string,
  apiKey: string,
  modelId: string,
): ModelAdapter {
  const url = `${baseUrl}/v1/messages`;
  // const modelForApi = modelNameOnly(modelId);

  return {
    name: modelId,
    async *chat(params: ChatParams): AsyncIterable<StreamChunk> {
      const systemMsg = params.messages.find((m) => m.role === "system");
      const nonSystem = params.messages.filter((m) => m.role !== "system");

      const anthropicMessages = nonSystem.map((m) => {
        if (m.role === "assistant" && m.tool_calls?.length) {
          return {
            role: "assistant" as const,
            content: [
              ...(m.content
                ? [{ type: "text" as const, text: m.content }]
                : []),
              ...m.tool_calls.map((tc) => ({
                type: "tool_use" as const,
                id: tc.id,
                name: tc.function.name,
                input: JSON.parse(tc.function.arguments || "{}"),
              })),
            ],
          };
        }
        if (m.role === "tool") {
          return {
            role: "user" as const,
            content: [
              {
                type: "tool_result" as const,
                tool_use_id: m.tool_call_id,
                content: m.content,
              },
            ],
          };
        }
        return {
          role: m.role as "user" | "assistant",
          content: m.content,
        };
      });

      const body: Record<string, unknown> = {
        model: modelId,
        max_tokens: 65535,
        stream: true,
        messages: anthropicMessages,
      };
      if (systemMsg) {
        body.system = systemMsg.content;
        body.system_prompt = systemMsg.content;
      }
      if (params.tools?.length) {
        body.tools = params.tools.map((t) => ({
          name: t.function.name,
          description: t.function.description,
          input_schema: t.function.parameters,
        }));
      }

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(body),
        signal: params.signal,
      });

      if (!response.ok) {
        const err = await response.text();
        throw new Error(
          `Anthropic-style API error ${response.status}: ${err}`,
        );
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let buffer = "";
      let currentToolId = "";
      let currentToolName = "";
      let currentToolArgs = "";
      let inThinkingBlock = false;
      let usageInput = 0;
      let usageOutput = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();

          try {
            const event = JSON.parse(data);

            if (event.type === "message_start" && event.message?.usage) {
              usageInput = event.message.usage.input_tokens ?? 0;
            } else if (event.type === "message_delta" && event.usage) {
              usageOutput = event.usage.output_tokens ?? 0;
            } else if (event.type === "content_block_start") {
              if (event.content_block?.type === "tool_use") {
                currentToolId = event.content_block.id;
                currentToolName = event.content_block.name;
                currentToolArgs = "";
                inThinkingBlock = false;
              } else if (event.content_block?.type === "thinking") {
                inThinkingBlock = true;
              } else {
                inThinkingBlock = false;
              }
            } else if (event.type === "content_block_delta") {
              if (event.delta?.type === "thinking_delta") {
                yield { type: "thinking", content: event.delta.thinking };
              } else if (event.delta?.type === "text_delta") {
                fullText += event.delta.text;
                yield { type: "text", content: event.delta.text };
              } else if (event.delta?.type === "input_json_delta") {
                currentToolArgs += event.delta.partial_json;
              }
            } else if (event.type === "content_block_stop") {
              inThinkingBlock = false;
              if (currentToolId) {
                yield {
                  type: "tool_call",
                  id: currentToolId,
                  name: currentToolName,
                  arguments: currentToolArgs,
                };
                currentToolId = "";
              }
            }
          } catch {
            // skip malformed SSE chunks
          }
        }
      }
      void inThinkingBlock;

      if (usageInput > 0 || usageOutput > 0) {
        yield { type: "usage", inputTokens: usageInput, outputTokens: usageOutput };
      }

      yield { type: "done", fullText };
    },
  };
}
