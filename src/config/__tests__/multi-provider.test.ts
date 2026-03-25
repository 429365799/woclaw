import { describe, test, expect } from "bun:test";
import { configSchema } from "../schema.js";

/**
 * TDD tests for multi-agent-architecture: Config System 升级
 * Covers: tasks 1.1 ~ 1.4, config-system spec (agents 配置块 + 多 Provider 路由 + 旧配置兼容)
 *
 * These tests are written RED-first — they will fail until implementation is done.
 */

describe("configSchema - agents 配置块", () => {
  test("新结构：agents.master 包含 model + provider", () => {
    const input = {
      agents: {
        master: { model: "claude-3-7-sonnet-20250219", provider: "anthropic" },
        default: { model: "gpt-4o" },
      },
      providers: [
        { id: "openai", baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" },
        { id: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "sk-ant", style: "anthropic" },
      ],
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agents.master.model).toBe("claude-3-7-sonnet-20250219");
      expect(result.data.agents.master.provider).toBe("anthropic");
      expect(result.data.agents.default.model).toBe("gpt-4o");
    }
  });

  test("agents 中 provider 字段可选", () => {
    const input = {
      agents: {
        default: { model: "gpt-4o" },
      },
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agents.default.provider).toBeUndefined();
    }
  });

  test("空对象使用默认 agents 配置", () => {
    const result = configSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agents).toBeDefined();
      expect(result.data.agents.master).toBeDefined();
      expect(result.data.agents.master.model).toBeTruthy();
    }
  });

  test("agents 可包含任意角色名（browser 等）", () => {
    const input = {
      agents: {
        master: { model: "claude-3-7-sonnet-20250219" },
        browser: { model: "gpt-4o-mini", provider: "openai" },
        default: { model: "gpt-4o" },
      },
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agents.browser).toBeDefined();
      expect(result.data.agents.browser!.model).toBe("gpt-4o-mini");
    }
  });
});

describe("configSchema - 旧 agent 配置兼容", () => {
  test("旧 agent.model 字段仍可解析（deprecated）", () => {
    const input = {
      agent: { model: "gpt-4o" },
      providers: [
        { id: "openai", baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" },
      ],
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(true);
  });
});

describe("resolveProviderById - 多 Provider 路由", () => {
  // resolveProviderById 将在 loader.ts 中新增导出

  test("按 id 查找 provider", async () => {
    const { resolveProviderById } = await import("../loader.js");
    const providers = [
      { id: "openai", baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" as const },
      { id: "anthropic", baseUrl: "https://api.anthropic.com", apiKey: "sk-ant", style: "anthropic" as const },
    ];

    const found = resolveProviderById("anthropic", providers);
    expect(found.id).toBe("anthropic");
    expect(found.style).toBe("anthropic");
  });

  test("id 不存在时 fallback 到 providers[0]", async () => {
    const { resolveProviderById } = await import("../loader.js");
    const providers = [
      { id: "openai", baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" as const },
    ];

    const found = resolveProviderById("nonexistent", providers);
    expect(found.id).toBe("openai");
  });

  test("未指定 provider 时使用 providers[0]", async () => {
    const { resolveProviderById } = await import("../loader.js");
    const providers = [
      { id: "openai", baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" as const },
    ];

    const found = resolveProviderById(undefined, providers);
    expect(found.id).toBe("openai");
  });
});

describe("loadConfig - 旧配置迁移", () => {
  test("旧 agent.model 自动映射为 agents.default.model", async () => {
    const { migrateOldConfig } = await import("../loader.js");
    const oldConfig = { agent: { model: "gpt-4o" } } as Record<string, unknown>;
    const migrated = migrateOldConfig(oldConfig);

    expect((migrated as any).agents?.default?.model).toBe("gpt-4o");
  });

  test("已有 agents 配置时不进行迁移", async () => {
    const { migrateOldConfig } = await import("../loader.js");
    const config = {
      agents: { master: { model: "claude-3-7-sonnet-20250219" } },
      agent: { model: "gpt-4o" },
    } as Record<string, unknown>;
    const migrated = migrateOldConfig(config);

    expect((migrated as any).agents.master.model).toBe("claude-3-7-sonnet-20250219");
  });
});

describe("defaultConfig - 新结构", () => {
  test("默认配置包含 agents.master 和 agents.default", async () => {
    const { defaultConfig } = await import("../defaults.js");
    expect(defaultConfig.agents).toBeDefined();
    expect(defaultConfig.agents.master).toBeDefined();
    expect(defaultConfig.agents.default).toBeDefined();
    expect(defaultConfig.agents.master.model).toBeTruthy();
    expect(defaultConfig.agents.default.model).toBeTruthy();
  });

  test("默认配置通过新 schema 校验", async () => {
    const { defaultConfig } = await import("../defaults.js");
    const result = configSchema.safeParse(defaultConfig);
    expect(result.success).toBe(true);
  });
});
