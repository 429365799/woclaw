import { describe, test, expect } from "bun:test";
import { executeBash, bashToolDef } from "../tools/bash.js";
import { createToolRegistry } from "../tools/index.js";
import { BuiltinProvider } from "../tools/builtin-provider.js";

describe("bash 工具", () => {
  test("执行简单命令返回 stdout", async () => {
    const result = await executeBash({ command: "echo hello" });
    expect(result).toContain("hello");
    expect(result).toContain("[exit code: 0]");
  });

  test("命令不存在时返回 stderr", async () => {
    const result = await executeBash({
      command: "command_that_does_not_exist_xyz 2>&1",
    });
    expect(result).toBeTruthy();
  });

  test("无 command 参数返回错误", async () => {
    const result = await executeBash({});
    expect(result).toBe("Error: no command provided");
  });

  test("返回 exit code", async () => {
    const result = await executeBash({ command: "exit 42" });
    expect(result).toContain("[exit code: 42]");
  });

  test("捕获 stderr 输出", async () => {
    const result = await executeBash({ command: "echo err >&2" });
    expect(result).toContain("[stderr]");
    expect(result).toContain("err");
  });

  test("bash 工具定义结构正确", () => {
    expect(bashToolDef.type).toBe("function");
    expect(bashToolDef.function.name).toBe("bash");
    expect(bashToolDef.function.parameters.required).toContain("command");
  });
});

describe("ToolRegistry", () => {
  test("注册并执行 bash 工具", async () => {
    const registry = await createToolRegistry([new BuiltinProvider()]);
    expect(registry.definitions.length).toBeGreaterThanOrEqual(1);
    expect(registry.definitions.some((d) => d.function.name === "bash")).toBe(
      true,
    );

    const result = await registry.execute("bash", { command: "echo registry" });
    expect(result).toContain("registry");
  });

  test("执行不存在的工具返回错误", async () => {
    const registry = await createToolRegistry([new BuiltinProvider()]);
    const result = await registry.execute("nonexistent", {});
    expect(result).toContain("unknown tool");
    expect(result).toContain("nonexistent");
  });

  test("shutdown 调用 provider 的 shutdown", async () => {
    const registry = await createToolRegistry([new BuiltinProvider()]);
    await registry.shutdown();
  });
});
