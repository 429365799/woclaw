import { describe, test, expect } from "bun:test";

/**
 * TDD tests for multi-agent-architecture: Sub-Agent 注册表
 * Covers: tasks 3.1 ~ 3.3, sub-agent-registry spec
 */

describe("SubAgent 注册表", () => {
  test("getSubAgent 返回已注册的 agent 定义", async () => {
    const { getSubAgent } = await import("../registry.js");
    const def = getSubAgent("browser");
    expect(def).toBeDefined();
    expect(def!.name).toBe("browser");
    expect(def!.description).toBeTruthy();
    expect(def!.allowedCommands).toContain("agent-browser");
  });

  test("getSubAgent 返回 undefined 对未注册类型", async () => {
    const { getSubAgent } = await import("../registry.js");
    const def = getSubAgent("unknown-type");
    expect(def).toBeUndefined();
  });

  test("listSubAgents 返回所有已注册的 agent", async () => {
    const { listSubAgents } = await import("../registry.js");
    const agents = listSubAgents();
    expect(agents.length).toBeGreaterThanOrEqual(1);
    expect(agents.some((a) => a.name === "browser")).toBe(true);
  });

  test("registerSubAgent 可添加新 agent 类型", async () => {
    const { registerSubAgent, getSubAgent } = await import("../registry.js");
    registerSubAgent({
      name: "test-agent",
      description: "Test agent for unit tests",
      systemPrompt: "You are a test agent.",
    });
    const def = getSubAgent("test-agent");
    expect(def).toBeDefined();
    expect(def!.name).toBe("test-agent");
  });
});

describe("SubAgentDefinition 结构", () => {
  test("BrowserAgent 定义包含正确的字段", async () => {
    const { getSubAgent } = await import("../registry.js");
    const browser = getSubAgent("browser");
    expect(browser).toBeDefined();
    expect(browser!.name).toBe("browser");
    expect(typeof browser!.systemPrompt).toBe("string");
    expect(browser!.allowedCommands).toBeDefined();
    expect(browser!.allowedCommands).toEqual(["agent-browser"]);
    expect(browser!.agentConfigKey).toBe("browser");
  });

  test("BrowserAgent systemPrompt 包含摘要要求", async () => {
    const { getSubAgent } = await import("../registry.js");
    const browser = getSubAgent("browser");
    const prompt = typeof browser!.systemPrompt === "function"
      ? await browser!.systemPrompt()
      : browser!.systemPrompt;
    expect(prompt).toContain("【摘要】");
  });

  test("无 allowedCommands 的 agent 表示无限制", async () => {
    const { registerSubAgent, getSubAgent } = await import("../registry.js");
    registerSubAgent({
      name: "unrestricted-test",
      description: "No command restrictions",
      systemPrompt: "You can do anything.",
    });
    const def = getSubAgent("unrestricted-test");
    expect(def!.allowedCommands).toBeUndefined();
  });
});
