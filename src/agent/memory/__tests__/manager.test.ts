import { describe, test, expect, beforeAll, afterAll, beforeEach } from "bun:test";
import { MemoryManager } from "../manager.js";
import { readSegment } from "../storage.js";
import type { ModelAdapter, StreamChunk } from "../../models.js";
import type { Session, ChatMessage } from "../../../gateway/session.js";
import { randomUUID } from "crypto";
import { rm } from "fs/promises";
import { join } from "path";
import { getWoclawDir } from "../../../config/index.js";

/**
 * Mock embedding server: returns deterministic vectors based on input length,
 * so identical texts produce identical vectors (good for recall testing).
 */
let mockEmbedServer: ReturnType<typeof Bun.serve>;
let embeddingCalls: string[] = [];

beforeAll(() => {
  mockEmbedServer = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/v1/embeddings") {
        return req.json().then((body: any) => {
          embeddingCalls.push(body.input);
          const text = String(body.input);
          const dims = body.dimensions ?? 8;
          const embedding = Array.from({ length: dims }, (_, i) => {
            let h = 0;
            for (let c = 0; c < text.length; c++) h = (h * 31 + text.charCodeAt(c)) & 0x7fffffff;
            return Math.sin(h + i);
          });
          return Response.json({
            data: [{ embedding, index: 0 }],
          });
        });
      }
      return new Response("Not Found", { status: 404 });
    },
  });
});

afterAll(() => {
  mockEmbedServer?.stop(true);
});

/**
 * Mock ModelAdapter: returns a fixed JSON summary instead of calling a real LLM.
 */
function createMockAdapter(): ModelAdapter {
  let callCount = 0;
  return {
    async *chat(): AsyncIterable<StreamChunk> {
      callCount++;
      const json = JSON.stringify({
        summary: `Mock summary #${callCount}`,
        tags: ["test", "mock"],
        files: ["test.ts"],
      });
      yield { type: "text", content: json };
      yield { type: "done", fullText: json };
    },
  };
}

function createTestSession(id?: string): Session {
  return {
    id: id ?? randomUUID(),
    createdAt: new Date(),
    history: [],
  };
}

function fillLargeContent(charCount: number): string {
  return "x".repeat(charCount);
}

const cleanupSessionIds: string[] = [];

afterAll(async () => {
  for (const sid of cleanupSessionIds) {
    const dir = join(getWoclawDir(), "memory", sid);
    await rm(dir, { recursive: true, force: true });
  }
});

describe("MemoryManager — 短对话无压缩", () => {
  test("Tier 1 未超预算时 history 原样返回", async () => {
    const manager = new MemoryManager({ enabled: true, tier1Budget: 40_000 });
    const adapter = createMockAdapter();
    const session = createTestSession();

    session.history = [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi!" },
    ];

    await manager.checkAndCompress(session, adapter);
    const context = manager.getContextHistory(session);
    expect(context).toEqual(session.history);
  });
});

describe("MemoryManager — Tier 1→2 降级 + segment 落盘", () => {
  test("超预算时最老的 block 降级为摘要，原文写入文件", async () => {
    const sessionId = `mgr-test-${randomUUID()}`;
    cleanupSessionIds.push(sessionId);
    const session = createTestSession(sessionId);
    const adapter = createMockAdapter();

    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 50,
      tier2Budget: 80_000,
      tier3Budget: 80_000,
      embedding: {
        baseUrl: `http://127.0.0.1:${mockEmbedServer.port}`,
        apiKey: "",
        model: "test",
        dimensions: 8,
      },
    });

    embeddingCalls = [];

    session.history = [
      { role: "user", content: fillLargeContent(200) },
      { role: "assistant", content: "A1" },
      { role: "user", content: "Q2" },
      { role: "assistant", content: "A2" },
    ];

    await manager.checkAndCompress(session, adapter);
    const context = manager.getContextHistory(session);

    const summaryMsgs = context.filter((m) => m.content.includes("[记忆摘要"));
    expect(summaryMsgs.length).toBeGreaterThanOrEqual(1);
    expect(summaryMsgs[0].role).toBe("user");
    expect(summaryMsgs[0].content).toContain("#test");
    expect(summaryMsgs[0].content).toContain("segment 0");

    const segment0 = await readSegment(sessionId, 0);
    expect(segment0).not.toBeNull();
    expect(segment0!.length).toBeGreaterThanOrEqual(2);
    expect(segment0![0].role).toBe("user");

    expect(embeddingCalls.length).toBeGreaterThanOrEqual(1);
  });
});

describe("MemoryManager — Tier 2→3 降级", () => {
  test("Tier 2 超预算时降级到 Tier 3", async () => {
    const sessionId = `mgr-t3-${randomUUID()}`;
    cleanupSessionIds.push(sessionId);
    const session = createTestSession(sessionId);
    const adapter = createMockAdapter();

    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 30,
      tier2Budget: 30,
      tier3Budget: 80_000,
      embedding: {
        baseUrl: `http://127.0.0.1:${mockEmbedServer.port}`,
        apiKey: "",
        model: "test",
        dimensions: 8,
      },
    });

    session.history = [];
    for (let i = 0; i < 6; i++) {
      session.history.push(
        { role: "user", content: `Question ${i}: ${fillLargeContent(100)}` },
        { role: "assistant", content: `Answer ${i}` },
      );
    }

    await manager.checkAndCompress(session, adapter);
    const context = manager.getContextHistory(session);

    const tier2Summaries = context.filter(
      (m) => m.content.includes("[记忆摘要") && !m.content.includes("Mock summary #"),
    );
    const allSummaries = context.filter((m) => m.content.includes("[记忆摘要"));
    expect(allSummaries.length).toBeGreaterThanOrEqual(2);
  });
});

describe("MemoryManager — embedding 未配置时优雅降级", () => {
  test("无 embedding 配置照常降级但不调用向量", async () => {
    const sessionId = `mgr-noembed-${randomUUID()}`;
    cleanupSessionIds.push(sessionId);
    const session = createTestSession(sessionId);
    const adapter = createMockAdapter();

    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 50,
      tier2Budget: 80_000,
      tier3Budget: 80_000,
    });

    session.history = [
      { role: "user", content: fillLargeContent(200) },
      { role: "assistant", content: "A1" },
      { role: "user", content: "Q2" },
      { role: "assistant", content: "A2" },
    ];

    await manager.checkAndCompress(session, adapter);
    const context = manager.getContextHistory(session);
    const summaryMsgs = context.filter((m) => m.content.includes("[记忆摘要"));
    expect(summaryMsgs.length).toBeGreaterThanOrEqual(1);

    const segment0 = await readSegment(sessionId, 0);
    expect(segment0).not.toBeNull();
  });

  test("recall 返回未配置 embedding 的提示", async () => {
    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 40_000,
    });
    const result = await manager.recall("any-session", "test query");
    expect(result).toContain("未配置 embedding provider");
  });
});

describe("MemoryManager — recall 语义搜索", () => {
  test("降级后能通过语义查询回溯原文", async () => {
    const sessionId = `mgr-recall-${randomUUID()}`;
    cleanupSessionIds.push(sessionId);
    const session = createTestSession(sessionId);
    const adapter = createMockAdapter();

    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 50,
      tier2Budget: 80_000,
      tier3Budget: 80_000,
      embedding: {
        baseUrl: `http://127.0.0.1:${mockEmbedServer.port}`,
        apiKey: "",
        model: "test",
        dimensions: 8,
      },
    });

    const uniqueContent = `unique-marker-${randomUUID()}`;
    session.history = [
      { role: "user", content: `${uniqueContent} ${fillLargeContent(200)}` },
      { role: "assistant", content: "我处理了你的请求" },
      { role: "user", content: "继续" },
      { role: "assistant", content: "OK" },
    ];

    await manager.checkAndCompress(session, adapter);

    const recallResult = await manager.recall(sessionId, "test query", 3);

    expect(recallResult).not.toContain("Error");
    expect(recallResult).not.toBe("尚无压缩记忆可供搜索");
    expect(recallResult).toContain("segment 0");
    expect(recallResult).toContain(uniqueContent);
  });

  test("尚未降级时 recall 返回空搜索提示", async () => {
    const sessionId = `mgr-recall-empty-${randomUUID()}`;
    const manager = new MemoryManager({
      enabled: true,
      tier1Budget: 80_000,
      embedding: {
        baseUrl: `http://127.0.0.1:${mockEmbedServer.port}`,
        apiKey: "",
        model: "test",
        dimensions: 8,
      },
    });
    const result = await manager.recall(sessionId, "anything");
    expect(result).toBe("尚无压缩记忆可供搜索");
  });
});

describe("MemoryManager — disabled 模式", () => {
  test("enabled=false 时不做任何压缩", async () => {
    const manager = new MemoryManager({ enabled: false });
    const adapter = createMockAdapter();
    const session = createTestSession();
    session.history = [
      { role: "user", content: fillLargeContent(10000) },
      { role: "assistant", content: "big" },
    ];

    await manager.checkAndCompress(session, adapter);
    const context = manager.getContextHistory(session);
    expect(context).toEqual(session.history);
  });
});
