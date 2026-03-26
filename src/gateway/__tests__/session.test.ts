import { describe, test, expect } from "bun:test";
import {
  createSession,
  getSession,
  listSessions,
  resetSession,
  appendHistory,
  getOrCreateDefaultSession,
} from "../session.js";

/**
 * session.ts uses a module-level Map, so tests share state across the suite.
 * We create fresh sessions per test and accept accumulation,
 * or we rely on order-independent assertions.
 */

describe("Session 管理", () => {
  test("创建新 Session 并返回 UUID", () => {
    const session = createSession();
    expect(session.id).toBeTruthy();
    expect(typeof session.id).toBe("string");
    expect(session.id.length).toBeGreaterThan(0);
    expect(session.createdAt).toBeInstanceOf(Date);
    expect(session.history).toEqual([]);
  });

  test("通过 ID 获取 Session", () => {
    const session = createSession();
    const found = getSession(session.id);
    expect(found).toBeDefined();
    expect(found!.id).toBe(session.id);
  });

  test("获取不存在的 Session 返回 undefined", () => {
    expect(getSession("nonexistent-id")).toBeUndefined();
  });

  test("列出所有 Sessions", () => {
    const before = listSessions().length;
    createSession();
    createSession();
    expect(listSessions().length).toBeGreaterThanOrEqual(before + 2);
  });

  test("重置 Session 清空历史但保留 ID", () => {
    const session = createSession();
    appendHistory(session.id, { role: "user", content: "hello" });
    appendHistory(session.id, { role: "assistant", content: "hi" });
    expect(session.history.length).toBe(2);

    const ok = resetSession(session.id);
    expect(ok).toBe(true);

    const updated = getSession(session.id);
    expect(updated!.id).toBe(session.id);
    expect(updated!.history).toEqual([]);
  });

  test("重置不存在的 Session 返回 false", () => {
    expect(resetSession("does-not-exist")).toBe(false);
  });

  test("追加消息到历史", () => {
    const session = createSession();
    const ok = appendHistory(session.id, { role: "user", content: "test msg" });
    expect(ok).toBe(true);
    expect(session.history.length).toBe(1);
    expect(session.history[0].content).toBe("test msg");
    expect(session.history[0].role).toBe("user");
  });

  test("追加消息到不存在的 Session 返回 false", () => {
    expect(
      appendHistory("no-such-id", { role: "user", content: "x" }),
    ).toBe(false);
  });

  test("getOrCreateDefaultSession 在无 Session 时创建新的", () => {
    const session = getOrCreateDefaultSession();
    expect(session).toBeDefined();
    expect(session.id).toBeTruthy();
  });

  test("首次 user 消息自动设置 title", () => {
    const session = createSession();
    expect(session.title).toBeUndefined();

    appendHistory(session.id, { role: "user", content: "帮我写一段代码" });
    expect(session.title).toBe("帮我写一段代码");
  });

  test("title 截断为 50 字符", () => {
    const session = createSession();
    const longMsg = "a".repeat(100);
    appendHistory(session.id, { role: "user", content: longMsg });
    expect(session.title).toBe("a".repeat(50));
  });

  test("后续 user 消息不覆盖已有 title", () => {
    const session = createSession();
    appendHistory(session.id, { role: "user", content: "first" });
    appendHistory(session.id, { role: "user", content: "second" });
    expect(session.title).toBe("first");
  });

  test("assistant 消息不设置 title", () => {
    const session = createSession();
    appendHistory(session.id, { role: "assistant", content: "hello" });
    expect(session.title).toBeUndefined();
  });
});
