import { join } from "path";
import { readdir } from "fs/promises";
import { getWorkspacePath } from "../workspace/index.js";

export type SkillOrigin = "system" | "user";

export interface Skill {
  /** 目录名；API 与删除时使用 */
  slug: string;
  name: string;
  description: string;
  content: string;
  origin: SkillOrigin;
}

const SKILL_FILENAME = "SKILL.md";

function bundledSkillsDir(): string {
  return join(import.meta.dir, "bundled");
}

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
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

async function scanSkillDir(
  skillsDir: string,
  origin: SkillOrigin,
): Promise<Skill[]> {
  try {
    const entries = await readdir(skillsDir, { withFileTypes: true });
    const skills: Skill[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;

      const skillFile = Bun.file(join(skillsDir, entry.name, SKILL_FILENAME));
      if (!(await skillFile.exists())) continue;

      const raw = await skillFile.text();
      const parsed = parseFrontmatter(raw);

      skills.push({
        slug: entry.name,
        name: parsed.meta.name ?? entry.name,
        description: parsed.meta.description ?? "",
        content: parsed.body,
        origin,
      });
    }

    return skills;
  } catch {
    return [];
  }
}

/** 内置技能（随 woclaw 发布，只读） */
export async function loadBundledSkills(): Promise<Skill[]> {
  return scanSkillDir(bundledSkillsDir(), "system");
}

/** 用户 workspace 下的技能（可增删） */
export async function loadUserSkills(): Promise<Skill[]> {
  const wsPath = await getWorkspacePath();
  const skillsDir = join(wsPath, "skills");
  return scanSkillDir(skillsDir, "user");
}

/**
 * 合并内置与用户技能；若 slug 冲突，用户 workspace 中的定义覆盖内置同名项。
 */
export async function loadSkills(): Promise<Skill[]> {
  const bundled = await loadBundledSkills();
  const user = await loadUserSkills();
  const bySlug = new Map<string, Skill>();
  for (const s of bundled) {
    bySlug.set(s.slug, s);
  }
  for (const s of user) {
    bySlug.set(s.slug, s);
  }
  return [...bySlug.values()];
}

