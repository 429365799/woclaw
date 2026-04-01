import type { ChatMessage } from "../../gateway/session.js";
import { estimateMessagesTokens } from "./tokens.js";
import type { ExchangeBlock } from "./types.js";

export function segmentIntoBlocks(history: ChatMessage[]): ExchangeBlock[] {
  if (history.length === 0) return [];
  const blocks: ExchangeBlock[] = [];

  let i = 0;
  while (i < history.length) {
    const start = i;
    i += 1;
    while (i < history.length && history[i].role !== "user") {
      i += 1;
    }
    const messages = history.slice(start, i);
    blocks.push({
      messages,
      tokenEstimate: estimateMessagesTokens(messages),
    });
  }
  return blocks;
}
