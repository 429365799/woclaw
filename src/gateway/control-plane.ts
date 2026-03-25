import type { GatewayState } from "./state.js";

export interface ControlPlaneServer {
  close(): void;
}

export interface ControlPlaneOptions {
  socketPath: string;
  state: GatewayState;
  onShutdown: () => Promise<void>;
}

interface ControlRequest {
  command: string;
}

interface ControlResponse {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export async function startControlPlane(
  options: ControlPlaneOptions,
): Promise<ControlPlaneServer> {
  const { socketPath, state, onShutdown } = options;

  const file = Bun.file(socketPath);
  if (await file.exists()) {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(socketPath);
  }

  const server = Bun.listen({
    unix: socketPath,
    socket: {
      async data(socket, data) {
        let req: ControlRequest;
        try {
          req = JSON.parse(data.toString());
        } catch {
          socket.write(
            JSON.stringify({ ok: false, error: "invalid request" } satisfies ControlResponse) + "\n",
          );
          socket.end();
          return;
        }

        if (!req.command || typeof req.command !== "string") {
          socket.write(
            JSON.stringify({ ok: false, error: "invalid request" } satisfies ControlResponse) + "\n",
          );
          socket.end();
          return;
        }

        let response: ControlResponse;
        switch (req.command) {
          case "info":
            response = { ok: true, data: state.snapshot() };
            break;
          case "health":
            response = {
              ok: true,
              data: {
                status: "healthy",
                uptimeSeconds: state.snapshot().process.uptimeSeconds,
              },
            };
            break;
          case "shutdown":
            response = { ok: true };
            socket.write(JSON.stringify(response) + "\n");
            socket.end();
            queueMicrotask(() => void onShutdown());
            return;
          default:
            response = {
              ok: false,
              error: `unknown command: ${req.command}`,
            };
        }

        socket.write(JSON.stringify(response) + "\n");
        socket.end();
      },
      open() {},
      close() {},
      error(_socket, err) {
        console.error("[control-plane] socket error:", err.message);
      },
    },
  });

  return {
    close() {
      server.stop(true);
      try {
        const { unlinkSync } = require("node:fs");
        unlinkSync(socketPath);
      } catch {
        // already cleaned up
      }
    },
  };
}
