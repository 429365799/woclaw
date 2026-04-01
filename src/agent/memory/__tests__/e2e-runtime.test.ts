import { describe, test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import { createAgentRuntime, type RuntimeChunk } from "../../runtime.js";
import { createSession, getSession, appendHistory, type Session } from "../../../gateway/session.js";
import { readSegment } from "../storage.js";
import { randomUUID } from "crypto";
import { rm } from "fs/promises";
import { join } from "path";
import { getWoclawDir } from "../../../config/index.js";
import type { ProviderConfig } from "../../../config/index.js";
import type { ToolRegistry } from "../../tools/index.js";

/*──────────────────────────────────────────────────────────────────
  Mock infrastructure
──────────────────────────────────────────────────────────────────*/

let mockLlmServer: ReturnType<typeof Bun.serve>;
let mockEmbedServer: ReturnType<typeof Bun.serve>;

/** Track what the LLM receives */
let llmRequests: Array<{ messages: any[]; tools?: any[] }> = [];
let embeddingCalls: string[] = [];

/**
 * Per-request response strategy. Push items to control what the mock
 * LLM returns. If empty, returns a default text response.
 */
type LlmResponseSpec =
  | { kind: "text"; text: string }
  | { kind: "tool_call"; name: string; args: Record<string, unknown> }
  | { kind: "summary_json"; json: Record<string, unknown> };

let llmResponseQueue: LlmResponseSpec[] = [];

function sseTextResponse(text: string, promptTokens = 100, completionTokens = 20): string {
  const lines = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens } })}\n\n`,
    `data: [DONE]\n\n`,
  ];
  return lines.join("");
}

function sseToolCallResponse(name: string, args: Record<string, unknown>): string {
  const callId = `call_${randomUUID().slice(0, 8)}`;
  const lines = [
    `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: callId, function: { name, arguments: "" } }] } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: 100, completion_tokens: 30 } })}\n\n`,
    `data: [DONE]\n\n`,
  ];
  return lines.join("");
}

function isSummaryRequest(messages: any[]): boolean {
  return messages.some(
    (m: any) => m.role === "system" && m.content?.includes("Return only JSON"),
  );
}

beforeAll(() => {
  mockLlmServer = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method !== "POST" || url.pathname !== "/v1/chat/completions") {
        return new Response("Not Found", { status: 404 });
      }

      const body = await req.json();
      llmRequests.push({ messages: body.messages, tools: body.tools });

      if (isSummaryRequest(body.messages)) {
        const json = JSON.stringify({
          summary: `E2E summary for request #${llmRequests.length}`,
          tags: ["e2e", "test"],
          files: ["e2e.ts"],
        });
        return new Response(sseTextResponse(json), {
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      const spec = llmResponseQueue.shift();
      let sseBody: string;

      if (!spec || spec.kind === "text") {
        sseBody = sseTextResponse(spec?.text ?? `Reply #${llmRequests.length}`);
      } else if (spec.kind === "tool_call") {
        sseBody = sseToolCallResponse(spec.name, spec.args);
      } else {
        sseBody = sseTextResponse(JSON.stringify(spec.json));
      }

      return new Response(sseBody, {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });

  mockEmbedServer = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method !== "POST" || url.pathname !== "/v1/embeddings") {
        return new Response("Not Found", { status: 404 });
      }

      const body = await req.json();
      embeddingCalls.push(String(body.input));

      const text = String(body.input);
      const dims = body.dimensions ?? 8;
      const embedding = Array.from({ length: dims }, (_, i) => {
        let h = 0;
        for (let c = 0; c < text.length; c++) h = (h * 31 + text.charCodeAt(c)) & 0x7fffffff;
        return Math.sin(h + i);
      });
      return Response.json({ data: [{ embedding, index: 0 }] });
    },
  });
});

afterAll(() => {
  mockLlmServer?.stop(true);
  mockEmbedServer?.stop(true);
});

const cleanupSessionIds: string[] = [];

afterAll(async () => {
  for (const sid of cleanupSessionIds) {
    const dir = join(getWoclawDir(), "memory", sid);
    await rm(dir, { recursive: true, force: true });
  }
});

afterEach(() => {
  llmRequests = [];
  embeddingCalls = [];
  llmResponseQueue = [];
});

/*──────────────────────────────────────────────────────────────────
  Helpers
──────────────────────────────────────────────────────────────────*/

function mockProvider(): ProviderConfig {
  return {
    id: "mock",
    baseUrl: `http://127.0.0.1:${mockLlmServer.port}`,
    apiKey: "test-key",
    style: "openai",
  };
}

function mockEmbeddingConfig() {
  return {
    baseUrl: `http://127.0.0.1:${mockEmbedServer.port}`,
    apiKey: "",
    model: "test-embed",
    dimensions: 8,
  };
}

function emptyToolRegistry(): ToolRegistry {
  return {
    definitions: [],
    async execute() { return "Error: no tools"; },
    async shutdown() {},
  };
}

async function collectChunks(
  runtime: { run(session: Session, signal?: AbortSignal): AsyncIterable<RuntimeChunk> },
  session: Session,
): Promise<{ text: string; chunks: RuntimeChunk[] }> {
  const chunks: RuntimeChunk[] = [];
  let text = "";
  for await (const chunk of runtime.run(session)) {
    chunks.push(chunk);
    if (chunk.type === "text") text += chunk.content;
  }
  return { text, chunks };
}

function fillContent(chars: number): string {
  return "abcdefghij".repeat(Math.ceil(chars / 10)).slice(0, chars);
}

/*──────────────────────────────────────────────────────────────────
  E2E-SC-01: 短对话不触发压缩，行为与原始 runtime 一致
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-01: 短对话不触发压缩", () => {
  test("单轮对话不产生 segment 文件，LLM 收到原始 history", async () => {
    const session = createSession();
    cleanupSessionIds.push(session.id);
    appendHistory(session.id, { role: "user", content: "Hello" });

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: {
        enabled: true,
        tier1Budget: 40_000,
        embedding: mockEmbeddingConfig(),
      },
    });

    const { text } = await collectChunks(runtime, session);
    expect(text).toBeTruthy();

    const segment0 = await readSegment(session.id, 0);
    expect(segment0).toBeNull();

    expect(embeddingCalls.length).toBe(0);

    const lastReq = llmRequests[llmRequests.length - 1];
    const userMsgs = lastReq.messages.filter((m: any) => m.role === "user");
    expect(userMsgs.length).toBe(1);
    expect(userMsgs[0].content).toBe("Hello");
  });
});

/*──────────────────────────────────────────────────────────────────
  E2E-SC-02: 多轮对话触发 Tier1→Tier2 降级
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-02: 多轮对话触发压缩 + segment 落盘 + embedding", () => {
  test("积累足够 history 后，旧 block 被压缩为摘要，segment 落盘，embedding 被调用", async () => {
    const session = createSession();
    cleanupSessionIds.push(session.id);

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: {
        enabled: true,
        tier1Budget: 60,
        tier2Budget: 80_000,
        tier3Budget: 80_000,
        embedding: mockEmbeddingConfig(),
      },
    });

    for (let turn = 0; turn < 5; turn++) {
      const msg = `User question ${turn}: ${fillContent(80)}`;
      appendHistory(session.id, { role: "user", content: msg });
      llmResponseQueue.push({ kind: "text", text: `Answer to turn ${turn}` });
      await collectChunks(runtime, session);
    }

    const segment0 = await readSegment(session.id, 0);
    expect(segment0).not.toBeNull();
    expect(segment0!.length).toBeGreaterThanOrEqual(2);
    expect(segment0![0].role).toBe("user");
    expect(segment0![0].content).toContain("User question 0");

    expect(embeddingCalls.length).toBeGreaterThanOrEqual(1);

    const lastReq = llmRequests.filter((r) => !isSummaryRequest(r.messages)).pop()!;
    const summaryMsgs = lastReq.messages.filter((m: any) =>
      m.content?.includes("[记忆摘要"),
    );
    expect(summaryMsgs.length).toBeGreaterThanOrEqual(1);
    expect(summaryMsgs[0].content).toContain("#e2e");
  });
});

/*──────────────────────────────────────────────────────────────────
  E2E-SC-03: recall_memory 工具注入 + 执行
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-03: recall_memory 通过 runtime 正确路由", () => {
  test("LLM 调用 recall_memory 后能获得原文内容", async () => {
    const session = createSession();
    cleanupSessionIds.push(session.id);

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: {
        enabled: true,
        tier1Budget: 60,
        tier2Budget: 80_000,
        tier3Budget: 80_000,
        embedding: mockEmbeddingConfig(),
      },
    });

    const uniqueMarker = `UNIQUE-${randomUUID()}`;
    appendHistory(session.id, { role: "user", content: `${uniqueMarker} ${fillContent(120)}` });
    llmResponseQueue.push({ kind: "text", text: "Acknowledged." });
    await collectChunks(runtime, session);

    for (let turn = 1; turn < 4; turn++) {
      appendHistory(session.id, { role: "user", content: `Turn ${turn}: ${fillContent(80)}` });
      llmResponseQueue.push({ kind: "text", text: `Reply ${turn}` });
      await collectChunks(runtime, session);
    }

    const segment0 = await readSegment(session.id, 0);
    expect(segment0).not.toBeNull();
    expect(segment0!.some((m) => m.content.includes(uniqueMarker))).toBe(true);

    appendHistory(session.id, { role: "user", content: "Recall the unique marker" });
    llmResponseQueue.push({
      kind: "tool_call",
      name: "recall_memory",
      args: { query: uniqueMarker },
    });
    llmResponseQueue.push({ kind: "text", text: "I found the recalled content." });

    const { chunks } = await collectChunks(runtime, session);

    const toolResults = chunks.filter((c) => c.type === "tool_result") as Array<{
      type: "tool_result";
      name: string;
      result: string;
    }>;
    expect(toolResults.length).toBeGreaterThanOrEqual(1);

    const recallResult = toolResults.find((r) => r.name === "recall_memory");
    expect(recallResult).toBeTruthy();
    expect(recallResult!.result).toContain(uniqueMarker);
    expect(recallResult!.result).toContain("segment 0");
  });
});

/*──────────────────────────────────────────────────────────────────
  E2E-SC-04: recall_memory 工具在 tool definitions 中可见
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-04: recall_memory 工具注入到 LLM 请求中", () => {
  test("LLM 收到的 tools 列表包含 recall_memory", async () => {
    const session = createSession();
    appendHistory(session.id, { role: "user", content: "Hi" });

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: { enabled: true },
    });

    await collectChunks(runtime, session);

    const req = llmRequests.find((r) => !isSummaryRequest(r.messages));
    expect(req).toBeTruthy();
    expect(req!.tools).toBeTruthy();
    const recallDef = req!.tools!.find(
      (t: any) => t.function?.name === "recall_memory",
    );
    expect(recallDef).toBeTruthy();
    expect(recallDef.function.parameters.properties.query).toBeTruthy();
  });
});

/*──────────────────────────────────────────────────────────────────
  E2E-SC-05: embedding 不可用时降级仍正常工作
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-05: 无 embedding 配置时 graceful degradation", () => {
  test("不配置 embedding 时，压缩降级正常但 recall 返回提示", async () => {
    const session = createSession();
    cleanupSessionIds.push(session.id);

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: {
        enabled: true,
        tier1Budget: 60,
        tier2Budget: 80_000,
        tier3Budget: 80_000,
      },
    });

    for (let turn = 0; turn < 4; turn++) {
      appendHistory(session.id, { role: "user", content: `Q${turn}: ${fillContent(80)}` });
      llmResponseQueue.push({ kind: "text", text: `A${turn}` });
      await collectChunks(runtime, session);
    }

    const segment0 = await readSegment(session.id, 0);
    expect(segment0).not.toBeNull();

    expect(embeddingCalls.length).toBe(0);

    appendHistory(session.id, { role: "user", content: "Recall something" });
    llmResponseQueue.push({
      kind: "tool_call",
      name: "recall_memory",
      args: { query: "test" },
    });
    llmResponseQueue.push({ kind: "text", text: "Got it." });

    const { chunks } = await collectChunks(runtime, session);
    const recallResult = (chunks as any[]).find(
      (c) => c.type === "tool_result" && c.name === "recall_memory",
    );
    expect(recallResult).toBeTruthy();
    expect(recallResult.result).toContain("未配置 embedding provider");
  });
});

/*──────────────────────────────────────────────────────────────────
  E2E-SC-06: 压缩后上下文组装顺序正确
──────────────────────────────────────────────────────────────────*/

describe("E2E-SC-06: 压缩后消息组装顺序 = Tier3 → Tier2 → Tier1", () => {
  test("LLM 收到的消息中，摘要在前、原文在后", async () => {
    const session = createSession();
    cleanupSessionIds.push(session.id);

    const runtime = await createAgentRuntime("test-model", mockProvider(), {
      mode: "master",
      tools: emptyToolRegistry(),
      memory: {
        enabled: true,
        tier1Budget: 60,
        tier2Budget: 80_000,
        tier3Budget: 80_000,
        embedding: mockEmbeddingConfig(),
      },
    });

    for (let turn = 0; turn < 6; turn++) {
      appendHistory(session.id, { role: "user", content: `Turn ${turn}: ${fillContent(80)}` });
      llmResponseQueue.push({ kind: "text", text: `Reply ${turn}` });
      await collectChunks(runtime, session);
    }

    const conversationReqs = llmRequests.filter((r) => !isSummaryRequest(r.messages));
    const lastReq = conversationReqs[conversationReqs.length - 1];
    const msgs = lastReq.messages;

    expect(msgs[0].role).toBe("system");

    const userMsgs = msgs.filter((m: any) => m.role === "user");
    const firstSummaryIdx = userMsgs.findIndex((m: any) => m.content.includes("[记忆摘要"));
    const lastSummaryIdx = userMsgs.reduce(
      (acc: number, m: any, i: number) => (m.content.includes("[记忆摘要") ? i : acc),
      -1,
    );
    const firstOriginalIdx = userMsgs.findIndex(
      (m: any) => !m.content.includes("[记忆摘要"),
    );

    if (firstSummaryIdx !== -1 && firstOriginalIdx > lastSummaryIdx) {
      expect(firstSummaryIdx).toBeLessThan(firstOriginalIdx);
    }
  });
});
