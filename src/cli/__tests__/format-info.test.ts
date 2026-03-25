import { describe, test, expect } from "bun:test";
import { formatInfo } from "../format-info.js";
import type { GatewaySnapshot } from "../../gateway/state.js";
import type { AgentRun } from "../../gateway/tracker.js";

function makeSnapshot(overrides?: Partial<GatewaySnapshot>): GatewaySnapshot {
  return {
    process: { pid: 12345, uptimeSeconds: 3661, memoryMB: 48 },
    config: { model: "gpt-4o", port: 10045, bind: "loopback" },
    channels: [{ name: "webchat", status: "running" }],
    sessions: { total: 0, list: [] },
    agent: { toolCount: 5, mcpServers: [] },
    runs: { active: [], recentHistory: [] },
    subAgentTypes: [{ name: "browser", description: "控制浏览器执行网页操作" }],
    ...overrides,
  };
}

function makeRun(overrides?: Partial<AgentRun>): AgentRun {
  return {
    id: "run-1",
    type: "master",
    sessionId: "sess-1234-abcd",
    startedAt: new Date(Date.now() - 3000),
    status: "llm_streaming",
    ...overrides,
  };
}

describe("formatInfo", () => {
  test("空状态输出包含必要区域", () => {
    const output = formatInfo(makeSnapshot());
    expect(output).toContain("Woclaw Gateway");
    expect(output).toContain("pid 12345");
    expect(output).toContain("1h 1m");
    expect(output).toContain("48 MB RSS");
    expect(output).toContain("Channels");
    expect(output).toContain("webchat");
    expect(output).toContain("Agent Config");
    expect(output).toContain("gpt-4o");
    expect(output).toContain("Active Runs (0)");
    expect(output).toContain("(none)");
    expect(output).toContain("Sub-Agent Types");
    expect(output).toContain("browser");
  });

  test("有 active runs 含父子关系时的格式化", () => {
    const parent = makeRun({
      id: "parent-1",
      type: "master",
      sessionId: "sess-parent",
      status: "tool_executing",
      currentTool: "dispatch_agent",
    });
    const child = makeRun({
      id: "child-1",
      type: "browser",
      sessionId: "sess-child",
      parentRunId: "parent-1",
      task: "搜索 Bun 文档",
      status: "llm_streaming",
    });

    const output = formatInfo(
      makeSnapshot({
        runs: {
          active: [parent, child],
          recentHistory: [],
        },
      }),
    );

    expect(output).toContain("Active Runs (2)");
    expect(output).toContain("master");
    expect(output).toContain("dispatch_agent");
    expect(output).toContain("└─");
    expect(output).toContain("browser");
    expect(output).toContain("搜索 Bun 文档");
  });

  test("recent runs 格式化", () => {
    const run = makeRun({
      status: "completed",
      endedAt: new Date(),
      startedAt: new Date(Date.now() - 5200),
    });

    const output = formatInfo(
      makeSnapshot({
        runs: { active: [], recentHistory: [run] },
      }),
    );

    expect(output).toContain("Recent Runs (1)");
    expect(output).toContain("completed");
    expect(output).toContain("5.2s");
  });

  test("sessions 列表格式化", () => {
    const output = formatInfo(
      makeSnapshot({
        sessions: {
          total: 2,
          list: [
            {
              id: "abc-1234-5678-def0",
              agentType: "webchat",
              messageCount: 12,
              lastActive: new Date().toISOString(),
            },
            {
              id: "ghi-9876-5432-jkl0",
              messageCount: 0,
              lastActive: new Date(Date.now() - 7200000).toISOString(),
            },
          ],
        },
      }),
    );

    expect(output).toContain("Sessions (2 total)");
    expect(output).toContain("abc-1234-567");
    expect(output).toContain("webchat");
    expect(output).toContain("12");
    expect(output).toContain("now");
  });
});
