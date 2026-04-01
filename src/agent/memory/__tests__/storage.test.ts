import { describe, test, expect, afterAll } from "bun:test";
import { writeSegment, readSegment, getVectorDir } from "../storage.js";
import { getWoclawDir } from "../../../config/index.js";
import { randomUUID } from "crypto";
import { rm } from "fs/promises";
import { join } from "path";
import type { ChatMessage } from "../../../gateway/session.js";

const testSessionId = `test-${randomUUID()}`;

afterAll(async () => {
  const dir = join(getWoclawDir(), "memory", testSessionId);
  await rm(dir, { recursive: true, force: true });
});

describe("writeSegment / readSegment", () => {
  test("写入并读回 segment 保持消息完整", async () => {
    const messages: ChatMessage[] = [
      { role: "user", content: "Hello" },
      { role: "assistant", content: "Hi!" },
    ];
    await writeSegment(testSessionId, 0, messages);
    const read = await readSegment(testSessionId, 0);
    expect(read).toEqual(messages);
  });

  test("读取不存在的 segment 返回 null", async () => {
    const read = await readSegment(testSessionId, 999);
    expect(read).toBeNull();
  });

  test("多个 segment 互不干扰", async () => {
    const msgs1: ChatMessage[] = [{ role: "user", content: "msg1" }];
    const msgs2: ChatMessage[] = [{ role: "user", content: "msg2" }];
    await writeSegment(testSessionId, 1, msgs1);
    await writeSegment(testSessionId, 2, msgs2);
    expect(await readSegment(testSessionId, 1)).toEqual(msgs1);
    expect(await readSegment(testSessionId, 2)).toEqual(msgs2);
  });
});

describe("getVectorDir", () => {
  test("路径包含 sessionId 和 vectors", () => {
    const dir = getVectorDir("abc-123");
    expect(dir).toContain("abc-123");
    expect(dir).toContain("vectors");
  });
});
