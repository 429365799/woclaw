import { join } from "path";
import { getWoclawDir, loadConfig } from "../config/index.js";

const PROMPT_FILES = ["AGENTS.md", "SOUL.md", "TOOLS.md"] as const;

export interface WorkspacePrompts {
  agents?: string;
  soul?: string;
  tools?: string;
}

export async function getWorkspacePath(): Promise<string> {
  const config = await loadConfig();
  return config.workspace.path ?? join(getWoclawDir(), "workspace");
}

export async function loadWorkspacePrompts(): Promise<WorkspacePrompts> {
  const wsPath = await getWorkspacePath();
  const prompts: WorkspacePrompts = {};

  for (const filename of PROMPT_FILES) {
    const file = Bun.file(join(wsPath, filename));
    if (await file.exists()) {
      const content = await file.text();
      const key = filename.replace(".md", "").toLowerCase() as keyof WorkspacePrompts;
      prompts[key] = content;
    }
  }

  return prompts;
}

export async function ensureWorkspace(): Promise<string> {
  const wsPath = await getWorkspacePath();
  const { mkdir } = await import("fs/promises");

  await mkdir(join(wsPath, "skills"), { recursive: true });

  const agentsFile = Bun.file(join(wsPath, "AGENTS.md"));
  if (!(await agentsFile.exists())) {
    await Bun.write(
      agentsFile,
      `# Agent Instructions\n\nYou are a helpful AI assistant powered by Woclaw.\n\n## Guidelines\n\n- Be concise and helpful\n- Follow user instructions carefully\n- Use tools when appropriate\n`,
    );
  }

  return wsPath;
}
