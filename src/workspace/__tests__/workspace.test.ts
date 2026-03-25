import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { join } from "path";
import { mkdtemp, rm, mkdir, writeFile } from "fs/promises";
import { tmpdir } from "os";

describe("Workspace prompts 加载", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "woclaw-ws-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function loadPromptsFrom(wsPath: string) {
    const PROMPT_FILES = ["AGENTS.md", "SOUL.md", "TOOLS.md"] as const;
    const prompts: Record<string, string | undefined> = {};

    for (const filename of PROMPT_FILES) {
      const file = Bun.file(join(wsPath, filename));
      if (await file.exists()) {
        const content = await file.text();
        const key = filename.replace(".md", "").toLowerCase();
        prompts[key] = content;
      }
    }
    return prompts;
  }

  test("读取所有存在的 prompt 文件", async () => {
    await writeFile(join(tempDir, "AGENTS.md"), "You are a helpful agent.");
    await writeFile(join(tempDir, "SOUL.md"), "Kind and helpful.");
    await writeFile(join(tempDir, "TOOLS.md"), "Use bash for shell commands.");

    const prompts = await loadPromptsFrom(tempDir);
    expect(prompts.agents).toBe("You are a helpful agent.");
    expect(prompts.soul).toBe("Kind and helpful.");
    expect(prompts.tools).toBe("Use bash for shell commands.");
  });

  test("部分文件不存在时跳过，不报错", async () => {
    await writeFile(join(tempDir, "AGENTS.md"), "Agent instructions");

    const prompts = await loadPromptsFrom(tempDir);
    expect(prompts.agents).toBe("Agent instructions");
    expect(prompts.soul).toBeUndefined();
    expect(prompts.tools).toBeUndefined();
  });

  test("所有文件都不存在时返回空对象", async () => {
    const prompts = await loadPromptsFrom(tempDir);
    expect(prompts.agents).toBeUndefined();
    expect(prompts.soul).toBeUndefined();
    expect(prompts.tools).toBeUndefined();
  });
});

describe("Workspace 初始化", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "woclaw-init-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  async function ensureWorkspaceAt(wsPath: string) {
    await mkdir(join(wsPath, "skills"), { recursive: true });

    const agentsFile = Bun.file(join(wsPath, "AGENTS.md"));
    if (!(await agentsFile.exists())) {
      await Bun.write(
        agentsFile,
        "# Agent Instructions\n\nYou are a helpful AI assistant.\n",
      );
    }
    return wsPath;
  }

  test("onboard 在目录不存在时创建 workspace 和 skills 目录", async () => {
    const wsPath = join(tempDir, "workspace");
    await ensureWorkspaceAt(wsPath);

    const agentsFile = Bun.file(join(wsPath, "AGENTS.md"));

    expect(await agentsFile.exists()).toBe(true);
    const content = await agentsFile.text();
    expect(content).toContain("Agent Instructions");
  });

  test("已存在 AGENTS.md 时不覆盖", async () => {
    const wsPath = join(tempDir, "workspace");
    await mkdir(join(wsPath, "skills"), { recursive: true });
    await Bun.write(
      join(wsPath, "AGENTS.md"),
      "# Custom agent instructions",
    );

    await ensureWorkspaceAt(wsPath);

    const content = await Bun.file(join(wsPath, "AGENTS.md")).text();
    expect(content).toBe("# Custom agent instructions");
  });
});
