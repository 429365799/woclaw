import { mkdir } from "fs/promises";
import { join } from "path";
import { getWoclawDir } from "../../config/index.js";
import type { ChatMessage } from "../../gateway/session.js";

/** 与 ~/.woclaw/woclaw.json、temp 一致，避免随 gateway 启动目录（cwd）漂移 */
function baseDir(): string {
  return join(getWoclawDir(), "memory");
}

function sessionDir(sessionId: string): string {
  return join(baseDir(), sessionId);
}

function segmentPath(sessionId: string, segmentIndex: number): string {
  return join(sessionDir(sessionId), `segment-${segmentIndex}.json`);
}

export function getVectorDir(sessionId: string): string {
  return join(sessionDir(sessionId), "vectors");
}

export async function writeSegment(
  sessionId: string,
  segmentIndex: number,
  messages: ChatMessage[],
): Promise<void> {
  await mkdir(sessionDir(sessionId), { recursive: true });
  const path = segmentPath(sessionId, segmentIndex);
  await Bun.write(path, JSON.stringify(messages, null, 2) + "\n");
}

export async function readSegment(
  sessionId: string,
  segmentIndex: number,
): Promise<ChatMessage[] | null> {
  const file = Bun.file(segmentPath(sessionId, segmentIndex));
  if (!(await file.exists())) return null;
  const value = await file.json();
  if (!Array.isArray(value)) return null;
  return value as ChatMessage[];
}
