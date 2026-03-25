import type { ToolDefinition } from "../models.js";
import { listSubAgents, getSubAgent } from "../sub-agents/index.js";
import { createSession, appendHistory } from "../../gateway/session.js";
import type { RuntimeTracker } from "../../gateway/tracker.js";

let _tracker: RuntimeTracker | undefined;

export function setDispatchTracker(tracker: RuntimeTracker): void {
  _tracker = tracker;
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

export async function runSubAgent(
  type: string,
  task: string,
  context: string | undefined,
  masterSessionId: string,
  _config?: unknown,
): Promise<string> {
  const def = getSubAgent(type);
  if (!def) return `Error: Unknown sub-agent type: ${type}`;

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

  try {
    // Full sub-agent execution requires LLM adapter; placeholder for integration
    const result = `[Sub-agent ${type}] Session ${session.id} created for task: ${task}`;
    if (runId) _tracker?.endRun(runId, "completed");
    return result;
  } catch (e) {
    if (runId) _tracker?.endRun(runId, "errored", (e as Error).message);
    throw e;
  }
}

export async function executeDispatch(
  args: Record<string, unknown>,
): Promise<string> {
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

  const results = await Promise.all(
    agents.map((a) => runSubAgent(a.type, a.task, context, masterSessionId)),
  );

  return results.join("\n\n---\n\n");
}
