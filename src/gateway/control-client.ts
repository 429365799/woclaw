import { connect } from "node:net";

export interface ControlResponse {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export function sendCommand(
  socketPath: string,
  command: string,
  timeoutMs = 5000,
): Promise<ControlResponse> {
  return new Promise((resolve, reject) => {
    const socket = connect({ path: socketPath });
    let data = "";

    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("Control plane request timed out"));
    }, timeoutMs);

    socket.on("connect", () => {
      socket.write(JSON.stringify({ command }) + "\n");
    });

    socket.on("data", (chunk) => {
      data += chunk.toString();
    });

    socket.on("end", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(data.trim()));
      } catch {
        reject(new Error(`Invalid response: ${data}`));
      }
    });

    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function isSocketReachable(socketPath: string): Promise<boolean> {
  try {
    const resp = await sendCommand(socketPath, "health", 2000);
    return resp.ok === true;
  } catch {
    return false;
  }
}
