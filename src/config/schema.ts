import { z } from "zod";

const providerStyleSchema = z.enum(["openai", "anthropic"]);

export const providerConfigSchema = z.object({
  id: z.string().optional(),
  baseUrl: z.string().url(),
  apiKey: z.string().min(1),
  style: providerStyleSchema,
});

export type ProviderConfig = z.infer<typeof providerConfigSchema>;

const agentRoleSchema = z.object({
  model: z.string(),
  provider: z.string().optional(),
});

export type AgentRoleConfig = z.infer<typeof agentRoleSchema>;

const webchatChannelSchema = z.object({
  enabled: z.boolean().default(true),
});

const telegramChannelSchema = z.object({
  enabled: z.boolean().default(false),
  botToken: z.string().min(1).optional(),
  allowedUserIds: z.array(z.number()).default([]),
  allowedChatIds: z.array(z.number()).default([]),
  insecureSkipTlsVerify: z.boolean().default(false),
});

export type WebchatChannelConfig = z.infer<typeof webchatChannelSchema>;
export type TelegramChannelConfig = z.infer<typeof telegramChannelSchema>;

const channelsSchema = z.object({
  webchat: webchatChannelSchema.default({ enabled: true }),
  telegram: telegramChannelSchema.default({
    enabled: false,
    allowedUserIds: [],
    allowedChatIds: [],
    insecureSkipTlsVerify: false,
  }),
});

export type ChannelsConfig = z.infer<typeof channelsSchema>;

/** File-level embedding ref: reuses providers[].id for baseUrl + apiKey */
export const embeddingRefSchema = z.object({
  provider: z.string().optional(),
  model: z.string(),
  dimensions: z.number().int().positive().default(1024),
});

export type EmbeddingRef = z.infer<typeof embeddingRefSchema>;

/** Resolved values for POST /v1/embeddings (from provider + embedding ref) */
export interface EmbeddingHttpConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  dimensions: number;
}

export const memoryConfigSchema = z.object({
  enabled: z.boolean().default(true),
  tier1Budget: z.number().int().positive().default(40_000),
  tier2Budget: z.number().int().positive().default(8_000),
  tier3Budget: z.number().int().positive().default(3_000),
});

export type MemoryConfigFile = z.infer<typeof memoryConfigSchema>;

/** 与 woclaw.config.template.json 一致：embedding + memory 放在同一分组下 */
export const contextCompressionSchema = z
  .object({
    embedding: embeddingRefSchema.optional(),
    memory: memoryConfigSchema.partial().optional(),
  })
  .optional();

export type ContextCompressionConfig = z.infer<typeof contextCompressionSchema>;

const networkSchema = z.object({
  proxy: z.string().url().optional(),
});

export type NetworkConfig = z.infer<typeof networkSchema>;

export const configSchema = z.object({
  agent: z
    .object({
      model: z.string().default("gpt-4o"),
    })
    .default({}),
  agents: z
    .record(z.string(), agentRoleSchema)
    .default({
      master: { model: "gpt-4o" },
      default: { model: "gpt-4o" },
    }),
  providers: z
    .array(providerConfigSchema)
    .default([]),
  gateway: z
    .object({
      port: z.number().int().min(1).max(65535).default(10045),
      bind: z.enum(["loopback", "all"]).default("loopback"),
      verbose: z.boolean().default(false),
    })
    .default({}),
  workspace: z
    .object({
      path: z.string().optional(),
    })
    .default({}),
  mcpServers: z
    .record(
      z.string(),
      z.discriminatedUnion("transport", [
        z.object({
          transport: z.literal("stdio"),
          command: z.string(),
          args: z.array(z.string()).default([]),
          env: z.record(z.string(), z.string()).optional(),
        }),
        z.object({
          transport: z.literal("http"),
          url: z.string().url(),
        }),
      ]),
    )
    .default({}),
  /** 可选。若与 contextCompression 同时存在，本字段优先（便于覆盖） */
  embedding: embeddingRefSchema.optional(),
  memory: memoryConfigSchema.default({}),
  contextCompression: contextCompressionSchema,
  network: networkSchema.default({}),
  channels: channelsSchema.default({
    webchat: { enabled: true },
    telegram: {
      enabled: false,
      allowedUserIds: [],
      allowedChatIds: [],
      insecureSkipTlsVerify: false,
    },
  }),
});

export type WoclawConfig = z.infer<typeof configSchema>;
