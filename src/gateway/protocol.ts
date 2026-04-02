export interface WsMessage {
  id?: string;
  method: string;
  params?: Record<string, unknown>;
}

export interface WsResponse {
  id?: string;
  result?: unknown;
  error?: { code: string; message: string };
}

export interface WsEvent {
  method: string;
  params: Record<string, unknown>;
}

export const Methods = {
  CHAT_SEND: "chat.send",
  CHAT_STREAM: "chat.stream",
  CHAT_THINKING: "chat.thinking",
  CHAT_ABORT: "chat.abort",
  CHAT_DONE: "chat.done",
  CHAT_USAGE: "chat.usage",
  TOOL_CALL: "tool.call",
  TOOL_RESULT: "tool.result",
  SUBAGENT_START: "subagent.start",
  SUBAGENT_THINKING: "subagent.thinking",
  SUBAGENT_STREAM: "subagent.stream",
  SUBAGENT_TOOL_CALL: "subagent.tool_call",
  SUBAGENT_TOOL_RESULT: "subagent.tool_result",
  SUBAGENT_DONE: "subagent.done",
  SESSION_CREATE: "session.create",
  SESSION_LIST: "session.list",
  SESSION_RESET: "session.reset",
} as const;

export function parseWsMessage(data: string): WsMessage | null {
  try {
    const parsed = JSON.parse(data);
    if (typeof parsed.method !== "string") return null;
    return parsed as WsMessage;
  } catch {
    return null;
  }
}
