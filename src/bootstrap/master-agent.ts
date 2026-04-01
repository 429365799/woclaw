import {
  defaultConfig,
  resolveProviderById,
  resolveEmbeddingForHttp,
  resolveEmbeddingRefFromConfig,
  resolveMemoryFileFromConfig,
  type WoclawConfig,
} from "../config/index.js";
import { createAgentRuntime, type AgentRuntime } from "../agent/runtime.js";
import { createToolRegistry, type ToolRegistry } from "../agent/tools/index.js";
import { BuiltinProvider } from "../agent/tools/builtin-provider.js";
import { McpClientManager, McpProvider } from "../mcp/index.js";
import type { McpServerConfig } from "../mcp/index.js";
import type { ToolProvider } from "../agent/tools/provider.js";

export interface AgentStack {
  agent: AgentRuntime;
  registry: ToolRegistry;
  mcpManager: McpClientManager;
  shutdown(): Promise<void>;
}

export async function createAgentStack(config: WoclawConfig): Promise<AgentStack> {
  const providers =
    config.providers.length > 0 ? config.providers : defaultConfig.providers;

  if (providers.length === 0) {
    throw new Error(
      "No provider configured. Add at least one entry to providers in ~/.woclaw/woclaw.json",
    );
  }

  const masterConfig = config.agents.master ?? config.agents.default;
  const provider = resolveProviderById(masterConfig.provider, providers);

  const toolProviders: ToolProvider[] = [
    new BuiltinProvider({ mode: "master" }),
  ];

  const mcpManager = new McpClientManager();
  const mcpServers = config.mcpServers as Record<string, McpServerConfig>;
  if (mcpServers && Object.keys(mcpServers).length > 0) {
    for (const [name, serverConfig] of Object.entries(mcpServers)) {
      toolProviders.push(new McpProvider(name, serverConfig, mcpManager));
    }
  }

  const registry = await createToolRegistry(toolProviders);
  const mcpInstructions = mcpManager.getInstructions();

  const embeddingRef = resolveEmbeddingRefFromConfig(config);
  const resolvedEmbedding = embeddingRef
    ? resolveEmbeddingForHttp(embeddingRef, providers)
    : undefined;

  const memoryFile = resolveMemoryFileFromConfig(config);
  const memoryOpts = {
    ...memoryFile,
    ...(resolvedEmbedding ? { embedding: resolvedEmbedding } : {}),
  };

  const agent = await createAgentRuntime(masterConfig.model, provider, {
    mode: "master",
    tools: registry,
    mcpInstructions: mcpInstructions.length > 0 ? mcpInstructions : undefined,
    memory: memoryOpts,
  });

  return {
    agent,
    registry,
    mcpManager,
    async shutdown() {
      await registry.shutdown();
    },
  };
}
