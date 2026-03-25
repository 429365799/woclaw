import { describe, test, expect } from "bun:test";
import {
  createSession,
  getSession,
  listSessions,
} from "../session.js";

/**
 * TDD tests for multi-agent-architecture: Session 元数据扩展
 * Covers: tasks 4.1 ~ 4.2, multi-agent-dispatch spec (Session 保留 requirement)
 */

describe("Session 元数据 - parentSessionId & agentType", () => {
  test("createSession 不传 options 时元数据为 undefined", () => {
    const session = createSession();
    expect(session.parentSessionId).toBeUndefined();
    expect(session.agentType).toBeUndefined();
  });

  test("createSession 传入 parentSessionId", () => {
    const master = createSession();
    const child = createSession({ parentSessionId: master.id });
    expect(child.parentSessionId).toBe(master.id);
    expect(child.agentType).toBeUndefined();
  });

  test("createSession 传入 agentType", () => {
    const session = createSession({ agentType: "browser" });
    expect(session.agentType).toBe("browser");
  });

  test("createSession 同时传入 parentSessionId 和 agentType", () => {
    const master = createSession({ agentType: "master" });
    const child = createSession({
      parentSessionId: master.id,
      agentType: "browser",
    });
    expect(child.parentSessionId).toBe(master.id);
    expect(child.agentType).toBe("browser");
    expect(master.agentType).toBe("master");
  });

  test("getSession 返回的 session 包含元数据", () => {
    const master = createSession({ agentType: "master" });
    const child = createSession({
      parentSessionId: master.id,
      agentType: "browser",
    });

    const found = getSession(child.id);
    expect(found).toBeDefined();
    expect(found!.parentSessionId).toBe(master.id);
    expect(found!.agentType).toBe("browser");
  });

  test("listSessions 包含子 agent session 且带元数据", () => {
    const master = createSession({ agentType: "master" });
    const child = createSession({
      parentSessionId: master.id,
      agentType: "browser",
    });

    const sessions = listSessions();
    const childSession = sessions.find((s) => s.id === child.id);
    expect(childSession).toBeDefined();
    expect(childSession!.parentSessionId).toBe(master.id);
    expect(childSession!.agentType).toBe("browser");
  });
});
