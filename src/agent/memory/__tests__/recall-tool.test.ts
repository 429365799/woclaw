import { describe, test, expect } from "bun:test";
import { recallMemoryToolDef, createRecallMemoryExecutor } from "../recall-tool.js";

describe("recallMemoryToolDef", () => {
  test("工具定义结构完整", () => {
    expect(recallMemoryToolDef.type).toBe("function");
    expect(recallMemoryToolDef.function.name).toBe("recall_memory");
    expect(recallMemoryToolDef.function.parameters.required).toContain("query");
  });
});

describe("createRecallMemoryExecutor", () => {
  test("正确传递 sessionId, query, topK 给 recall 函数", async () => {
    const calls: Array<{ sessionId: string; query: string; topK?: number }> = [];
    const executor = createRecallMemoryExecutor(async (sessionId, query, topK) => {
      calls.push({ sessionId, query, topK });
      return "mocked recall result";
    });

    const result = await executor({
      sessionId: "sess-123",
      query: "appendHistory 函数签名",
      topK: 2,
    });

    expect(result).toBe("mocked recall result");
    expect(calls).toHaveLength(1);
    expect(calls[0].sessionId).toBe("sess-123");
    expect(calls[0].query).toBe("appendHistory 函数签名");
    expect(calls[0].topK).toBe(2);
  });

  test("缺少 sessionId 时返回错误", async () => {
    const executor = createRecallMemoryExecutor(async () => "should not reach");
    const result = await executor({ query: "test" });
    expect(result).toContain("sessionId missing");
  });

  test("topK 未传时为 undefined", async () => {
    const calls: Array<{ topK?: number }> = [];
    const executor = createRecallMemoryExecutor(async (_sid, _q, topK) => {
      calls.push({ topK });
      return "ok";
    });
    await executor({ sessionId: "s", query: "q" });
    expect(calls[0].topK).toBeUndefined();
  });
});
