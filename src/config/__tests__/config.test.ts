import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { join } from "path";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { configSchema } from "../schema.js";
import { defaultConfig } from "../defaults.js";

describe("configSchema", () => {
  test("合法配置正常解析", () => {
    const input = {
      agent: { model: "openai/gpt-4o" },
      providers: [
        { baseUrl: "https://api.openai.com", apiKey: "sk-test", style: "openai" },
      ],
      gateway: { port: 3000, bind: "loopback", verbose: false },
      workspace: {},
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agent.model).toBe("openai/gpt-4o");
      expect(result.data.gateway.port).toBe(3000);
    }
  });

  test("空对象使用默认值", () => {
    const result = configSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agent.model).toBe("gpt-4o");
      expect(result.data.gateway.port).toBe(10045);
      expect(result.data.gateway.bind).toBe("loopback");
      expect(result.data.providers).toEqual([]);
      expect(result.data.channels.webchat.enabled).toBe(true);
      expect(result.data.channels.telegram.enabled).toBe(false);
    }
  });

  test("非法端口值导致校验失败", () => {
    const input = {
      gateway: { port: "abc" },
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  test("端口超出范围导致校验失败", () => {
    const result1 = configSchema.safeParse({ gateway: { port: 0 } });
    expect(result1.success).toBe(false);

    const result2 = configSchema.safeParse({ gateway: { port: 70000 } });
    expect(result2.success).toBe(false);
  });

  test("非法 provider style 导致校验失败", () => {
    const input = {
      providers: [
        { baseUrl: "https://api.test.com", apiKey: "key", style: "invalid" },
      ],
    };
    const result = configSchema.safeParse(input);
    expect(result.success).toBe(false);
  });

  test("contextCompression 嵌套（与 woclaw.config.template 一致）可解析", () => {
    const input = {
      providers: [
        {
          id: "lmstudio",
          baseUrl: "http://127.0.0.1:1234",
          apiKey: "lm-studio",
          style: "openai" as const,
        },
      ],
      contextCompression: {
        embedding: {
          provider: "lmstudio",
          model: "text-embedding-qwen3-embedding-0.6b",
          dimensions: 1024,
        },
        memory: {
          enabled: true,
          tier1Budget: 40000,
          tier2Budget: 8000,
          tier3Budget: 3000,
        },
      },
    };
    const merged = deepMerge(defaultConfig as Record<string, unknown>, input);
    const result = configSchema.safeParse(merged);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.contextCompression?.embedding?.model).toBe(
        "text-embedding-qwen3-embedding-0.6b",
      );
      expect(result.data.contextCompression?.memory?.tier1Budget).toBe(40000);
    }
  });
});

describe("defaultConfig", () => {
  test("包含合理的默认值", () => {
    expect(defaultConfig.agent.model).toBe("gpt-4o");
    expect(defaultConfig.gateway.port).toBe(10045);
    expect(defaultConfig.gateway.bind).toBe("loopback");
    expect(defaultConfig.gateway.verbose).toBe(false);
    expect(defaultConfig.channels.webchat.enabled).toBe(true);
    expect(defaultConfig.channels.telegram.enabled).toBe(false);
  });

  test("默认配置通过 schema 校验", () => {
    const result = configSchema.safeParse(defaultConfig);
    expect(result.success).toBe(true);
  });
});

describe("配置分层合并", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "woclaw-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  test("默认值被用户配置覆盖", () => {
    const fileConfig = { gateway: { port: 3000 } };
    const merged = deepMerge(defaultConfig, fileConfig);
    const result = configSchema.safeParse(merged);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.gateway.port).toBe(3000);
      expect(result.data.gateway.bind).toBe("loopback");
    }
  });

  test("CLI 参数优先级最高", () => {
    const fileConfig = { gateway: { port: 3000 } };
    const cliOverrides = { gateway: { port: 8080 } };
    const merged = deepMerge(defaultConfig, fileConfig, cliOverrides);
    const result = configSchema.safeParse(merged);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.gateway.port).toBe(8080);
    }
  });

  test("深层合并不丢失未被覆盖的字段", () => {
    const fileConfig = { agent: { model: "local/test" } };
    const merged = deepMerge(defaultConfig, fileConfig);
    const result = configSchema.safeParse(merged);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.agent.model).toBe("local/test");
      expect(result.data.gateway.port).toBe(10045);
    }
  });
});

describe("resolveSecret", () => {
  const { resolveSecret, resolveApiKey } = require("../loader.js");

  test("普通字符串直接返回", () => {
    expect(resolveSecret("sk-test-key")).toBe("sk-test-key");
  });

  test("env: 前缀解析环境变量", () => {
    process.env.TEST_WOCLAW_KEY = "secret-from-env";
    expect(resolveSecret("env:TEST_WOCLAW_KEY")).toBe("secret-from-env");
    delete process.env.TEST_WOCLAW_KEY;
  });

  test("env: 指向未设置的变量时抛出错误", () => {
    delete process.env.NONEXISTENT_WOCLAW_VAR;
    expect(() => resolveSecret("env:NONEXISTENT_WOCLAW_VAR")).toThrow(
      "Environment variable NONEXISTENT_WOCLAW_VAR is not set",
    );
  });

  test("resolveApiKey 与 resolveSecret 行为一致", () => {
    expect(resolveApiKey("plain")).toBe(resolveSecret("plain"));
  });
});

function deepMerge(
  ...objects: Record<string, unknown>[]
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const obj of objects) {
    for (const [key, value] of Object.entries(obj)) {
      if (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        typeof result[key] === "object" &&
        result[key] !== null
      ) {
        result[key] = deepMerge(
          result[key] as Record<string, unknown>,
          value as Record<string, unknown>,
        );
      } else if (value !== undefined) {
        result[key] = value;
      }
    }
  }
  return result;
}
