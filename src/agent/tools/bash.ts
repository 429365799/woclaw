import { join } from "path";
import { randomUUID } from "crypto";
import { copyFile, mkdir } from "fs/promises";
import { getWoclawTempDir } from "../../config/index.js";
import type { ToolDefinition } from "../models.js";

export const bashToolDef: ToolDefinition = {
  type: "function",
  function: {
    name: "bash",
    description: "Execute a shell command and return stdout/stderr",
    parameters: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "The shell command to execute",
        },
      },
      required: ["command"],
    },
  },
};

const TIMEOUT_MS = 30_000;

export interface BashOptions {
  allowedCommands?: string[];
}

export async function executeBash(
  args: Record<string, unknown>,
  options?: BashOptions,
): Promise<string> {
  const command = args.command as string;
  if (!command) return "Error: no command provided";

  if (options?.allowedCommands) {
    const trimmed = command.trimStart();
    const allowed = options.allowedCommands.some((prefix) =>
      trimmed.startsWith(prefix),
    );
    if (!allowed) {
      const permitted = options.allowedCommands.join(", ");
      return `Command not allowed: only ${permitted} commands are permitted`;
    }
  }

  try {
    const proc = Bun.spawn(["sh", "-c", command], {
      stdout: "pipe",
      stderr: "pipe",
    });

    const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);

    clearTimeout(timer);
    const exitCode = await proc.exited;

    let result = "";
    if (stdout) result += stdout;
    if (stderr) result += (result ? "\n" : "") + `[stderr] ${stderr}`;
    result += `\n[exit code: ${exitCode}]`;

    if (exitCode === 0) {
      result = await inlineScreenshots(result);
    }

    return result;
  } catch (err) {
    return `Error executing command: ${(err as Error).message}`;
  }
}

const ANSI_RE = /\x1b\[[0-9;]*m/g;

const SCREENSHOT_PATH_RE =
  /Screenshot saved to\s+(?:\x1b\[[0-9;]*m)*([^\s\x1b]+\.(?:png|jpg|jpeg|webp|gif))/i;

async function inlineScreenshots(output: string): Promise<string> {
  const plain = output.replace(ANSI_RE, "");
  const match = plain.match(SCREENSHOT_PATH_RE);
  if (!match) return output;

  const srcPath = match[1];
  const ext = srcPath.slice(srcPath.lastIndexOf("."));
  const filename = `screenshot-${randomUUID().slice(0, 8)}${ext}`;
  const tempDir = getWoclawTempDir();

  try {
    await mkdir(tempDir, { recursive: true });
    await copyFile(srcPath, join(tempDir, filename));
    return output + `\n![screenshot](/temp/${filename})`;
  } catch {
    return output;
  }
}
