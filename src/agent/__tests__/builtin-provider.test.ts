import { describe, test, expect } from "bun:test";
import { BuiltinProvider } from "../tools/builtin-provider.js";

describe("BuiltinProvider", () => {
  test("master mode returns bash + dispatch_agent + save_workspace_skill", () => {
    const provider = new BuiltinProvider({ mode: "master" });
    const tools = provider.getTools();
    const names = tools.map((t) => t.definition.function.name);
    expect(names).toContain("bash");
    expect(names).toContain("dispatch_agent");
    expect(names).toContain("save_workspace_skill");
    expect(tools.length).toBe(3);
  });

  test("sub-agent mode returns only bash", () => {
    const provider = new BuiltinProvider({ mode: "sub-agent" });
    const tools = provider.getTools();
    const names = tools.map((t) => t.definition.function.name);
    expect(names).toContain("bash");
    expect(names).not.toContain("dispatch_agent");
    expect(tools.length).toBe(1);
  });

  test("sub-agent mode with allowedCommands restricts bash", async () => {
    const provider = new BuiltinProvider({
      mode: "sub-agent",
      allowedCommands: ["echo"],
    });
    const tools = provider.getTools();
    const bashTool = tools.find((t) => t.definition.function.name === "bash")!;

    const result = await bashTool.execute({ command: "echo hello" });
    expect(result).toContain("hello");

    const blocked = await bashTool.execute({ command: "ls -la" });
    expect(blocked).toContain("not allowed");
  });

  test("default mode is master", () => {
    const provider = new BuiltinProvider();
    const tools = provider.getTools();
    expect(tools.length).toBe(3);
  });

  test("provider name is builtin", () => {
    const provider = new BuiltinProvider();
    expect(provider.name).toBe("builtin");
  });
});
