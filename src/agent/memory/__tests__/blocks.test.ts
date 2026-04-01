import { describe, test, expect } from "bun:test";
import { segmentIntoBlocks } from "../blocks.js";
import type { ChatMessage } from "../../../gateway/session.js";

describe("segmentIntoBlocks", () => {
  test("空历史返回空数组", () => {
    expect(segmentIntoBlocks([])).toEqual([]);
  });

  test("简单 user→assistant 分为一个 block", () => {
    const history: ChatMessage[] = [
      { role: "user", content: "你好" },
      { role: "assistant", content: "你好！" },
    ];
    const blocks = segmentIntoBlocks(history);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].messages).toEqual(history);
    expect(blocks[0].tokenEstimate).toBeGreaterThan(0);
  });

  test("带 tool call 的对话保持在同一个 block", () => {
    const history: ChatMessage[] = [
      { role: "user", content: "列出文件" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "c1", name: "bash", arguments: '{"command":"ls"}' }],
      },
      { role: "tool", content: "file1.ts\nfile2.ts", toolCallId: "c1" },
      { role: "assistant", content: "当前目录有 file1.ts 和 file2.ts" },
    ];
    const blocks = segmentIntoBlocks(history);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].messages).toHaveLength(4);
  });

  test("多轮对话分为多个 block", () => {
    const history: ChatMessage[] = [
      { role: "user", content: "Q1" },
      { role: "assistant", content: "A1" },
      { role: "user", content: "Q2" },
      { role: "assistant", content: "A2" },
      { role: "user", content: "Q3" },
      { role: "assistant", content: "A3" },
    ];
    const blocks = segmentIntoBlocks(history);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].messages.map((m) => m.content)).toEqual(["Q1", "A1"]);
    expect(blocks[1].messages.map((m) => m.content)).toEqual(["Q2", "A2"]);
    expect(blocks[2].messages.map((m) => m.content)).toEqual(["Q3", "A3"]);
  });

  test("仅 assistant 消息（无 user）归为一个 block", () => {
    const history: ChatMessage[] = [
      { role: "assistant", content: "系统消息" },
    ];
    const blocks = segmentIntoBlocks(history);
    expect(blocks).toHaveLength(1);
  });
});
