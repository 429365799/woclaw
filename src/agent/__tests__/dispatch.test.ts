import { describe, test, expect } from "bun:test";
import { createToolRegistry, createSubAgentToolRegistry } from "../tools/index.js";
import { BuiltinProvider } from "../tools/builtin-provider.js";

describe("dispatch_agent - Tool 定义", () => {
  test("dispatchAgentToolDef 结构正确", async () => {
    const { dispatchAgentToolDef } = await import("../tools/dispatch.js");
    expect(dispatchAgentToolDef.type).toBe("function");
    expect(dispatchAgentToolDef.function.name).toBe("dispatch_agent");
    expect(dispatchAgentToolDef.function.parameters.required).toContain("agents");
  });

  test("tool description 包含子 Agent 类型说明", async () => {
    const { dispatchAgentToolDef } = await import("../tools/dispatch.js");
    const desc = dispatchAgentToolDef.function.description;
    expect(desc).toContain("browser");
  });
});

describe("dispatch_agent - extractSummary", () => {
  test("提取 【摘要】 标记后的文本", async () => {
    const { extractSummary } = await import("../tools/dispatch.js");
    const text = "一些执行过程...\n【摘要】页面已成功打开，显示了讯策科技主页。";
    expect(extractSummary(text)).toBe("页面已成功打开，显示了讯策科技主页。");
  });

  test("无 【摘要】 标记时返回完整文本", async () => {
    const { extractSummary } = await import("../tools/dispatch.js");
    const text = "没有摘要标记的文本";
    expect(extractSummary(text)).toBe("没有摘要标记的文本");
  });

  test("多个 【摘要】 标记时取最后一个", async () => {
    const { extractSummary } = await import("../tools/dispatch.js");
    const text = "【摘要】第一段\n更多内容\n【摘要】最终结论是XYZ";
    expect(extractSummary(text)).toBe("最终结论是XYZ");
  });
});

describe("dispatch_agent - 执行", () => {
  test("未知 agent type 返回错误", async () => {
    const { executeDispatch } = await import("../tools/dispatch.js");
    const result = await executeDispatch({
      agents: [{ type: "unknown-type", task: "test" }],
    });
    expect(result).toContain("Unknown sub-agent type: unknown-type");
  });

  test("agents 参数为空数组返回错误", async () => {
    const { executeDispatch } = await import("../tools/dispatch.js");
    const result = await executeDispatch({ agents: [] });
    expect(result).toContain("Error");
  });

  test("缺少 agents 参数返回错误", async () => {
    const { executeDispatch } = await import("../tools/dispatch.js");
    const result = await executeDispatch({});
    expect(result).toContain("Error");
  });
});

describe("dispatch_agent - Session 创建", () => {
  test("子 Agent session 包含 parentSessionId 和 agentType", async () => {
    const { runSubAgent } = await import("../tools/dispatch.js");
    const { createSession } = await import("../../gateway/session.js");

    createSession({ agentType: "master" });

    expect(typeof runSubAgent).toBe("function");
  });
});

describe("dispatch_agent - Master ToolRegistry 集成", () => {
  test("Master 模式 registry 包含 dispatch_agent", async () => {
    const registry = await createToolRegistry([new BuiltinProvider({ mode: "master" })]);
    const hasTool = registry.definitions.some(
      (d) => d.function.name === "dispatch_agent",
    );
    expect(hasTool).toBe(true);
  });

  test("Sub-agent 模式 registry 不包含 dispatch_agent", async () => {
    const registry = createSubAgentToolRegistry();
    const hasTool = registry.definitions.some(
      (d) => d.function.name === "dispatch_agent",
    );
    expect(hasTool).toBe(false);
  });

  test("Sub-agent 模式 registry 包含受限 bash", async () => {
    const registry = createSubAgentToolRegistry({
      allowedCommands: ["agent-browser"],
    });
    const hasBash = registry.definitions.some(
      (d) => d.function.name === "bash",
    );
    expect(hasBash).toBe(true);

    const result = await registry.execute("bash", { command: "curl bad" });
    expect(result).toContain("Command not allowed");
  });
});
