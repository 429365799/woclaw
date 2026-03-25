import { describe, test, expect } from "bun:test";
import { resolveAdapter } from "../models.js";
import type { ProviderConfig } from "../../config/index.js";

describe("resolveAdapter - 模型适配器解析", () => {
  const openaiProvider: ProviderConfig = {
    id: "openai",
    baseUrl: "https://api.openai.com",
    apiKey: "sk-test",
    style: "openai",
  };

  const anthropicProvider: ProviderConfig = {
    id: "anthropic",
    baseUrl: "https://api.anthropic.com",
    apiKey: "sk-ant-test",
    style: "anthropic",
  };

  test("openai style 创建 OpenAI 适配器", () => {
    const adapter = resolveAdapter("openai/gpt-4o", openaiProvider);
    expect(adapter).toBeDefined();
    expect(adapter.name).toBe("openai/gpt-4o");
    expect(typeof adapter.chat).toBe("function");
  });

  test("anthropic style 创建 Anthropic 适配器", () => {
    const adapter = resolveAdapter(
      "anthropic/claude-sonnet-4-20250514",
      anthropicProvider,
    );
    expect(adapter).toBeDefined();
    expect(adapter.name).toBe("anthropic/claude-sonnet-4-20250514");
    expect(typeof adapter.chat).toBe("function");
  });

  test("不支持的 style 抛出错误", () => {
    const badProvider = {
      ...openaiProvider,
      style: "unknown" as ProviderConfig["style"],
    };
    expect(() => resolveAdapter("model", badProvider)).toThrow(
      "Unsupported provider style",
    );
  });
});
