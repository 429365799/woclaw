import type { ChatMessage } from "../../gateway/session.js";
import type { EmbeddingHttpConfig } from "../../config/index.js";

export interface ExchangeBlock {
  messages: ChatMessage[];
  tokenEstimate: number;
}

export interface MemorySummary {
  segmentIndex: number;
  summary: string;
  tags: string[];
  files: string[];
  tier: 2 | 3;
}

export interface MemoryState {
  tier1: ChatMessage[];
  tier2: MemorySummary[];
  tier3: MemorySummary[];
  processedCount: number;
  nextSegmentIndex: number;
}

export interface MemoryBudgets {
  tier1Budget: number;
  tier2Budget: number;
  tier3Budget: number;
}

export interface MemoryConfig extends MemoryBudgets {
  enabled: boolean;
  embedding?: EmbeddingHttpConfig;
  defaultTopK: number;
}

export interface SearchHit {
  segmentIndex: number;
  distance: number;
  tags: string[];
  files: string[];
  tier: 2 | 3;
}
