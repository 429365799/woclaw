import { describe, test, expect } from "bun:test";
import { parseWsMessage, Methods } from "../protocol.js";

describe("parseWsMessage", () => {
  test("解析合法消息", () => {
    const input = JSON.stringify({
      method: "chat.send",
      id: "1",
      params: { message: "hello" },
    });
    const msg = parseWsMessage(input);
    expect(msg).not.toBeNull();
    expect(msg!.method).toBe("chat.send");
    expect(msg!.id).toBe("1");
    expect(msg!.params?.message).toBe("hello");
  });

  test("缺少 method 字段返回 null", () => {
    const input = JSON.stringify({ id: "1", params: {} });
    expect(parseWsMessage(input)).toBeNull();
  });

  test("无法解析的文本返回 null", () => {
    expect(parseWsMessage("not json at all")).toBeNull();
    expect(parseWsMessage("{broken")).toBeNull();
    expect(parseWsMessage("")).toBeNull();
  });

  test("method 不是字符串返回 null", () => {
    expect(parseWsMessage(JSON.stringify({ method: 123 }))).toBeNull();
    expect(parseWsMessage(JSON.stringify({ method: null }))).toBeNull();
  });

  test("无 id 和 params 的消息也可解析", () => {
    const msg = parseWsMessage(JSON.stringify({ method: "session.list" }));
    expect(msg).not.toBeNull();
    expect(msg!.method).toBe("session.list");
    expect(msg!.id).toBeUndefined();
    expect(msg!.params).toBeUndefined();
  });
});

describe("Methods 常量", () => {
  test("包含所有预期方法名", () => {
    expect(Methods.CHAT_SEND).toBe("chat.send");
    expect(Methods.CHAT_STREAM).toBe("chat.stream");
    expect(Methods.CHAT_ABORT).toBe("chat.abort");
    expect(Methods.CHAT_DONE).toBe("chat.done");
    expect(Methods.TOOL_CALL).toBe("tool.call");
    expect(Methods.TOOL_RESULT).toBe("tool.result");
    expect(Methods.SESSION_CREATE).toBe("session.create");
    expect(Methods.SESSION_LIST).toBe("session.list");
    expect(Methods.SESSION_RESET).toBe("session.reset");
  });
});
