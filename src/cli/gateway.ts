import type { Command } from "commander";
import { startGateway } from "../gateway/start.js";
import {
  startDaemon,
  stopDaemon,
  restartDaemon,
  getDaemonStatus,
  getLogPath,
  getSocketPath,
} from "../gateway/daemon.js";
import { sendCommand } from "../gateway/control-client.js";
import { formatInfo } from "./format-info.js";
import type { GatewaySnapshot } from "../gateway/state.js";
import { existsSync, readFileSync } from "node:fs";

function buildOverrides(opts: Record<string, unknown>): Record<string, unknown> {
  const overrides: Record<string, unknown> = {};
  const gw: Record<string, unknown> = {};
  if (opts.port) gw.port = parseInt(opts.port as string, 10);
  if (opts.verbose) gw.verbose = true;
  if (Object.keys(gw).length > 0) overrides.gateway = gw;
  return overrides;
}

function jsonOut(data: unknown): void {
  console.log(JSON.stringify(data, null, 2));
}

export function registerGatewayCommand(program: Command): void {
  const gateway = program
    .command("gateway")
    .description("Gateway management (start, stop, restart, info, logs)")
    .option("-p, --port <number>", "Port to listen on")
    .option("--verbose", "Enable verbose logging")
    .option("--_daemon", "Internal flag: run as daemon child process")
    .action(async (opts) => {
      if (opts._daemon) {
        // Internal: started by daemon spawner, run gateway in-process
        const overrides = buildOverrides(opts);
        try {
          await startGateway({ overrides: overrides as never });
        } catch (e) {
          console.error((e as Error).message);
          process.exit(1);
        }
        return;
      }

      // Foreground mode (no subcommand): run gateway in-process
      const overrides = buildOverrides(opts);
      try {
        const handle = await startGateway({ overrides: overrides as never });

        process.on("SIGINT", async () => {
          handle.logger.info("shutdown requested", { signal: "SIGINT" });
          await handle.shutdown();
          process.exit(0);
        });

        process.on("SIGTERM", async () => {
          handle.logger.info("shutdown requested", { signal: "SIGTERM" });
          await handle.shutdown();
          process.exit(0);
        });
      } catch (e) {
        console.error((e as Error).message);
        process.exit(1);
      }
    });

  // --- gateway start ---
  gateway
    .command("start")
    .description("Start gateway as a background daemon")
    .option("-p, --port <number>", "Port to listen on")
    .option("--verbose", "Enable verbose logging")
    .option("--json", "Output JSON format")
    .action(async (opts) => {
      const extraArgs: string[] = [];
      if (opts.port) extraArgs.push("--port", opts.port);
      if (opts.verbose) extraArgs.push("--verbose");

      const result = await startDaemon(extraArgs);

      if (opts.json) {
        jsonOut({ status: result.status, pid: result.pid, error: result.error });
        if (result.status === "failed") process.exit(1);
        return;
      }

      switch (result.status) {
        case "started":
          console.log(`Gateway started (pid: ${result.pid})`);
          break;
        case "already_running":
          console.log(`Gateway already running (pid: ${result.pid})`);
          break;
        case "failed":
          console.error(
            result.error ?? "Gateway failed to start, check ~/.woclaw/gateway.log",
          );
          process.exit(1);
          break;
      }
    });

  // --- gateway stop ---
  gateway
    .command("stop")
    .description("Stop the running gateway daemon")
    .option("--json", "Output JSON format")
    .action(async (opts) => {
      const result = await stopDaemon();

      if (opts.json) {
        jsonOut({ status: result.status, pid: result.pid });
        return;
      }

      switch (result.status) {
        case "stopped":
          console.log("Gateway stopped");
          break;
        case "not_running":
          console.log("Gateway is not running");
          break;
        case "killed":
          console.log(`Gateway killed (pid: ${result.pid})`);
          break;
      }
    });

  // --- gateway restart ---
  gateway
    .command("restart")
    .description("Restart the gateway daemon")
    .option("-p, --port <number>", "Port to listen on")
    .option("--verbose", "Enable verbose logging")
    .option("--json", "Output JSON format")
    .action(async (opts) => {
      const extraArgs: string[] = [];
      if (opts.port) extraArgs.push("--port", opts.port);
      if (opts.verbose) extraArgs.push("--verbose");

      const result = await restartDaemon(extraArgs);

      if (opts.json) {
        jsonOut({ status: "restarted", pid: result.pid, error: result.error });
        if (result.status === "failed") process.exit(1);
        return;
      }

      switch (result.status) {
        case "started":
          console.log(`Gateway restarted (pid: ${result.pid})`);
          break;
        case "failed":
          console.error(
            result.error ?? "Gateway failed to restart, check ~/.woclaw/gateway.log",
          );
          process.exit(1);
          break;
      }
    });

  // --- gateway info ---
  gateway
    .command("info")
    .description("Show gateway runtime status")
    .option("--json", "Output raw JSON")
    .action(async (opts) => {
      const status = getDaemonStatus();

      if (!status.running) {
        if (opts.json) {
          jsonOut({ error: "not_running" });
        } else {
          console.error("Gateway is not running");
        }
        process.exit(1);
        return;
      }

      try {
        const resp = await sendCommand(getSocketPath(), "info");
        if (!resp.ok) {
          console.error(`Error: ${resp.error}`);
          process.exit(1);
          return;
        }

        if (opts.json) {
          jsonOut(resp.data);
        } else {
          console.log(formatInfo(resp.data as GatewaySnapshot));
        }
      } catch (e) {
        console.error(`Failed to connect to gateway: ${(e as Error).message}`);
        process.exit(1);
      }
    });

  // --- gateway logs ---
  gateway
    .command("logs")
    .description("View gateway daemon log file")
    .option("-n, --lines <number>", "Number of lines to show", "50")
    .option("-f, --follow", "Follow log output")
    .action(async (opts) => {
      const logPath = getLogPath();

      if (!existsSync(logPath)) {
        console.error(
          "No log file found. Has the gateway been started in daemon mode?",
        );
        process.exit(1);
        return;
      }

      if (opts.follow) {
        const proc = Bun.spawn(["tail", "-f", logPath], {
          stdio: ["ignore", "inherit", "inherit"],
        });
        process.on("SIGINT", () => {
          proc.kill();
          process.exit(0);
        });
        await proc.exited;
        return;
      }

      const n = parseInt(opts.lines, 10) || 50;
      const content = readFileSync(logPath, "utf-8");
      const lines = content.split("\n");
      const tail = lines.slice(-n);
      console.log(tail.join("\n"));
    });
}
