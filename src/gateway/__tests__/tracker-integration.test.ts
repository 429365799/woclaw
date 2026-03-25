import { describe, test, expect } from "bun:test";
import { RuntimeTracker, withTracking } from "../tracker.js";
import type { AgentRuntime, RuntimeChunk } from "../../agent/runtime.js";
import type { Session } from "../session.js";

function makeSession(id = "test-session"): Session {
  return {
    id,
    createdAt: new Date(),
    history: [],
    agentType: "master",
  };
}

function makeLLMSimulator(
  chunks: RuntimeChunk[],
): AgentRuntime {
  return {
    async *run() {
      for (const chunk of chunks) {
        yield chunk;
      }
    },
  };
}

describe("Tracker Integration", () => {
  test("完整的 agent run 状态流转: llm_streaming → tool_executing → llm_streaming → completed", async () => {
    const tracker = new RuntimeTracker();
    const chunks: RuntimeChunk[] = [
      { type: "text", content: "让我查一下..." },
      { type: "tool_call", name: "bash", arguments: '{"command":"ls"}' },
      { type: "tool_result", name: "bash", result: "file.txt" },
      { type: "text", content: "目录下有 file.txt" },
    ];

    const agent = makeLLMSimulator(chunks);
    const wrapped = withTracking(agent, tracker);
    const session = makeSession();

    const statusLog: string[] = [];

    for await (const chunk of wrapped.run(session)) {
      const active = tracker.getActiveRuns();
      if (active.length > 0) {
        statusLog.push(active[0].status);
      }
    }

    expect(statusLog).toEqual([
      "llm_streaming",   // after text chunk
      "tool_executing",  // after tool_call
      "llm_streaming",   // after tool_result
      "llm_streaming",   // after final text
    ]);

    expect(tracker.getActiveRuns()).toHaveLength(0);
    const history = tracker.getRecentRuns();
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("completed");
    expect(history[0].endedAt).toBeInstanceOf(Date);
  });

  test("多个并发 run 互不影响", async () => {
    const tracker = new RuntimeTracker();
    const agent1 = withTracking(
      makeLLMSimulator([
        { type: "text", content: "response 1" },
      ]),
      tracker,
      { type: "master" },
    );
    const agent2 = withTracking(
      makeLLMSimulator([
        { type: "tool_call", name: "bash", arguments: "{}" },
        { type: "tool_result", name: "bash", result: "ok" },
        { type: "text", content: "response 2" },
      ]),
      tracker,
      { type: "master" },
    );

    const session1 = makeSession("s1");
    const session2 = makeSession("s2");

    const iter1 = agent1.run(session1)[Symbol.asyncIterator]();
    const iter2 = agent2.run(session2)[Symbol.asyncIterator]();

    // Start both generators — each startRun is called on first next()
    await iter1.next(); // text → s1 now active (llm_streaming)
    await iter2.next(); // tool_call → s2 now active (tool_executing)
    expect(tracker.getActiveRuns()).toHaveLength(2);

    const s2Run = tracker.getActiveRuns().find((r) => r.sessionId === "s2");
    expect(s2Run?.status).toBe("tool_executing");

    // Finish agent1
    await iter1.next(); // done
    expect(tracker.getActiveRuns()).toHaveLength(1);

    // Finish agent2
    await iter2.next(); // tool_result
    await iter2.next(); // text
    await iter2.next(); // done
    expect(tracker.getActiveRuns()).toHaveLength(0);

    expect(tracker.getRecentRuns()).toHaveLength(2);
  });

  test("run 进入历史队列后可查询", async () => {
    const tracker = new RuntimeTracker(5);

    for (let i = 0; i < 7; i++) {
      const agent = withTracking(
        makeLLMSimulator([{ type: "text", content: `resp ${i}` }]),
        tracker,
      );
      const session = makeSession(`s${i}`);
      for await (const _ of agent.run(session)) { /* consume */ }
    }

    const history = tracker.getRecentRuns();
    expect(history).toHaveLength(5);
    // Most recent first
    expect(history[0].sessionId).toBe("s6");
    expect(history[4].sessionId).toBe("s2");
  });
});
