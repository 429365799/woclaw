import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { join } from "path";
import { mkdtemp, rm, mkdir, writeFile } from "fs/promises";
import { tmpdir } from "os";

/**
 * Since loadSkills() depends on getWorkspacePath() which reads global config,
 * we test the frontmatter parser and the directory scanning logic in isolation
 * by re-implementing the scanning logic against a temp directory.
 */

describe("SKILL.md frontmatter 解析", () => {
  const parseFrontmatter = (raw: string) => {
    const fmRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
    const match = raw.match(fmRegex);
    if (!match) return { meta: {} as Record<string, string>, body: raw.trim() };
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
  };

  test("解析含 frontmatter 的 SKILL.md", () => {
    const raw = `---
name: code-review
description: Performs code review
---
# Code Review Skill

Review code for best practices.`;

    const result = parseFrontmatter(raw);
    expect(result.meta.name).toBe("code-review");
    expect(result.meta.description).toBe("Performs code review");
    expect(result.body).toContain("# Code Review Skill");
    expect(result.body).toContain("Review code for best practices.");
  });

  test("无 frontmatter 使用原始内容", () => {
    const raw = `# Simple Skill

Just some content.`;
    const result = parseFrontmatter(raw);
    expect(result.meta).toEqual({});
    expect(result.body).toContain("# Simple Skill");
  });

  test("空文件", () => {
    const result = parseFrontmatter("");
    expect(result.meta).toEqual({});
    expect(result.body).toBe("");
  });
});

describe("Skills 目录扫描", () => {
  let tempDir: string;
  let skillsDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "woclaw-skills-"));
    skillsDir = join(tempDir, "skills");
    await mkdir(skillsDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function scanSkills(dir: string) {
    const { readdir } = await import("fs/promises");
    const entries = await readdir(dir, { withFileTypes: true });
    const skills: Array<{ name: string; description: string; content: string }> = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillFile = Bun.file(join(dir, entry.name, "SKILL.md"));
      if (!(await skillFile.exists())) continue;

      const raw = await skillFile.text();
      const fmRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
      const match = raw.match(fmRegex);

      let name = entry.name;
      let description = "";
      let body = raw.trim();

      if (match) {
        const meta: Record<string, string> = {};
        for (const line of match[1].split("\n")) {
          const idx = line.indexOf(":");
          if (idx > 0) {
            const key = line.slice(0, idx).trim();
            const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
            meta[key] = value;
          }
        }
        name = meta.name ?? entry.name;
        description = meta.description ?? "";
        body = match[2].trim();
      }

      skills.push({ name, description, content: body });
    }
    return skills;
  }

  test("扫描存在的 skills 目录", async () => {
    await mkdir(join(skillsDir, "code-review"));
    await writeFile(
      join(skillsDir, "code-review", "SKILL.md"),
      "---\nname: code-review\ndescription: Review code\n---\nReview instructions.",
    );
    await mkdir(join(skillsDir, "git-helper"));
    await writeFile(
      join(skillsDir, "git-helper", "SKILL.md"),
      "---\nname: git-helper\ndescription: Git operations\n---\nGit usage.",
    );

    const skills = await scanSkills(skillsDir);
    expect(skills.length).toBe(2);
    const names = skills.map((s) => s.name).sort();
    expect(names).toEqual(["code-review", "git-helper"]);
  });

  test("空 skills 目录返回空数组", async () => {
    const skills = await scanSkills(skillsDir);
    expect(skills).toEqual([]);
  });

  test("子目录无 SKILL.md 被忽略", async () => {
    await mkdir(join(skillsDir, "empty-dir"));
    await mkdir(join(skillsDir, "has-skill"));
    await writeFile(
      join(skillsDir, "has-skill", "SKILL.md"),
      "# Skill content",
    );

    const skills = await scanSkills(skillsDir);
    expect(skills.length).toBe(1);
    expect(skills[0].name).toBe("has-skill");
  });

  test("无 frontmatter 时使用目录名作为 name", async () => {
    await mkdir(join(skillsDir, "my-skill"));
    await writeFile(
      join(skillsDir, "my-skill", "SKILL.md"),
      "# Just a skill\nContent here.",
    );

    const skills = await scanSkills(skillsDir);
    expect(skills.length).toBe(1);
    expect(skills[0].name).toBe("my-skill");
    expect(skills[0].description).toBe("");
  });
});
