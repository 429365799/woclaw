import type { ToolDefinition } from "../models.js";
import { join } from "path";
import { mkdir, rm } from "fs/promises";
import { getWorkspacePath, ensureWorkspace } from "../../workspace/index.js";

const SLUG_RE = /^[a-z][a-z0-9-]{0,62}$/;

function escapeYamlScalar(value: string): string {
  const v = value.replace(/\r\n/g, "\n").replace(/\n/g, " ").trim();
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export const saveWorkspaceSkillToolDef: ToolDefinition = {
  type: "function",
  function: {
    name: "save_workspace_skill",
    description:
      "Write or overwrite a user workspace skill under ~/.woclaw/workspace/skills/<slug>/SKILL.md. " +
      "Use after the user agrees to persist summarized troubleshooting or playbook content.",
    parameters: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description:
            "URL-safe directory name: lowercase letters, digits, hyphen; must start with a letter (max 63 chars).",
        },
        name: {
          type: "string",
          description: "Human-readable skill title (shown in UI and prompts).",
        },
        description: {
          type: "string",
          description: "One-line summary for skill list and agent context.",
        },
        body: {
          type: "string",
          description: "Markdown body (problem, solution, steps, pitfalls). Frontmatter is added automatically.",
        },
      },
      required: ["slug", "name", "description", "body"],
    },
  },
};

export async function executeSaveWorkspaceSkill(
  args: Record<string, unknown>,
): Promise<string> {
  const slug = typeof args.slug === "string" ? args.slug.trim() : "";
  const name = typeof args.name === "string" ? args.name.trim() : "";
  const description =
    typeof args.description === "string" ? args.description.trim() : "";
  const body = typeof args.body === "string" ? args.body : "";

  if (!slug) return "Error: slug is required";
  if (!SLUG_RE.test(slug)) {
    return `Error: invalid slug "${slug}". Use lowercase letters, digits, hyphen; start with a letter; max 63 chars.`;
  }
  if (!name) return "Error: name is required";
  if (!description) return "Error: description is required";
  if (!body.trim()) return "Error: body is required";

  await ensureWorkspace();
  const wsPath = await getWorkspacePath();
  const dir = join(wsPath, "skills", slug);
  await mkdir(dir, { recursive: true });

  const frontmatter = `---
name: ${escapeYamlScalar(name)}
description: ${escapeYamlScalar(description)}
source: woclaw-summary
---

`;
  const full = `${frontmatter}${body.trim()}\n`;
  await Bun.write(join(dir, "SKILL.md"), full);

  return `Saved workspace skill "${name}" at skills/${slug}/SKILL.md (source: woclaw-summary). It will load on the next agent turn.`;
}

export async function deleteUserSkillDir(slug: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!SLUG_RE.test(slug)) {
    return { ok: false, error: "Invalid slug" };
  }
  const wsPath = await getWorkspacePath();
  const dir = join(wsPath, "skills", slug);
  const skillFile = Bun.file(join(dir, "SKILL.md"));
  if (!(await skillFile.exists())) {
    return { ok: false, error: "Skill not found" };
  }
  await rm(dir, { recursive: true, force: true });
  return { ok: true };
}

export function isValidUserSkillSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}
