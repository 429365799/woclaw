import { describe, test, expect } from "bun:test";
import { splitTelegramChunks } from "../chunks.js";

describe("splitTelegramChunks", () => {
  test("短文本不拆分", () => {
    expect(splitTelegramChunks("hi", 4096)).toEqual(["hi"]);
  });

  test("超长单行硬拆", () => {
    const s = "a".repeat(5000);
    const parts = splitTelegramChunks(s, 1000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 1000)).toBe(true);
    expect(parts.join("")).toBe(s);
  });

  test("优先在换行处断开", () => {
    const line = "x".repeat(50);
    const text = `${line}\n${line}\n${line}`;
    const parts = splitTelegramChunks(text, 120);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("")).toBe(text);
  });
});
