import { join } from "path";
import { readdir } from "fs/promises";
import { getWorkspacePath } from "../workspace/index.js";

export interface Skill {
  name: string;
  description: string;
  content: string;
}

export async function loadSkills(): Promise<Skill[]> {
  const wsPath = await getWorkspacePath();
  const skillsDir = join(wsPath, "skills");

  try {
    const entries = await readdir(skillsDir, { withFileTypes: true });
    const skills: Skill[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;

      const skillFile = Bun.file(join(skillsDir, entry.name, "SKILL.md"));
      if (!(await skillFile.exists())) continue;

      const raw = await skillFile.text();
      const parsed = parseFrontmatter(raw);

      skills.push({
        name: parsed.meta.name ?? entry.name,
        description: parsed.meta.description ?? "",
        content: parsed.body,
      });
    }

    return skills;
  } catch {
    return [];
  }
}

interface ParsedSkill {
  meta: Record<string, string>;
  body: string;
}

function parseFrontmatter(raw: string): ParsedSkill {
  const fmRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
  const match = raw.match(fmRegex);

  if (!match) {
    return { meta: {}, body: raw.trim() };
  }

  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      meta[key] = value;
    }
  }

  return { meta, body: match[2].trim() };
}
