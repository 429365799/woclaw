import { describe, test, expect } from "bun:test";
import { estimateTokens, estimateMessageTokens, estimateMessagesTokens } from "../tokens.js";
import type { ChatMessage } from "../../../gateway/session.js";

describe("estimateTokens", () => {
  test("空字符串返回 0", () => {
    expect(estimateTokens("")).toBe(0);
  });

  test("短字符串向上取整", () => {
    expect(estimateTokens("Hello")).toBe(Math.ceil(5 / 3.5));
  });

  test("中文字符串正确估算", () => {
    const text = "你好世界";
    expect(estimateTokens(text)).toBe(Math.ceil(text.length / 3.5));
  });
});

describe("estimateMessageTokens", () => {
  test("纯文本消息", () => {
    const msg: ChatMessage = { role: "user", content: "Hello world" };
    expect(estimateMessageTokens(msg)).toBe(estimateTokens("Hello world"));
  });

  test("带 toolCallId 的 tool 消息", () => {
    const msg: ChatMessage = {
      role: "tool",
      content: "result data",
      toolCallId: "call_abc",
    };
    const expected = estimateTokens("result data") + estimateTokens("call_abc");
    expect(estimateMessageTokens(msg)).toBe(expected);
  });

  test("带 toolCalls 的 assistant 消息", () => {
    const msg: ChatMessage = {
      role: "assistant",
      content: "",
      toolCalls: [
        { id: "call_1", name: "bash", arguments: '{"command":"ls"}' },
      ],
    };
    const expected =
      estimateTokens("") +
      estimateTokens("call_1") +
      estimateTokens("bash") +
      estimateTokens('{"command":"ls"}');
    expect(estimateMessageTokens(msg)).toBe(expected);
  });
});

describe("estimateMessagesTokens", () => {
  test("空数组返回 0", () => {
    expect(estimateMessagesTokens([])).toBe(0);
  });

  test("多条消息累加", () => {
    const msgs: ChatMessage[] = [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi there, how can I help?" },
    ];
    const expected = estimateMessageTokens(msgs[0]) + estimateMessageTokens(msgs[1]);
    expect(estimateMessagesTokens(msgs)).toBe(expected);
  });
});
