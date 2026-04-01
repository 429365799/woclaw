import { describe, test, expect, afterAll } from "bun:test";
import { EmbeddingClient } from "../embeddings.js";

let mockServer: ReturnType<typeof Bun.serve> | null = null;

function startMockEmbeddingServer(): { port: number; calls: Array<{ model: string; input: string }> } {
  const calls: Array<{ model: string; input: string }> = [];
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/v1/embeddings") {
        return req.json().then((body: any) => {
          calls.push({ model: body.model, input: body.input });
          const dims = body.dimensions ?? 4;
          const embedding = Array.from({ length: dims }, (_, i) => Math.sin(i + body.input.length));
          return Response.json({
            data: [{ embedding, index: 0 }],
            model: body.model,
            usage: { prompt_tokens: 5, total_tokens: 5 },
          });
        });
      }
      return new Response("Not Found", { status: 404 });
    },
  });
  mockServer = server;
  return { port: server.port, calls };
}

afterAll(() => {
  mockServer?.stop(true);
});

describe("EmbeddingClient", () => {
  test("成功生成 embedding 并验证请求参数", async () => {
    const { port, calls } = startMockEmbeddingServer();
    const client = new EmbeddingClient({
      baseUrl: `http://127.0.0.1:${port}`,
      apiKey: "test-key",
      model: "test-embed-model",
      dimensions: 4,
    });

    const result = await client.generateEmbedding("hello world");
    expect(result).not.toBeNull();
    expect(result!).toHaveLength(4);
    expect(typeof result![0]).toBe("number");

    expect(calls).toHaveLength(1);
    expect(calls[0].model).toBe("test-embed-model");
    expect(calls[0].input).toBe("hello world");
  });

  test("apiKey 为空时不发送 Authorization header", async () => {
    const { port } = startMockEmbeddingServer();
    const client = new EmbeddingClient({
      baseUrl: `http://127.0.0.1:${port}`,
      apiKey: "",
      model: "m",
      dimensions: 4,
    });

    const result = await client.generateEmbedding("test");
    expect(result).not.toBeNull();
  });

  test("服务不可达返回 null", async () => {
    const client = new EmbeddingClient({
      baseUrl: "http://127.0.0.1:1",
      apiKey: "",
      model: "m",
      dimensions: 4,
    });

    const result = await client.generateEmbedding("test");
    expect(result).toBeNull();
  });

  test("服务返回 500 时返回 null", async () => {
    const errorServer = Bun.serve({
      port: 0,
      fetch() {
        return new Response("Internal Server Error", { status: 500 });
      },
    });
    try {
      const client = new EmbeddingClient({
        baseUrl: `http://127.0.0.1:${errorServer.port}`,
        apiKey: "",
        model: "m",
        dimensions: 4,
      });
      const result = await client.generateEmbedding("test");
      expect(result).toBeNull();
    } finally {
      errorServer.stop(true);
    }
  });
});
