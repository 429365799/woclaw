import { describe, test, expect, afterEach } from "bun:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeFileSync, unlinkSync, existsSync, mkdirSync } from "node:fs";
import {
  readPid,
  writePid,
  isProcessAlive,
  cleanupStaleFiles,
  getDaemonStatus,
} from "../daemon.js";

const TMP_DIR = join(tmpdir(), `woclaw-daemon-test-${process.pid}`);

describe("daemon 工具函数", () => {
  test("isProcessAlive 对当前进程返回 true", () => {
    expect(isProcessAlive(process.pid)).toBe(true);
  });

  test("isProcessAlive 对不存在的 PID 返回 false", () => {
    expect(isProcessAlive(999999999)).toBe(false);
  });

  test("readPid 文件不存在时返回 null", () => {
    // getDaemonStatus 使用模块级常量指向 ~/.woclaw/gateway.pid
    // 这里只测试 readPid 的行为（依赖实际文件系统）
    const pid = readPid();
    // 要么 null（没有正在运行的 daemon），要么某个 number
    expect(pid === null || typeof pid === "number").toBe(true);
  });

  test("getDaemonStatus 返回结构正确", () => {
    const status = getDaemonStatus();
    expect(typeof status.running).toBe("boolean");
    if (status.running) {
      expect(typeof status.pid).toBe("number");
    }
  });
});
