import { describe, test, expect } from "bun:test";
import { GatewayState, type GatewaySnapshot } from "../state.js";
import { RuntimeTracker } from "../tracker.js";
import type { ChannelManager } from "../../channels/manager.js";
import type { WoclawConfig } from "../../config/schema.js";
import type { AgentStack } from "../../bootstrap/master-agent.js";

function makeConfig(overrides?: Partial<WoclawConfig>): WoclawConfig {
  return {
    agent: { model: "gpt-4o" },
    agents: { master: { model: "gpt-4o" }, default: { model: "gpt-4o" } },
    providers: [],
    gateway: { port: 10045, bind: "loopback", verbose: false },
    workspace: {},
    mcpServers: {},
    channels: {
      webchat: { enabled: true },
      telegram: {
        enabled: false,
        allowedUserIds: [],
        allowedChatIds: [],
        insecureSkipTlsVerify: false,
      },
    },
    ...overrides,
  } as WoclawConfig;
}

function makeChannelManager(names: string[]): ChannelManager {
  return { listNames: () => names } as unknown as ChannelManager;
}

function makeStack(
  toolCount: number,
  mcpNames: string[],
): AgentStack {
  return {
    registry: {
      definitions: new Array(toolCount),
      execute: async () => "",
      shutdown: async () => {},
    },
    mcpManager: {
      getConnectedNames: () => mcpNames,
    },
    agent: {} as never,
    shutdown: async () => {},
  } as unknown as AgentStack;
}

describe("GatewayState", () => {
  test("snapshot() 返回完整结构", () => {
    const tracker = new RuntimeTracker();
    const state = new GatewayState({
      tracker,
      channelManager: makeChannelManager(["webchat", "telegram"]),
      config: makeConfig(),
      stack: makeStack(14, ["filesystem"]),
      startedAt: new Date(Date.now() - 60_000),
    });

    const snap: GatewaySnapshot = state.snapshot();

    expect(snap.process.pid).toBe(process.pid);
    expect(snap.process.uptimeSeconds).toBeGreaterThanOrEqual(59);
    expect(snap.process.memoryMB).toBeGreaterThan(0);

    expect(snap.config.model).toBe("gpt-4o");
    expect(snap.config.port).toBe(10045);
    expect(snap.config.bind).toBe("loopback");

    expect(snap.channels).toHaveLength(2);
    expect(snap.channels[0]).toEqual({ name: "webchat", status: "running" });

    expect(snap.agent.toolCount).toBe(14);
    expect(snap.agent.mcpServers).toEqual(["filesystem"]);

    expect(snap.runs.active).toEqual([]);
    expect(snap.runs.recentHistory).toEqual([]);

    expect(snap.subAgentTypes.length).toBeGreaterThanOrEqual(1);
  });

  test("空状态（无 session、无 active run）", () => {
    const tracker = new RuntimeTracker();
    const state = new GatewayState({
      tracker,
      channelManager: makeChannelManager([]),
      config: makeConfig(),
      stack: makeStack(0, []),
      startedAt: new Date(),
    });

    const snap = state.snapshot();
    expect(snap.channels).toEqual([]);
    expect(snap.sessions.total).toBeGreaterThanOrEqual(0);
    expect(snap.agent.toolCount).toBe(0);
    expect(snap.agent.mcpServers).toEqual([]);
    expect(snap.runs.active).toEqual([]);
    expect(snap.runs.recentHistory).toEqual([]);
  });

  test("snapshot 包含 active runs", () => {
    const tracker = new RuntimeTracker();
    tracker.startRun({ type: "master", sessionId: "s1" });
    tracker.startRun({ type: "browser", sessionId: "s2", parentRunId: "p1" });

    const state = new GatewayState({
      tracker,
      channelManager: makeChannelManager(["webchat"]),
      config: makeConfig(),
      stack: makeStack(2, []),
      startedAt: new Date(),
    });

    const snap = state.snapshot();
    expect(snap.runs.active).toHaveLength(2);
  });
});
