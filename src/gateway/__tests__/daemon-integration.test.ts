import { describe, test, expect, afterAll } from "bun:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, unlinkSync } from "node:fs";
import { startControlPlane, type ControlPlaneServer } from "../control-plane.js";
import { sendCommand } from "../control-client.js";
import { GatewayState, type GatewaySnapshot } from "../state.js";
import { RuntimeTracker } from "../tracker.js";

const TEST_SOCKET = join(tmpdir(), `woclaw-daemon-integ-${process.pid}.sock`);

function cleanup() {
  try {
    if (existsSync(TEST_SOCKET)) unlinkSync(TEST_SOCKET);
  } catch { /* ok */ }
}

function makeMockState(): GatewayState {
  const tracker = new RuntimeTracker();
  tracker.startRun({ type: "master", sessionId: "s1", channel: "webchat" });

  return new GatewayState({
    tracker,
    channelManager: { listNames: () => ["webchat", "telegram"] } as never,
    config: {
      agents: { master: { model: "gpt-4o" }, default: { model: "gpt-4o" } },
      gateway: { port: 10045, bind: "loopback", verbose: false },
      providers: [],
      channels: {
        webchat: { enabled: true },
        telegram: {
          enabled: true,
          allowedUserIds: [],
          allowedChatIds: [],
          insecureSkipTlsVerify: false,
        },
      },
      mcpServers: {},
      workspace: {},
      agent: { model: "gpt-4o" },
    } as never,
    stack: {
      registry: { definitions: new Array(10) },
      mcpManager: { getConnectedNames: () => ["filesystem"] },
    } as never,
    startedAt: new Date(Date.now() - 120_000),
  });
}

describe("Daemon Integration (simulated)", () => {
  let server: ControlPlaneServer | null = null;

  afterAll(() => {
    server?.close();
    cleanup();
  });

  test("完整流程: 启动 socket → info → 验证结构 → shutdown → 清理", async () => {
    const state = makeMockState();
    let shutdownCalled = false;

    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => { shutdownCalled = true; },
    });

    expect(existsSync(TEST_SOCKET)).toBe(true);

    // info command
    const infoResp = await sendCommand(TEST_SOCKET, "info");
    expect(infoResp.ok).toBe(true);

    const snap = infoResp.data as GatewaySnapshot;
    expect(snap.process.pid).toBe(process.pid);
    expect(snap.process.uptimeSeconds).toBeGreaterThanOrEqual(119);
    expect(snap.process.memoryMB).toBeGreaterThan(0);

    expect(snap.config.model).toBe("gpt-4o");
    expect(snap.config.port).toBe(10045);

    expect(snap.channels).toHaveLength(2);
    expect(snap.channels.map((c) => c.name)).toContain("webchat");
    expect(snap.channels.map((c) => c.name)).toContain("telegram");

    expect(snap.agent.toolCount).toBe(10);
    expect(snap.agent.mcpServers).toEqual(["filesystem"]);

    expect(snap.runs.active).toHaveLength(1);
    expect(snap.runs.active[0].type).toBe("master");
    expect(snap.runs.active[0].channel).toBe("webchat");

    expect(snap.subAgentTypes.length).toBeGreaterThanOrEqual(1);

    // health command
    const healthResp = await sendCommand(TEST_SOCKET, "health");
    expect(healthResp.ok).toBe(true);
    expect((healthResp.data as { status: string }).status).toBe("healthy");

    // shutdown command
    const shutdownResp = await sendCommand(TEST_SOCKET, "shutdown");
    expect(shutdownResp.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 100));
    expect(shutdownCalled).toBe(true);
  });
});
