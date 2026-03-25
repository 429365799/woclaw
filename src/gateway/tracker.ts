import { randomUUID } from "crypto";
import type { AgentRuntime, RuntimeChunk } from "../agent/runtime.js";
import type { Session } from "./session.js";

export type RunStatus =
  | "llm_streaming"
  | "tool_executing"
  | "completed"
  | "errored"
  | "aborted";

export interface AgentRun {
  id: string;
  type: string;
  sessionId: string;
  channel?: string;
  parentRunId?: string;
  task?: string;
  startedAt: Date;
  endedAt?: Date;
  status: RunStatus;
  currentTool?: string;
  error?: string;
}

export interface StartRunOptions {
  type: string;
  sessionId: string;
  channel?: string;
  parentRunId?: string;
  task?: string;
}

const DEFAULT_HISTORY_LIMIT = 100;

export class RuntimeTracker {
  private activeRuns = new Map<string, AgentRun>();
  private history: AgentRun[] = [];
  private readonly historyLimit: number;

  constructor(historyLimit = DEFAULT_HISTORY_LIMIT) {
    this.historyLimit = historyLimit;
  }

  startRun(options: StartRunOptions): string {
    const run: AgentRun = {
      id: randomUUID(),
      type: options.type,
      sessionId: options.sessionId,
      channel: options.channel,
      parentRunId: options.parentRunId,
      task: options.task,
      startedAt: new Date(),
      status: "llm_streaming",
    };
    this.activeRuns.set(run.id, run);
    return run.id;
  }

  updateRun(
    runId: string,
    update: Partial<Pick<AgentRun, "status" | "currentTool">>,
  ): void {
    const run = this.activeRuns.get(runId);
    if (!run) return;
    if (update.status !== undefined) run.status = update.status;
    if (update.currentTool !== undefined) run.currentTool = update.currentTool;
    if (update.status !== "tool_executing") run.currentTool = undefined;
  }

  endRun(
    runId: string,
    status: "completed" | "errored" | "aborted" = "completed",
    error?: string,
  ): void {
    const run = this.activeRuns.get(runId);
    if (!run) return;
    run.status = status;
    run.endedAt = new Date();
    run.currentTool = undefined;
    if (error) run.error = error;
    this.activeRuns.delete(runId);
    this.pushHistory(run);
  }

  getActiveRuns(): AgentRun[] {
    return Array.from(this.activeRuns.values());
  }

  getRecentRuns(): AgentRun[] {
    return [...this.history].reverse();
  }

  private pushHistory(run: AgentRun): void {
    if (this.history.length >= this.historyLimit) {
      this.history.shift();
    }
    this.history.push(run);
  }
}

export function withTracking(
  agent: AgentRuntime,
  tracker: RuntimeTracker,
  runOptions?: Partial<StartRunOptions>,
): AgentRuntime {
  return {
    async *run(
      session: Session,
      signal?: AbortSignal,
    ): AsyncIterable<RuntimeChunk> {
      const runId = tracker.startRun({
        type: runOptions?.type ?? session.agentType ?? "master",
        sessionId: session.id,
        channel: runOptions?.channel,
        parentRunId: runOptions?.parentRunId,
        task: runOptions?.task,
      });

      try {
        for await (const chunk of agent.run(session, signal)) {
          if (chunk.type === "tool_call") {
            tracker.updateRun(runId, {
              status: "tool_executing",
              currentTool: chunk.name,
            });
          } else if (chunk.type === "tool_result") {
            tracker.updateRun(runId, { status: "llm_streaming" });
          }
          yield chunk;
        }
        tracker.endRun(runId, "completed");
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          tracker.endRun(runId, "aborted");
        } else {
          tracker.endRun(runId, "errored", (err as Error).message);
        }
        throw err;
      }
    },
  };
}
