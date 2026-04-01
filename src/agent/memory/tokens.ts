import type { ChatMessage } from "../../gateway/session.js";

const TOKEN_CHARS_RATIO = 3.5;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / TOKEN_CHARS_RATIO));
}

export function estimateMessageTokens(msg: ChatMessage): number {
  let total = estimateTokens(msg.content);
  if (msg.toolCallId) total += estimateTokens(msg.toolCallId);
  if (msg.toolCalls && msg.toolCalls.length > 0) {
    for (const tc of msg.toolCalls) {
      total += estimateTokens(tc.id);
      total += estimateTokens(tc.name);
      total += estimateTokens(tc.arguments);
    }
  }
  return total;
}

export function estimateMessagesTokens(messages: ChatMessage[]): number {
  return messages.reduce((sum, m) => sum + estimateMessageTokens(m), 0);
}
