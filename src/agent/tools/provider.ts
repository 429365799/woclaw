import type { ToolDefinition } from "../models.js";

export interface ToolEntry {
  definition: ToolDefinition;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export interface ToolProvider {
  name: string;
  init?(): Promise<void>;
  shutdown?(): Promise<void>;
  getTools(): ToolEntry[];
}
