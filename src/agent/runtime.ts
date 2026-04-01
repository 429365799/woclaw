import {
  resolveAdapter,
  type ModelMessage,
} from "./models.js";
import type { ProviderConfig } from "../config/index.js";
import type { ToolRegistry } from "./tools/index.js";
import { createSubAgentToolRegistry } from "./tools/index.js";
import { loadWorkspacePrompts } from "../workspace/index.js";
import { loadSkills, type Skill } from "../skills/loader.js";
import type { Session, ChatMessage } from "../gateway/session.js";
import { appendHistory } from "../gateway/session.js";
import {
  MemoryManager,
  createRecallMemoryExecutor,
  recallMemoryToolDef,
  type MemoryConfig,
} from "./memory/index.js";

export type RuntimeChunk =
  | { type: "text"; content: string }
  | { type: "thinking"; content: string }
  | { type: "tool_call"; name: string; arguments: string }
  | { type: "tool_result"; name: string; result: string }
  | { type: "usage"; inputTokens: number; outputTokens: number };

const MAX_TOOL_LOOPS = 100;
const MAX_SAME_TOOL_RETRIES = 3;
const MAX_CONSECUTIVE_FAILURES = 3;

export interface AgentRuntime {
  run(session: Session, signal?: AbortSignal): AsyncIterable<RuntimeChunk>;
}

export interface RuntimeOptions {
  mode?: "master" | "sub-agent";
  allowedCommands?: string[];
  mcpInstructions?: Array<{ serverName: string; instructions: string }>;
  memory?: Partial<MemoryConfig>;
}

export async function createAgentRuntime(
  modelId: string,
  provider: ProviderConfig,
  options?: RuntimeOptions & { tools?: ToolRegistry },
): Promise<AgentRuntime> {
  const adapter = resolveAdapter(modelId, provider);

  const tools = options?.tools ?? createSubAgentToolRegistry({
    allowedCommands: options?.allowedCommands,
  });
  const mode = options?.mode ?? "master";
  const memoryManager = new MemoryManager(options?.memory);

  const mcpInstructions = options?.mcpInstructions;
  const recallExecutor = createRecallMemoryExecutor((sessionId, query, topK) =>
    memoryManager.recall(sessionId, query, topK),
  );
  const runtimeTools: ToolRegistry =
    mode === "master" ? createRuntimeTools(tools, recallExecutor) : tools;

  return {
    async *run(session: Session, signal?: AbortSignal): AsyncIterable<RuntimeChunk> {
      const systemPrompt = await buildSystemPrompt(mcpInstructions, session.channel);
      let loopCount = 0;
      const toolCallCounts = new Map<string, number>();
      let consecutiveFailures = 0;

      while (loopCount < MAX_TOOL_LOOPS) {
        loopCount++;

        await memoryManager.checkAndCompress(session, adapter, signal);
        const contextHistory = memoryManager.getContextHistory(session);
        const messages = buildMessages(systemPrompt, contextHistory);
        let fullText = "";
        const pendingToolCalls: Array<{
          id: string;
          name: string;
          arguments: string;
        }> = [];

        for await (const chunk of adapter.chat({
          messages,
          tools: runtimeTools.definitions,
          signal,
        })) {
          if (chunk.type === "thinking") {
            yield { type: "thinking", content: chunk.content };
          } else if (chunk.type === "text") {
            fullText += chunk.content;
            yield { type: "text", content: chunk.content };
          } else if (chunk.type === "tool_call") {
            pendingToolCalls.push(chunk);
          } else if (chunk.type === "usage") {
            yield { type: "usage", inputTokens: chunk.inputTokens, outputTokens: chunk.outputTokens };
          }
        }

        if (pendingToolCalls.length === 0) {
          if (fullText) {
            appendHistory(session.id, { role: "assistant", content: fullText });
          }
          return;
        }

        appendHistory(session.id, {
          role: "assistant",
          content: fullText,
          toolCalls: pendingToolCalls.map((tc) => ({
            id: tc.id,
            name: tc.name,
            arguments: tc.arguments,
          })),
        });

        for (const tc of pendingToolCalls) {
          yield { type: "tool_call", name: tc.name, arguments: tc.arguments };
        }

        const toolResults = await Promise.all(
          pendingToolCalls.map(async (tc) => {
            let args: Record<string, unknown>;
            try {
              args = JSON.parse(tc.arguments || "{}");
            } catch {
              args = { raw: tc.arguments };
            }
            if (tc.name === "recall_memory") {
              args = { ...args, sessionId: session.id };
            }

            const toolKey = `${tc.name}:${JSON.stringify(args)}`;
            const callCount = (toolCallCounts.get(toolKey) ?? 0) + 1;
            toolCallCounts.set(toolKey, callCount);

            let result: string;
            let skipped = false;
            if (callCount > MAX_SAME_TOOL_RETRIES) {
              result = `[已跳过] 完全相同的工具调用已执行 ${MAX_SAME_TOOL_RETRIES} 次且均失败，不再重试。请尝试其他方式或放弃该操作。`;
              skipped = true;
            } else if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
              result = `[已停止] 已连续失败 ${MAX_CONSECUTIVE_FAILURES} 次，停止继续尝试。请换一种方式或直接告知用户无法完成该操作。`;
              skipped = true;
            } else {
              result = await runtimeTools.execute(tc.name, args);
            }

            return { tc, result, skipped };
          }),
        );

        let batchHadSkip = false;
        for (const { tc, result, skipped } of toolResults) {
          if (skipped) {
            batchHadSkip = true;
          } else {
            const isFailed = isToolResultFailure(result);
            consecutiveFailures = isFailed ? consecutiveFailures + 1 : 0;
          }

          yield { type: "tool_result", name: tc.name, result };

          appendHistory(session.id, {
            role: "tool",
            content: result,
            toolCallId: tc.id,
          });
        }
        if (batchHadSkip) {
          consecutiveFailures = 0;
        }
      }

      yield { type: "text", content: "\n[Tool call limit reached]" };
    },
  };
}

function createRuntimeTools(
  base: ToolRegistry,
  recallExec: (args: Record<string, unknown>) => Promise<string>,
): ToolRegistry {
  const hasRecall = base.definitions.some(
    (d) => d.function.name === recallMemoryToolDef.function.name,
  );
  const definitions = hasRecall
    ? base.definitions
    : [...base.definitions, recallMemoryToolDef];

  return {
    definitions,
    async execute(name: string, args: Record<string, unknown>): Promise<string> {
      if (name === recallMemoryToolDef.function.name) {
        return recallExec(args);
      }
      return base.execute(name, args);
    },
    async shutdown(): Promise<void> {
      await base.shutdown();
    },
  };
}

async function buildSystemPrompt(
  mcpInstructions?: Array<{ serverName: string; instructions: string }>,
  channel?: string,
): Promise<string> {
  const parts: string[] = [];

  parts.push(
    "You are Woclaw, a personal AI assistant. You are helpful, concise, and use tools when appropriate.",
  );

  const prompts = await loadWorkspacePrompts();
  if (prompts.agents) parts.push(`\n## Agent Instructions\n\n${prompts.agents}`);
  if (prompts.soul) parts.push(`\n## Identity\n\n${prompts.soul}`);
  if (prompts.tools) parts.push(`\n## Tool Guidelines\n\n${prompts.tools}`);

  if (mcpInstructions && mcpInstructions.length > 0) {
    parts.push("\n## MCP Server Instructions\n");
    for (const { serverName, instructions } of mcpInstructions) {
      parts.push(`### MCP Server: ${serverName}\n${instructions}`);
    }
  }

  let skills: Skill[] = [];
  try {
    skills = await loadSkills();
  } catch {
    // skills directory may not exist yet
  }

  if (skills.length > 0) {
    parts.push(
      "\n## Available Skills\n\n" +
      "The following skills are reference guides to help you complete tasks. " +
      "They are NOT callable tools — use them as instructions or context, " +
      "and execute actions via the registered tools (e.g. bash).\n",
    );
    for (const skill of skills) {
      const label = skill.origin === "system" ? "内置" : "workspace 经验";
      parts.push(
        `### Skill: ${skill.name}（${label}）\n${skill.description ? `> ${skill.description}\n` : ""}${skill.content}`,
      );
    }
  }

  if (channel) {
    parts.push(buildChannelCapabilities(channel));
  }

  return parts.join("\n");
}

function buildChannelCapabilities(channel: string): string {
  switch (channel) {
    case "webchat":
      return (
        "\n## 客户端能力\n\n" +
        "当前用户通过 WebChat 访问，客户端支持以下富文本渲染：\n" +
        "- Markdown（标题、列表、代码块、表格等）\n" +
        "- Mermaid 图表（流程图、时序图、甘特图、类图、状态图、饼图等）\n\n" +
        "当需要绘制流程图、架构图、时序图等可视化内容时，请优先使用 mermaid 语法。\n" +
        "示例：\n```mermaid\nflowchart LR\n  A --> B --> C\n```"
      );
    case "telegram":
      return (
        "\n## 客户端能力\n\n" +
        "当前用户通过 Telegram 访问，客户端仅支持纯文本和基础 Markdown 格式。\n" +
        "不支持 Mermaid 图表渲染，请用文字描述流程和架构，避免使用 mermaid 代码块。"
      );
    default:
      return "";
  }
}

function isToolResultFailure(result: string): boolean {
  if (/\[exit code: [^0]\d*\]/.test(result)) return true;
  if (result.startsWith("Error")) return true;
  if (result.startsWith("[已停止]") || result.startsWith("[已跳过]")) return true;
  return false;
}

function buildMessages(
  systemPrompt: string,
  history: ChatMessage[],
): ModelMessage[] {
  const messages: ModelMessage[] = [
    { role: "system", content: systemPrompt },
  ];

  for (const msg of history) {
    if (msg.role === "assistant" && msg.toolCalls?.length) {
      messages.push({
        role: "assistant",
        content: msg.content,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: { name: tc.name, arguments: tc.arguments },
        })),
      });
    } else {
      messages.push({
        role: msg.role as ModelMessage["role"],
        content: msg.content,
        tool_call_id: msg.toolCallId,
      });
    }
  }

  return messages;
}
