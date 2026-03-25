import { describe, test, expect } from "bun:test";
import { executeBash } from "../tools/bash.js";
import { createToolRegistry, createSubAgentToolRegistry } from "../tools/index.js";
import { BuiltinProvider } from "../tools/builtin-provider.js";

describe("bash 工具 - 命令白名单", () => {
  test("无白名单时所有命令可执行（向后兼容）", async () => {
    const result = await executeBash({ command: "echo hello" });
    expect(result).toContain("hello");
    expect(result).toContain("[exit code: 0]");
  });

  test("命令匹配白名单前缀时正常执行", async () => {
    const result = await executeBash(
      { command: "echo test-allowed" },
      { allowedCommands: ["echo"] },
    );
    expect(result).toContain("test-allowed");
    expect(result).toContain("[exit code: 0]");
  });

  test("命令不匹配白名单时返回错误且不执行", async () => {
    const result = await executeBash(
      { command: "curl https://example.com" },
      { allowedCommands: ["agent-browser"] },
    );
    expect(result).toContain("Command not allowed");
    expect(result).not.toContain("[exit code:");
  });

  test("白名单支持多个前缀", async () => {
    const opts = { allowedCommands: ["agent-browser", "echo"] };

    const r1 = await executeBash({ command: "echo ok" }, opts);
    expect(r1).toContain("ok");
    expect(r1).toContain("[exit code: 0]");

    const r2 = await executeBash({ command: "curl bad" }, opts);
    expect(r2).toContain("Command not allowed");
  });

  test("agent-browser 前缀匹配示例", async () => {
    const result = await executeBash(
      { command: "agent-browser open https://example.com" },
      { allowedCommands: ["agent-browser"] },
    );
    expect(result).not.toContain("Command not allowed");
  });

  test("空白名单数组等同于禁止所有命令", async () => {
    const result = await executeBash(
      { command: "echo test" },
      { allowedCommands: [] },
    );
    expect(result).toContain("Command not allowed");
  });
});

describe("ToolRegistry - 带白名单创建", () => {
  test("默认 registry 无白名单限制", async () => {
    const registry = await createToolRegistry([new BuiltinProvider()]);
    const result = await registry.execute("bash", { command: "echo default" });
    expect(result).toContain("default");
  });

  test("带白名单的 sub-agent registry 限制 bash 命令", async () => {
    const registry = createSubAgentToolRegistry({ allowedCommands: ["agent-browser"] });
    const result = await registry.execute("bash", { command: "curl forbidden" });
    expect(result).toContain("Command not allowed");
  });

  test("带白名单的 sub-agent registry 允许匹配命令", async () => {
    const registry = createSubAgentToolRegistry({ allowedCommands: ["echo"] });
    const result = await registry.execute("bash", { command: "echo allowed" });
    expect(result).toContain("allowed");
    expect(result).toContain("[exit code: 0]");
  });
});
