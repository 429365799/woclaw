import { describe, test, expect, afterEach } from "bun:test";
import { startControlPlane, type ControlPlaneServer } from "../control-plane.js";
import { sendCommand } from "../control-client.js";
import { GatewayState, type GatewaySnapshot } from "../state.js";
import { RuntimeTracker } from "../tracker.js";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { unlinkSync, existsSync } from "node:fs";

const TEST_SOCKET = join(tmpdir(), `woclaw-test-cp-${process.pid}.sock`);

function cleanup() {
  try {
    if (existsSync(TEST_SOCKET)) unlinkSync(TEST_SOCKET);
  } catch { /* ok */ }
}

function makeMockState(): GatewayState {
  const tracker = new RuntimeTracker();
  return new GatewayState({
    tracker,
    channelManager: { listNames: () => ["webchat"] } as never,
    config: {
      agents: { master: { model: "gpt-4o" }, default: { model: "gpt-4o" } },
      gateway: { port: 10045, bind: "loopback", verbose: false },
      providers: [],
      channels: {
        webchat: { enabled: true },
        telegram: {
          enabled: false,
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
      registry: { definitions: [] },
      mcpManager: { getConnectedNames: () => [] },
    } as never,
    startedAt: new Date(),
  });
}

describe("Control Plane", () => {
  let server: ControlPlaneServer | null = null;

  afterEach(() => {
    server?.close();
    server = null;
    cleanup();
  });

  test("info 返回完整 snapshot", async () => {
    const state = makeMockState();
    let shutdownCalled = false;
    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => { shutdownCalled = true; },
    });

    const resp = await sendCommand(TEST_SOCKET, "info");
    expect(resp.ok).toBe(true);
    const data = resp.data as GatewaySnapshot;
    expect(data.process.pid).toBe(process.pid);
    expect(data.config.model).toBe("gpt-4o");
    expect(data.channels).toHaveLength(1);
    expect(data.runs.active).toEqual([]);
    expect(shutdownCalled).toBe(false);
  });

  test("health 返回 status", async () => {
    const state = makeMockState();
    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => {},
    });

    const resp = await sendCommand(TEST_SOCKET, "health");
    expect(resp.ok).toBe(true);
    const data = resp.data as { status: string; uptimeSeconds: number };
    expect(data.status).toBe("healthy");
    expect(typeof data.uptimeSeconds).toBe("number");
  });

  test("未知命令返回错误", async () => {
    const state = makeMockState();
    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => {},
    });

    const resp = await sendCommand(TEST_SOCKET, "foobar");
    expect(resp.ok).toBe(false);
    expect(resp.error).toBe("unknown command: foobar");
  });

  test("非法 JSON 返回错误", async () => {
    const state = makeMockState();
    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => {},
    });

    const resp = await new Promise<{ ok: boolean; error?: string }>((resolve, reject) => {
      const { connect } = require("node:net");
      const socket = connect({ path: TEST_SOCKET });
      let data = "";
      socket.on("connect", () => socket.write("not-json\n"));
      socket.on("data", (chunk: Buffer) => { data += chunk.toString(); });
      socket.on("end", () => {
        try {
          resolve(JSON.parse(data.trim()));
        } catch (e) {
          reject(e);
        }
      });
      socket.on("error", reject);
    });

    expect(resp.ok).toBe(false);
    expect(resp.error).toBe("invalid request");
  });

  test("shutdown 命令触发 onShutdown 回调", async () => {
    const state = makeMockState();
    let shutdownCalled = false;
    server = await startControlPlane({
      socketPath: TEST_SOCKET,
      state,
      onShutdown: async () => { shutdownCalled = true; },
    });

    const resp = await sendCommand(TEST_SOCKET, "shutdown");
    expect(resp.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 100));
    expect(shutdownCalled).toBe(true);
  });
});
