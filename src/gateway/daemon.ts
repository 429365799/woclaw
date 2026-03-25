import { join } from "node:path";
import { homedir } from "node:os";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  openSync,
  closeSync,
} from "node:fs";
import { isSocketReachable } from "./control-client.js";
import { sendCommand } from "./control-client.js";

const WOCLAW_DIR = join(homedir(), ".woclaw");
const PID_FILE = join(WOCLAW_DIR, "gateway.pid");
const LOG_FILE = join(WOCLAW_DIR, "gateway.log");
const SOCKET_FILE = join(WOCLAW_DIR, "gateway.sock");

export function getSocketPath(): string {
  return SOCKET_FILE;
}

export function getLogPath(): string {
  return LOG_FILE;
}

export function getPidPath(): string {
  return PID_FILE;
}

export function readPid(): number | null {
  try {
    if (!existsSync(PID_FILE)) return null;
    const raw = readFileSync(PID_FILE, "utf-8").trim();
    const pid = parseInt(raw, 10);
    return Number.isNaN(pid) ? null : pid;
  } catch {
    return null;
  }
}

export function writePid(pid: number): void {
  writeFileSync(PID_FILE, String(pid), "utf-8");
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function cleanupStaleFiles(): void {
  try {
    if (existsSync(PID_FILE)) unlinkSync(PID_FILE);
  } catch { /* ok */ }
  try {
    if (existsSync(SOCKET_FILE)) unlinkSync(SOCKET_FILE);
  } catch { /* ok */ }
}

export function cleanupAllFiles(): void {
  cleanupStaleFiles();
  // log file intentionally kept for debugging
}

export interface DaemonStatus {
  running: boolean;
  pid?: number;
}

export function getDaemonStatus(): DaemonStatus {
  const pid = readPid();
  if (pid === null) return { running: false };
  if (isProcessAlive(pid)) return { running: true, pid };
  cleanupStaleFiles();
  return { running: false };
}

export interface StartResult {
  status: "started" | "already_running" | "failed";
  pid?: number;
  error?: string;
}

export async function startDaemon(
  extraArgs: string[] = [],
): Promise<StartResult> {
  const current = getDaemonStatus();
  if (current.running) {
    return { status: "already_running", pid: current.pid };
  }

  cleanupStaleFiles();

  const logFd = openSync(LOG_FILE, "a");

  const entryPoint = join(
    import.meta.dir,
    "..",
    "index.ts",
  );

  const args = ["run", entryPoint, "gateway", "--_daemon", ...extraArgs];

  const env = { ...process.env };
  const proxyVars = ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"];
  for (const v of proxyVars) {
    if (process.env[v]) env[v] = process.env[v];
  }

  const proc = Bun.spawn(["bun", ...args], {
    stdio: ["ignore", logFd, logFd],
    env,
    detached: true,
  } as never);

  const pid = proc.pid;
  proc.unref();
  closeSync(logFd);

  writePid(pid);

  const ok = await waitForSocket(SOCKET_FILE, 30_000);
  if (!ok) {
    if (!isProcessAlive(pid)) {
      cleanupStaleFiles();
      return {
        status: "failed",
        error: "Gateway failed to start, check ~/.woclaw/gateway.log",
      };
    }
    return {
      status: "failed",
      pid,
      error: "Gateway started but control plane socket not ready within 30s",
    };
  }

  return { status: "started", pid };
}

export interface StopResult {
  status: "stopped" | "not_running" | "killed";
  pid?: number;
}

export async function stopDaemon(): Promise<StopResult> {
  const current = getDaemonStatus();
  if (!current.running || !current.pid) {
    return { status: "not_running" };
  }

  const pid = current.pid;

  try {
    await sendCommand(SOCKET_FILE, "shutdown", 3000);
  } catch {
    // socket might be gone, fall through to kill
  }

  const exited = await waitForProcessExit(pid, 10_000);
  if (!exited) {
    try {
      process.kill(pid, "SIGKILL");
    } catch { /* already gone */ }
    cleanupAllFiles();
    return { status: "killed", pid };
  }

  cleanupStaleFiles();
  return { status: "stopped", pid };
}

export async function restartDaemon(
  extraArgs: string[] = [],
): Promise<StartResult> {
  await stopDaemon();
  return startDaemon(extraArgs);
}

async function waitForSocket(
  socketPath: string,
  timeoutMs: number,
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (existsSync(socketPath)) {
      const reachable = await isSocketReachable(socketPath);
      if (reachable) return true;
    }
    await sleep(200);
  }
  return false;
}

async function waitForProcessExit(
  pid: number,
  timeoutMs: number,
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!isProcessAlive(pid)) return true;
    await sleep(200);
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
