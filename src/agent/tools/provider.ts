import type { ToolDefinition } from "../models.js";

export type StreamingToolResult = AsyncGenerator<unknown, string>;
export type ToolExecuteResult = string | StreamingToolResult;

export interface ToolEntry {
  definition: ToolDefinition;
  execute: (args: Record<string, unknown>) => Promise<ToolExecuteResult>;
}

export interface ToolProvider {
  name: string;
  init?(): Promise<void>;
  shutdown?(): Promise<void>;
  getTools(): ToolEntry[];
}
