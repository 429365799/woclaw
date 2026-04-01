import type { AgentRuntime, RuntimeChunk } from "../agent/runtime.js";
import {
  createSession,
  getSession,
  appendHistory,
  resetSession as clearSessionHistory,
} from "../gateway/session.js";
import type { ChannelBridge } from "./channel.js";
import { createLogger } from "../logging/logger.js";
import type { RuntimeTracker } from "../gateway/tracker.js";

export interface ChannelBridgeOptions {
  tracker?: RuntimeTracker;
}

export function createChannelBridge(
  agent: AgentRuntime,
  _options?: ChannelBridgeOptions,
): ChannelBridge {
  const logger = createLogger("bridge");
  const abortControllers = new Map<string, AbortController>();
  const compositeToSessionId = new Map<string, string>();

  function sessionIdFor(compositeKey: string): string {
    let sid = compositeToSessionId.get(compositeKey);
    if (!sid) {
      const channel = compositeKey.split(":")[0] || undefined;
      const session = createSession({ agentType: compositeKey, channel });
      sid = session.id;
      compositeToSessionId.set(compositeKey, sid);
      logger.debug("created session mapping", { compositeKey, sessionId: sid });
    }
    return sid;
  }

  return {
    async *chat(compositeKey: string, text: string): AsyncIterable<RuntimeChunk> {
      const sessionId = sessionIdFor(compositeKey);
      const session = getSession(sessionId);
      if (!session) {
        throw new Error(`Session not found for ${compositeKey}`);
      }

      appendHistory(sessionId, { role: "user", content: text });

      const controller = new AbortController();
      abortControllers.set(sessionId, controller);
      logger.debug("chat started", { compositeKey, sessionId });

      try {
        for await (const chunk of agent.run(session, controller.signal)) {
          yield chunk;
        }
      } finally {
        abortControllers.delete(sessionId);
        logger.debug("chat finished", { compositeKey, sessionId });
      }
    },

    resetSession(compositeKey: string): void {
      const sessionId = compositeToSessionId.get(compositeKey);
      if (sessionId) {
        clearSessionHistory(sessionId);
        logger.info("session reset", { compositeKey, sessionId });
      }
    },

    abort(compositeKey: string): void {
      const sessionId = compositeToSessionId.get(compositeKey);
      if (sessionId) {
        abortControllers.get(sessionId)?.abort();
        logger.info("chat aborted", { compositeKey, sessionId });
      }
    },
  };
}
