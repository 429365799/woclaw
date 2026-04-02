import type { ToolProvider, ToolEntry } from "./provider.js";
import { bashToolDef, executeBash, type BashOptions } from "./bash.js";
import { dispatchAgentToolDef, executeDispatch } from "./dispatch.js";
import {
  saveWorkspaceSkillToolDef,
  executeSaveWorkspaceSkill,
} from "./workspace-skill.js";

export interface BuiltinProviderOptions {
  mode?: "master" | "sub-agent";
  allowedCommands?: string[];
}

export class BuiltinProvider implements ToolProvider {
  name = "builtin";
  private tools: ToolEntry[] = [];

  constructor(options?: BuiltinProviderOptions) {
    const bashOpts: BashOptions | undefined = options?.allowedCommands
      ? { allowedCommands: options.allowedCommands }
      : undefined;

    this.tools.push({
      definition: bashToolDef,
      execute: (args) => executeBash(args, bashOpts),
    });

    const mode = options?.mode ?? "master";
    if (mode === "master") {
      this.tools.push({
        definition: dispatchAgentToolDef,
        execute: async (args) => executeDispatch(args),
      });
      this.tools.push({
        definition: saveWorkspaceSkillToolDef,
        execute: executeSaveWorkspaceSkill,
      });
    }
  }

  getTools(): ToolEntry[] {
    return this.tools;
  }
}
