import type { ToolDefinition } from "../models.js";

export const recallMemoryToolDef: ToolDefinition = {
  type: "function",
  function: {
    name: "recall_memory",
    description:
      "语义回溯压缩记忆原文。对于带有 [记忆摘要] 标记的历史，当你需要精确细节时，用自然语言描述想查找的内容。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "要回忆的内容描述，例如：appendHistory 函数的签名",
        },
        topK: {
          type: "number",
          description: "返回最相似的段数量，默认 3",
        },
      },
      required: ["query"],
    },
  },
};

export function createRecallMemoryExecutor(
  recall: (sessionId: string, query: string, topK?: number) => Promise<string>,
): (args: Record<string, unknown>) => Promise<string> {
  return async (args: Record<string, unknown>): Promise<string> => {
    const query = typeof args.query === "string" ? args.query : "";
    const topK = typeof args.topK === "number" ? args.topK : undefined;
    const sessionId = typeof args.sessionId === "string" ? args.sessionId : "";
    if (!sessionId) return "Error: sessionId missing";
    return recall(sessionId, query, topK);
  };
}
