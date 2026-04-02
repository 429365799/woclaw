import type { ServerWebSocket } from "bun";
import { Methods, type WsMessage, type WsResponse } from "./protocol.js";
import {
  createSession,
  listSessions,
  resetSession,
  getSession,
  appendHistory,
  getOrCreateDefaultSession,
} from "./session.js";
import type { AgentRuntime } from "../agent/runtime.js";

export interface ClientData {
  id: string;
}

export function createRouter(agent: AgentRuntime) {
  const abortControllers = new Map<string, AbortController>();

  async function handleMessage(
    ws: ServerWebSocket<ClientData>,
    msg: WsMessage,
  ): Promise<void> {
    switch (msg.method) {
      case Methods.SESSION_CREATE: {
        const session = createSession({ channel: "webchat" });
        send(ws, { id: msg.id, result: { sessionId: session.id } });
        break;
      }

      case Methods.SESSION_LIST: {
        const sessions = listSessions().map((s) => ({
          id: s.id,
          createdAt: s.createdAt.toISOString(),
          messageCount: s.history.length,
          title: s.title ?? null,
        }));
        send(ws, { id: msg.id, result: { sessions } });
        break;
      }

      case Methods.SESSION_RESET: {
        const sessionId = msg.params?.sessionId as string | undefined;
        if (!sessionId) {
          sendError(ws, msg.id, "missing_param", "sessionId is required");
          break;
        }
        const ok = resetSession(sessionId);
        if (!ok) {
          sendError(ws, msg.id, "not_found", "Session not found");
          break;
        }
        send(ws, { id: msg.id, result: { ok: true } });
        break;
      }

      case Methods.CHAT_SEND: {
        const sessionId =
          (msg.params?.sessionId as string) ?? getOrCreateDefaultSession().id;
        const message = msg.params?.message as string | undefined;
        if (!message) {
          sendError(ws, msg.id, "missing_param", "message is required");
          break;
        }

        const session = getSession(sessionId);
        if (!session) {
          sendError(ws, msg.id, "not_found", "Session not found");
          break;
        }

        appendHistory(sessionId, { role: "user", content: message });

        const controller = new AbortController();
        abortControllers.set(sessionId, controller);

        try {
          for await (const chunk of agent.run(session, controller.signal)) {
            if (chunk.type === "thinking") {
              send(ws, {
                method: Methods.CHAT_THINKING,
                params: { sessionId, delta: chunk.content },
              } as unknown as WsResponse);
            } else if (chunk.type === "text") {
              send(ws, {
                method: Methods.CHAT_STREAM,
                params: { sessionId, delta: chunk.content },
              } as unknown as WsResponse);
            } else if (chunk.type === "tool_call") {
              send(ws, {
                method: Methods.TOOL_CALL,
                params: {
                  sessionId,
                  name: chunk.name,
                  arguments: chunk.arguments,
                },
              } as unknown as WsResponse);
            } else if (chunk.type === "tool_result") {
              send(ws, {
                method: Methods.TOOL_RESULT,
                params: { sessionId, name: chunk.name, result: chunk.result },
              } as unknown as WsResponse);
            } else if (chunk.type === "usage") {
              send(ws, {
                method: Methods.CHAT_USAGE,
                params: { sessionId, inputTokens: chunk.inputTokens, outputTokens: chunk.outputTokens },
              } as unknown as WsResponse);
            } else if (chunk.type === "subagent_start") {
              send(ws, {
                method: Methods.SUBAGENT_START,
                params: { sessionId, subAgentId: chunk.subAgentId, type: chunk.agentType, task: chunk.task },
              } as unknown as WsResponse);
            } else if (chunk.type === "subagent_chunk") {
              const inner = chunk.chunk;
              if (inner.type === "thinking") {
                send(ws, {
                  method: Methods.SUBAGENT_THINKING,
                  params: { sessionId, subAgentId: chunk.subAgentId, delta: inner.content },
                } as unknown as WsResponse);
              } else if (inner.type === "text") {
                send(ws, {
                  method: Methods.SUBAGENT_STREAM,
                  params: { sessionId, subAgentId: chunk.subAgentId, delta: inner.content },
                } as unknown as WsResponse);
              } else if (inner.type === "tool_call") {
                send(ws, {
                  method: Methods.SUBAGENT_TOOL_CALL,
                  params: { sessionId, subAgentId: chunk.subAgentId, name: inner.name, arguments: inner.arguments },
                } as unknown as WsResponse);
              } else if (inner.type === "tool_result") {
                send(ws, {
                  method: Methods.SUBAGENT_TOOL_RESULT,
                  params: { sessionId, subAgentId: chunk.subAgentId, name: inner.name, result: inner.result },
                } as unknown as WsResponse);
              }
            } else if (chunk.type === "subagent_done") {
              send(ws, {
                method: Methods.SUBAGENT_DONE,
                params: { sessionId, subAgentId: chunk.subAgentId, ...(chunk.summary ? { summary: chunk.summary } : {}) },
              } as unknown as WsResponse);
            }
          }

          send(ws, {
            method: Methods.CHAT_DONE,
            params: { sessionId },
          } as unknown as WsResponse);
        } catch (err) {
          if ((err as Error).name === "AbortError") {
            send(ws, {
              method: Methods.CHAT_DONE,
              params: { sessionId, reason: "aborted" },
            } as unknown as WsResponse);
          } else {
            sendError(
              ws,
              msg.id,
              "agent_error",
              (err as Error).message ?? "Unknown error",
            );
          }
        } finally {
          abortControllers.delete(sessionId);
        }
        break;
      }

      case Methods.CHAT_ABORT: {
        const sessionId = msg.params?.sessionId as string | undefined;
        if (sessionId) {
          const controller = abortControllers.get(sessionId);
          controller?.abort();
        }
        send(ws, { id: msg.id, result: { ok: true } });
        break;
      }

      default:
        sendError(ws, msg.id, "unknown_method", `Unknown method: ${msg.method}`);
    }
  }

  return { handleMessage };
}

function send(ws: ServerWebSocket<ClientData>, data: WsResponse): void {
  ws.send(JSON.stringify(data));
}

function sendError(
  ws: ServerWebSocket<ClientData>,
  id: string | undefined,
  code: string,
  message: string,
): void {
  send(ws, { id, error: { code, message } });
}
