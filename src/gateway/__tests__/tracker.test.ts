import { describe, test, expect } from "bun:test";
import {
  RuntimeTracker,
  withTracking,
  type AgentRun,
  type StartRunOptions,
} from "../tracker.js";
import type { AgentRuntime, RuntimeChunk } from "../../agent/runtime.js";
import type { Session } from "../session.js";

function makeSession(overrides?: Partial<Session>): Session {
  return {
    id: "test-session",
    createdAt: new Date(),
    history: [],
    ...overrides,
  };
}

describe("RuntimeTracker", () => {
  test("startRun 创建 active run 并返回 id", () => {
    const tracker = new RuntimeTracker();
    const runId = tracker.startRun({
      type: "master",
      sessionId: "s1",
      channel: "webchat",
    });
    expect(runId).toBeTruthy();
    const active = tracker.getActiveRuns();
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe(runId);
    expect(active[0].type).toBe("master");
    expect(active[0].sessionId).toBe("s1");
    expect(active[0].channel).toBe("webchat");
    expect(active[0].status).toBe("llm_streaming");
    expect(active[0].startedAt).toBeInstanceOf(Date);
  });

  test("updateRun 切换到 tool_executing", () => {
    const tracker = new RuntimeTracker();
    const runId = tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.updateRun(runId, {
      status: "tool_executing",
      currentTool: "bash",
    });
    const run = tracker.getActiveRuns()[0];
    expect(run.status).toBe("tool_executing");
    expect(run.currentTool).toBe("bash");
  });

  test("updateRun 切回 llm_streaming 时清除 currentTool", () => {
    const tracker = new RuntimeTracker();
    const runId = tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.updateRun(runId, {
      status: "tool_executing",
      currentTool: "bash",
    });
    tracker.updateRun(runId, { status: "llm_streaming" });
    const run = tracker.getActiveRuns()[0];
    expect(run.status).toBe("llm_streaming");
    expect(run.currentTool).toBeUndefined();
  });

  test("endRun 将 run 移入历史", () => {
    const tracker = new RuntimeTracker();
    const runId = tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.endRun(runId, "completed");
    expect(tracker.getActiveRuns()).toHaveLength(0);
    const history = tracker.getRecentRuns();
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("completed");
    expect(history[0].endedAt).toBeInstanceOf(Date);
  });

  test("endRun with errored 保存 error 信息", () => {
    const tracker = new RuntimeTracker();
    const runId = tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.endRun(runId, "errored", "something broke");
    const history = tracker.getRecentRuns();
    expect(history[0].status).toBe("errored");
    expect(history[0].error).toBe("something broke");
  });

  test("getActiveRuns 只返回活跃 run", () => {
    const tracker = new RuntimeTracker();
    const r1 = tracker.startRun({ type: "master", sessionId: "s1" });
    const r2 = tracker.startRun({ type: "browser", sessionId: "s2" });
    tracker.endRun(r1, "completed");
    const active = tracker.getActiveRuns();
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe(r2);
  });

  test("getRecentRuns 按 endedAt 从新到旧排序", () => {
    const tracker = new RuntimeTracker();
    const r1 = tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.endRun(r1, "completed");
    const r2 = tracker.startRun({ type: "master", sessionId: "s2" });
    tracker.endRun(r2, "completed");
    const recent = tracker.getRecentRuns();
    expect(recent[0].sessionId).toBe("s2");
    expect(recent[1].sessionId).toBe("s1");
  });

  test("历史队列满时淘汰最旧记录", () => {
    const tracker = new RuntimeTracker(3);
    for (let i = 0; i < 5; i++) {
      const runId = tracker.startRun({
        type: "master",
        sessionId: `s${i}`,
      });
      tracker.endRun(runId, "completed");
    }
    const recent = tracker.getRecentRuns();
    expect(recent).toHaveLength(3);
    expect(recent[0].sessionId).toBe("s4");
    expect(recent[1].sessionId).toBe("s3");
    expect(recent[2].sessionId).toBe("s2");
  });

  test("parentRunId 和 task 传递正确", () => {
    const tracker = new RuntimeTracker();
    const parentId = tracker.startRun({
      type: "master",
      sessionId: "s1",
    });
    const childId = tracker.startRun({
      type: "browser",
      sessionId: "s2",
      parentRunId: parentId,
      task: "搜索 Bun 文档",
    });
    const active = tracker.getActiveRuns();
    const child = active.find((r) => r.id === childId)!;
    expect(child.parentRunId).toBe(parentId);
    expect(child.task).toBe("搜索 Bun 文档");
  });

  test("updateRun 对不存在的 runId 静默忽略", () => {
    const tracker = new RuntimeTracker();
    expect(() =>
      tracker.updateRun("nonexistent", { status: "tool_executing" }),
    ).not.toThrow();
  });

  test("endRun 对不存在的 runId 静默忽略", () => {
    const tracker = new RuntimeTracker();
    expect(() => tracker.endRun("nonexistent", "completed")).not.toThrow();
  });
});

describe("withTracking", () => {
  function makeMockRuntime(chunks: RuntimeChunk[]): AgentRuntime {
    return {
      async *run() {
        for (const chunk of chunks) {
          yield chunk;
        }
      },
    };
  }

  test("透传所有 chunk 且内容不变", async () => {
    const chunks: RuntimeChunk[] = [
      { type: "text", content: "hello" },
      { type: "tool_call", name: "bash", arguments: '{"command":"ls"}' },
      { type: "tool_result", name: "bash", result: "file.txt" },
      { type: "text", content: " world" },
    ];
    const tracker = new RuntimeTracker();
    const wrapped = withTracking(makeMockRuntime(chunks), tracker);
    const session = makeSession();

    const received: RuntimeChunk[] = [];
    for await (const chunk of wrapped.run(session)) {
      received.push(chunk);
    }
    expect(received).toEqual(chunks);
  });

  test("自动注册和结束 run", async () => {
    const tracker = new RuntimeTracker();
    const wrapped = withTracking(
      makeMockRuntime([{ type: "text", content: "done" }]),
      tracker,
    );
    const session = makeSession({ agentType: "master" });

    for await (const _ of wrapped.run(session)) {
      /* consume */
    }

    expect(tracker.getActiveRuns()).toHaveLength(0);
    const recent = tracker.getRecentRuns();
    expect(recent).toHaveLength(1);
    expect(recent[0].status).toBe("completed");
    expect(recent[0].type).toBe("master");
  });

  test("tool_call 时切换到 tool_executing", async () => {
    const tracker = new RuntimeTracker();
    const chunks: RuntimeChunk[] = [
      { type: "tool_call", name: "bash", arguments: "{}" },
      { type: "tool_result", name: "bash", result: "ok" },
      { type: "text", content: "done" },
    ];
    const wrapped = withTracking(makeMockRuntime(chunks), tracker);
    const session = makeSession();

    const states: string[] = [];
    for await (const chunk of wrapped.run(session)) {
      if (chunk.type === "tool_call") {
        states.push(tracker.getActiveRuns()[0]?.status);
      } else if (chunk.type === "tool_result") {
        states.push(tracker.getActiveRuns()[0]?.status);
      }
    }
    expect(states).toEqual(["tool_executing", "llm_streaming"]);
  });

  test("runtime 抛出错误时 run 标记为 errored", async () => {
    const tracker = new RuntimeTracker();
    const errorRuntime: AgentRuntime = {
      async *run() {
        yield { type: "text" as const, content: "partial" };
        throw new Error("LLM failed");
      },
    };
    const wrapped = withTracking(errorRuntime, tracker);
    const session = makeSession();

    try {
      for await (const _ of wrapped.run(session)) {
        /* consume */
      }
    } catch {
      /* expected */
    }

    expect(tracker.getActiveRuns()).toHaveLength(0);
    const recent = tracker.getRecentRuns();
    expect(recent[0].status).toBe("errored");
    expect(recent[0].error).toBe("LLM failed");
  });

  test("AbortError 时 run 标记为 aborted", async () => {
    const tracker = new RuntimeTracker();
    const abortRuntime: AgentRuntime = {
      async *run() {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      },
    };
    const wrapped = withTracking(abortRuntime, tracker);
    const session = makeSession();

    try {
      for await (const _ of wrapped.run(session)) {
        /* consume */
      }
    } catch {
      /* expected */
    }

    const recent = tracker.getRecentRuns();
    expect(recent[0].status).toBe("aborted");
  });
});
