import type { ToolDefinition } from "../models.js";
import type { ToolProvider, ToolExecuteResult } from "./provider.js";
import { bashToolDef, executeBash, type BashOptions } from "./bash.js";

export type { ToolProvider, ToolEntry, ToolExecuteResult, StreamingToolResult } from "./provider.js";

export interface ToolRegistry {
  definitions: ToolDefinition[];
  execute(name: string, args: Record<string, unknown>): Promise<ToolExecuteResult>;
  shutdown(): Promise<void>;
}

export async function createToolRegistry(
  providers: ToolProvider[],
): Promise<ToolRegistry> {
  for (const p of providers) {
    if (p.init) await p.init();
  }

  const tools = new Map<string, (args: Record<string, unknown>) => Promise<ToolExecuteResult>>();
  const definitions: ToolDefinition[] = [];

  for (const provider of providers) {
    for (const entry of provider.getTools()) {
      tools.set(entry.definition.function.name, entry.execute);
      definitions.push(entry.definition);
    }
  }

  return {
    definitions,
    async execute(name: string, args: Record<string, unknown>): Promise<ToolExecuteResult> {
      const handler = tools.get(name);
      if (!handler) return `Error: unknown tool "${name}"`;
      return handler(args);
    },
    async shutdown(): Promise<void> {
      for (const p of providers) {
        if (p.shutdown) await p.shutdown();
      }
    },
  };
}

export interface SubAgentToolRegistryOptions {
  allowedCommands?: string[];
}

export function createSubAgentToolRegistry(
  options?: SubAgentToolRegistryOptions,
): ToolRegistry {
  const tools = new Map<string, (args: Record<string, unknown>) => Promise<string>>();
  const definitions: ToolDefinition[] = [];

  const bashOpts: BashOptions | undefined = options?.allowedCommands
    ? { allowedCommands: options.allowedCommands }
    : undefined;

  tools.set("bash", (args) => executeBash(args, bashOpts));
  definitions.push(bashToolDef);

  return {
    definitions,
    async execute(name: string, args: Record<string, unknown>): Promise<string> {
      const handler = tools.get(name);
      if (!handler) return `Error: unknown tool "${name}"`;
      return handler(args);
    },
    async shutdown(): Promise<void> {},
  };
}
