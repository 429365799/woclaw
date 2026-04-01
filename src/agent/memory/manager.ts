import type { ChatMessage, Session } from "../../gateway/session.js";
import type { ModelAdapter } from "../models.js";
import { createLogger } from "../../logging/logger.js";
import { segmentIntoBlocks } from "./blocks.js";
import { EmbeddingClient } from "./embeddings.js";
import {
  estimateMessagesTokens,
  estimateTokens,
} from "./tokens.js";
import { readSegment, writeSegment, getVectorDir } from "./storage.js";
import { SessionVectorStore } from "./vector-store.js";
import type {
  ExchangeBlock,
  MemoryConfig,
  MemoryState,
  MemorySummary,
} from "./types.js";

const logger = createLogger("memory-manager");

const DEFAULT_CONFIG: MemoryConfig = {
  enabled: true,
  tier1Budget: 40_000,
  tier2Budget: 8_000,
  tier3Budget: 3_000,
  defaultTopK: 3,
};

interface StructuredSummary {
  summary: string;
  tags: string[];
  files: string[];
}

export class MemoryManager {
  private readonly cfg: MemoryConfig;
  private readonly states = new Map<string, MemoryState>();
  private readonly embedder: EmbeddingClient | null;
  private readonly vectorStore: SessionVectorStore | null;

  constructor(config?: Partial<MemoryConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    if (this.cfg.embedding) {
      this.embedder = new EmbeddingClient(this.cfg.embedding);
      this.vectorStore = new SessionVectorStore(this.cfg.embedding.dimensions);
    } else {
      this.embedder = null;
      this.vectorStore = null;
    }
    logger.info("memory manager initialized", {
      enabled: this.cfg.enabled,
      tier1Budget: this.cfg.tier1Budget,
      tier2Budget: this.cfg.tier2Budget,
      tier3Budget: this.cfg.tier3Budget,
      embeddingConfigured: !!this.cfg.embedding,
    });
  }

  isEnabled(): boolean {
    return this.cfg.enabled;
  }

  private createState(): MemoryState {
    return {
      tier1: [],
      tier2: [],
      tier3: [],
      processedCount: 0,
      nextSegmentIndex: 0,
    };
  }

  private getState(sessionId: string): MemoryState {
    const existing = this.states.get(sessionId);
    if (existing) return existing;
    const created = this.createState();
    this.states.set(sessionId, created);
    return created;
  }

  private syncTier1WithHistory(state: MemoryState, history: ChatMessage[]): void {
    if (history.length < state.processedCount) {
      state.tier1 = [...history];
      state.tier2 = [];
      state.tier3 = [];
      state.processedCount = history.length;
      state.nextSegmentIndex = 0;
      return;
    }
    if (history.length === state.processedCount) return;
    const appended = history.slice(state.processedCount);
    state.tier1.push(...appended);
    state.processedCount = history.length;
  }

  private renderSummaryMessage(summary: MemorySummary): ChatMessage {
    const tagPrefix = summary.tags
      .filter((t) => t.trim().length > 0)
      .map((t) => `#${t.replace(/\s+/g, "-")}`)
      .join(" ");
    const title = tagPrefix
      ? `[记忆摘要 · ${tagPrefix} · segment ${summary.segmentIndex}]`
      : `[记忆摘要 · segment ${summary.segmentIndex}]`;
    return {
      role: "user",
      content: `${title}\n${summary.summary}`,
    };
  }

  private estimateSummariesTokens(summaries: MemorySummary[]): number {
    return summaries.reduce((sum, s) => {
      const tags = s.tags.join(" ");
      const files = s.files.join(" ");
      return (
        sum +
        estimateTokens(s.summary) +
        estimateTokens(tags) +
        estimateTokens(files) +
        estimateTokens(String(s.segmentIndex))
      );
    }, 0);
  }

  private async callAdapterOnce(
    adapter: ModelAdapter,
    prompt: string,
    signal?: AbortSignal,
  ): Promise<string | null> {
    let text = "";
    try {
      for await (const chunk of adapter.chat({
        messages: [
          { role: "system", content: "Return only JSON. No markdown fences." },
          { role: "user", content: prompt },
        ],
        signal,
      })) {
        if (chunk.type === "text") text += chunk.content;
      }
      return text.trim() || null;
    } catch (err) {
      logger.warn("summary adapter call failed", { message: (err as Error).message });
      return null;
    }
  }

  private parseStructuredSummary(raw: string | null): StructuredSummary | null {
    if (!raw) return null;
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonText = (fenced?.[1] ?? raw).trim();
    try {
      const parsed = JSON.parse(jsonText) as Partial<StructuredSummary>;
      if (typeof parsed.summary !== "string") return null;
      const tags = Array.isArray(parsed.tags)
        ? parsed.tags.filter((v): v is string => typeof v === "string")
        : [];
      const files = Array.isArray(parsed.files)
        ? parsed.files.filter((v): v is string => typeof v === "string")
        : [];
      return {
        summary: parsed.summary.trim(),
        tags,
        files,
      };
    } catch {
      return null;
    }
  }

  private fallbackSummary(block: ExchangeBlock): StructuredSummary {
    const assistant = block.messages
      .filter((m) => m.role === "assistant")
      .map((m) => m.content)
      .join("\n");
    const summary = assistant.slice(0, 200) || "历史对话压缩摘要";
    return { summary, tags: [], files: [] };
  }

  private async summarizeBlock(
    adapter: ModelAdapter,
    block: ExchangeBlock,
    signal?: AbortSignal,
  ): Promise<StructuredSummary> {
    const prompt =
      "将以下对话块压缩为 JSON: " +
      '{"summary":"...", "tags":["..."], "files":["..."]}. ' +
      "summary需包含关键操作、结果、决策；tags用短词；files写涉及的文件路径。对话块如下:\n\n" +
      block.messages.map((m) => `[${m.role}] ${m.content}`).join("\n\n");
    const parsed = this.parseStructuredSummary(await this.callAdapterOnce(adapter, prompt, signal));
    return parsed ?? this.fallbackSummary(block);
  }

  private async compressSummaryToTier3(
    adapter: ModelAdapter,
    summary: MemorySummary,
    signal?: AbortSignal,
  ): Promise<MemorySummary> {
    const prompt =
      "将以下摘要压缩为一到两句话，返回 JSON: " +
      '{"summary":"..."}。不要丢失关键结论。\n\n' +
      summary.summary;
    const raw = await this.callAdapterOnce(adapter, prompt, signal);
    let compact = summary.summary;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { summary?: string };
        if (typeof parsed.summary === "string" && parsed.summary.trim()) {
          compact = parsed.summary.trim();
        }
      } catch {
        compact = raw.slice(0, 200) || summary.summary;
      }
    }
    return {
      segmentIndex: summary.segmentIndex,
      summary: compact,
      tags: summary.tags,
      files: summary.files,
      tier: 3,
    };
  }

  private async upsertEmbedding(
    sessionId: string,
    summary: MemorySummary,
  ): Promise<void> {
    if (!this.embedder || !this.vectorStore) return;
    const vector = await this.embedder.generateEmbedding(summary.summary);
    if (!vector) return;
    await this.vectorStore.addOrUpdateSegment(
      sessionId,
      getVectorDir(sessionId),
      summary.segmentIndex,
      vector,
      {
        tags: summary.tags,
        files: summary.files,
        tier: summary.tier,
      },
    );
  }

  private async demoteTier1ToTier2(
    sessionId: string,
    state: MemoryState,
    adapter: ModelAdapter,
    signal?: AbortSignal,
  ): Promise<void> {
    const blocks = segmentIntoBlocks(state.tier1);
    const oldest = blocks[0];
    if (!oldest) return;
    const count = oldest.messages.length;
    state.tier1 = state.tier1.slice(count);

    const segmentIndex = state.nextSegmentIndex++;
    await writeSegment(sessionId, segmentIndex, oldest.messages);
    logger.info("segment written to disk", {
      sessionId,
      segmentIndex,
      messageCount: count,
      tokenEstimate: oldest.tokenEstimate,
    });
    const structured = await this.summarizeBlock(adapter, oldest, signal);
    const tier2: MemorySummary = {
      segmentIndex,
      summary: structured.summary,
      tags: structured.tags,
      files: structured.files,
      tier: 2,
    };
    state.tier2.push(tier2);
    await this.upsertEmbedding(sessionId, tier2);
  }

  private async demoteTier2ToTier3(
    sessionId: string,
    state: MemoryState,
    adapter: ModelAdapter,
    signal?: AbortSignal,
  ): Promise<void> {
    const oldest = state.tier2.shift();
    if (!oldest) return;
    const tier3 = await this.compressSummaryToTier3(adapter, oldest, signal);
    state.tier3.push(tier3);
    await this.upsertEmbedding(sessionId, tier3);
  }

  async checkAndCompress(
    session: Session,
    adapter: ModelAdapter,
    signal?: AbortSignal,
  ): Promise<void> {
    if (!this.cfg.enabled) return;
    const state = this.getState(session.id);
    this.syncTier1WithHistory(state, session.history);

    const tier1Tokens = estimateMessagesTokens(state.tier1);
    if (tier1Tokens > this.cfg.tier1Budget * 0.8) {
      logger.info("tier1 approaching budget", {
        sessionId: session.id,
        tier1Tokens,
        tier1Budget: this.cfg.tier1Budget,
        usage: `${Math.round((tier1Tokens / this.cfg.tier1Budget) * 100)}%`,
      });
    }

    let demotedCount = 0;
    while (estimateMessagesTokens(state.tier1) > this.cfg.tier1Budget) {
      await this.demoteTier1ToTier2(session.id, state, adapter, signal);
      demotedCount++;
      if (state.tier1.length === 0) break;
    }
    if (demotedCount > 0) {
      logger.info("tier1→tier2 demotion complete", {
        sessionId: session.id,
        blocksDemoted: demotedCount,
        tier1Remaining: estimateMessagesTokens(state.tier1),
        tier2Count: state.tier2.length,
        nextSegmentIndex: state.nextSegmentIndex,
      });
    }

    let tier2Demoted = 0;
    while (this.estimateSummariesTokens(state.tier2) > this.cfg.tier2Budget) {
      await this.demoteTier2ToTier3(session.id, state, adapter, signal);
      tier2Demoted++;
      if (state.tier2.length === 0) break;
    }
    if (tier2Demoted > 0) {
      logger.info("tier2→tier3 demotion complete", {
        sessionId: session.id,
        summariesDemoted: tier2Demoted,
        tier3Count: state.tier3.length,
      });
    }

    while (this.estimateSummariesTokens(state.tier3) > this.cfg.tier3Budget) {
      state.tier3.shift();
      if (state.tier3.length === 0) break;
    }
  }

  getContextHistory(session: Session): ChatMessage[] {
    if (!this.cfg.enabled) return session.history;
    const state = this.getState(session.id);
    this.syncTier1WithHistory(state, session.history);
    const messages: ChatMessage[] = [];
    for (const summary of state.tier3) {
      messages.push(this.renderSummaryMessage(summary));
    }
    for (const summary of state.tier2) {
      messages.push(this.renderSummaryMessage(summary));
    }
    messages.push(...state.tier1);
    return messages;
  }

  async recall(
    sessionId: string,
    query: string,
    topK?: number,
  ): Promise<string> {
    if (!this.cfg.enabled) return "Error: context compression disabled";
    const q = query.trim();
    if (!q) return "Error: query is required";

    if (!this.embedder || !this.vectorStore) {
      return "Error: 向量搜索不可用（未配置 embedding provider）";
    }

    const queryVector = await this.embedder.generateEmbedding(q);
    if (!queryVector) {
      return "Error: 向量搜索不可用（embedding 服务不可达）";
    }

    const k = Math.max(1, topK ?? this.cfg.defaultTopK);
    const hits = await this.vectorStore.search(
      sessionId,
      getVectorDir(sessionId),
      queryVector,
      k,
    );

    logger.info("recall search completed", {
      sessionId,
      query: q.slice(0, 80),
      topK: k,
      hitsFound: hits.length,
    });

    if (hits.length === 0) {
      return "尚无压缩记忆可供搜索";
    }

    const blocks: string[] = [];
    for (const hit of hits) {
      const segment = await readSegment(sessionId, hit.segmentIndex);
      if (!segment) continue;
      const content = segment
        .map((msg) => `[${msg.role}] ${msg.content}`)
        .join("\n\n");
      blocks.push(
        `## segment ${hit.segmentIndex} (distance=${hit.distance.toFixed(4)}, tier=${hit.tier})\n${content}`,
      );
    }

    if (blocks.length === 0) {
      return "向量检索命中但原文段不存在";
    }

    return blocks.join("\n\n---\n\n");
  }
}
