import { randomUUID } from "crypto";
import type { ToolDefinition } from "../models.js";
import { listSubAgents, getSubAgent } from "../sub-agents/index.js";
import {
  createAgentRuntime,
  type RuntimeChunk,
  type BaseRuntimeChunk,
} from "../runtime.js";
import { createSubAgentToolRegistry } from "./index.js";
import { createSession, appendHistory } from "../../gateway/session.js";
import type { RuntimeTracker } from "../../gateway/tracker.js";
import type { ProviderConfig } from "../../config/index.js";

let _tracker: RuntimeTracker | undefined;

export function setDispatchTracker(tracker: RuntimeTracker): void {
  _tracker = tracker;
}

interface DispatchConfig {
  modelId: string;
  provider: ProviderConfig;
}

let _dispatchConfig: DispatchConfig | undefined;

export function setDispatchConfig(config: DispatchConfig): void {
  _dispatchConfig = config;
}

export function extractSummary(text: string): string {
  const marker = "【摘要】";
  const lastIdx = text.lastIndexOf(marker);
  if (lastIdx === -1) return text;
  return text.slice(lastIdx + marker.length).trim();
}

function buildToolDescription(): string {
  const agents = listSubAgents();
  const agentDescs = agents
    .map((a) => `  - "${a.name}": ${a.description}`)
    .join("\n");

  return (
    "将任务分发给子 Agent 并行执行。当任务需要专门能力（如浏览器操作、信息搜索等）时使用此工具。\n\n" +
    "可用的子 Agent 类型:\n" +
    agentDescs +
    "\n\n" +
    "每个子 Agent 独立执行任务并返回摘要结果。"
  );
}

export const dispatchAgentToolDef: ToolDefinition = {
  type: "function",
  function: {
    name: "dispatch_agent",
    description: buildToolDescription(),
    parameters: {
      type: "object",
      properties: {
        agents: {
          type: "array",
          description: "要分发的子 Agent 任务列表",
          items: {
            type: "object",
            properties: {
              type: {
                type: "string",
                description: "子 Agent 类型（如 browser）",
              },
              task: {
                type: "string",
                description: "分配给子 Agent 的任务描述",
              },
            },
            required: ["type", "task"],
          },
        },
        context: {
          type: "string",
          description: "可选的上下文信息，传递给所有子 Agent",
        },
      },
      required: ["agents"],
    },
  },
};

export interface DispatchArgs {
  agents?: Array<{ type: string; task: string }>;
  context?: string;
  masterSessionId?: string;
}

async function* runSubAgent(
  type: string,
  task: string,
  context: string | undefined,
  masterSessionId: string,
): AsyncGenerator<RuntimeChunk, string> {
  const subAgentId = randomUUID().slice(0, 8);
  const def = getSubAgent(type);

  if (!def) {
    yield { type: "subagent_start", subAgentId, agentType: type, task };
    yield { type: "subagent_done", subAgentId, summary: `Error: Unknown sub-agent type: ${type}` };
    return `Error: Unknown sub-agent type: ${type}`;
  }

  if (!_dispatchConfig) {
    yield { type: "subagent_start", subAgentId, agentType: type, task };
    yield { type: "subagent_done", subAgentId, summary: "Error: dispatch config not initialized" };
    return "Error: dispatch config not initialized";
  }

  const session = createSession({
    parentSessionId: masterSessionId,
    agentType: type,
  });

  const runId = _tracker?.startRun({
    type,
    sessionId: session.id,
    parentRunId: masterSessionId,
    task,
  });

  const userMessage = context ? `${context}\n\n任务: ${task}` : task;
  appendHistory(session.id, { role: "user", content: userMessage });

  yield { type: "subagent_start", subAgentId, agentType: type, task };

  let fullText = "";
  try {
    const systemPrompt = typeof def.systemPrompt === "function"
      ? await def.systemPrompt()
      : def.systemPrompt;

    const tools = createSubAgentToolRegistry({
      allowedCommands: def.allowedCommands,
    });

    const subRuntime = await createAgentRuntime(
      _dispatchConfig.modelId,
      _dispatchConfig.provider,
      {
        mode: "sub-agent",
        tools,
        allowedCommands: def.allowedCommands,
        systemPromptOverride: systemPrompt,
      },
    );

    for await (const chunk of subRuntime.run(session)) {
      if (chunk.type === "text") {
        fullText += chunk.content;
      }
      yield {
        type: "subagent_chunk",
        subAgentId,
        chunk: chunk as BaseRuntimeChunk,
      };
    }

    const summary = extractSummary(fullText) || fullText;
    if (runId) _tracker?.endRun(runId, "completed");
    yield { type: "subagent_done", subAgentId, summary };
    return summary;
  } catch (e) {
    const errorMsg = (e as Error).message ?? String(e);
    if (runId) _tracker?.endRun(runId, "errored", errorMsg);
    yield { type: "subagent_done", subAgentId, summary: `Error: ${errorMsg}` };
    return `Error: ${errorMsg}`;
  }
}

async function* mergeGenerators(
  gens: AsyncGenerator<RuntimeChunk, string>[],
): AsyncGenerator<RuntimeChunk, string> {
  if (gens.length === 0) return "";
  if (gens.length === 1) return yield* gens[0];

  type IterState = {
    iter: AsyncIterator<RuntimeChunk, string>;
    idx: number;
    done: boolean;
    result: string;
    pending?: Promise<{ idx: number; iterResult: IteratorResult<RuntimeChunk, string> }>;
  };

  const states: IterState[] = gens.map((g, idx) => ({
    iter: g[Symbol.asyncIterator](),
    idx,
    done: false,
    result: "",
  }));

  function startNext(s: IterState) {
    if (s.done) return;
    s.pending = s.iter.next().then((iterResult) => ({ idx: s.idx, iterResult }));
  }

  for (const s of states) startNext(s);

  while (states.some((s) => !s.done)) {
    const active = states.filter((s) => !s.done && s.pending);
    if (active.length === 0) break;

    const { idx, iterResult } = await Promise.race(active.map((s) => s.pending!));
    const state = states[idx];

    if (iterResult.done) {
      state.done = true;
      state.result = iterResult.value;
      state.pending = undefined;
    } else {
      yield iterResult.value;
      startNext(state);
    }
  }

  return states.map((s) => s.result).join("\n\n---\n\n");
}

export async function* executeDispatch(
  args: Record<string, unknown>,
): AsyncGenerator<RuntimeChunk, string> {
  const agents = args.agents as Array<{ type: string; task: string }> | undefined;

  if (!agents || !Array.isArray(agents)) {
    return "Error: 'agents' parameter is required and must be an array";
  }
  if (agents.length === 0) {
    return "Error: 'agents' array must not be empty";
  }

  for (const agent of agents) {
    const def = getSubAgent(agent.type);
    if (!def) {
      return `Error: Unknown sub-agent type: ${agent.type}`;
    }
  }

  const masterSessionId = (args.masterSessionId as string) ?? "unknown";
  const context = args.context as string | undefined;

  const gens = agents.map((a) =>
    runSubAgent(a.type, a.task, context, masterSessionId),
  );

  return yield* mergeGenerators(gens);
}
