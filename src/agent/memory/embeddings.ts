import { createLogger } from "../../logging/logger.js";
import type { EmbeddingHttpConfig } from "../../config/index.js";

const logger = createLogger("memory-embeddings");

interface OpenAIEmbeddingResponse {
  data?: Array<{ embedding: number[]; index: number }>;
}

export class EmbeddingClient {
  constructor(private readonly config: EmbeddingHttpConfig) {}

  async generateEmbedding(text: string): Promise<number[] | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (this.config.apiKey) {
        headers["Authorization"] = `Bearer ${this.config.apiKey}`;
      }

      const response = await fetch(
        `${this.config.baseUrl}/v1/embeddings`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: this.config.model,
            input: text,
            dimensions: this.config.dimensions,
          }),
        },
      );

      if (!response.ok) {
        logger.warn("embedding request failed", {
          status: response.status,
          url: this.config.baseUrl,
        });
        return null;
      }

      const body = (await response.json()) as OpenAIEmbeddingResponse;
      if (Array.isArray(body.data) && body.data.length > 0) {
        return body.data[0].embedding;
      }
      logger.warn("embedding response malformed");
      return null;
    } catch (err) {
      logger.warn("embedding request failed", {
        message: (err as Error).message,
        url: this.config.baseUrl,
      });
      return null;
    }
  }
}
