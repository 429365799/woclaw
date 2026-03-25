import type { RuntimeTracker, AgentRun } from "./tracker.js";
import type { Session } from "./session.js";
import { listSessions } from "./session.js";
import { listSubAgents } from "../agent/sub-agents/registry.js";
import type { ChannelManager } from "../channels/manager.js";
import type { WoclawConfig } from "../config/schema.js";
import type { AgentStack } from "../bootstrap/master-agent.js";

export interface GatewaySnapshot {
  process: {
    pid: number;
    uptimeSeconds: number;
    memoryMB: number;
  };
  config: {
    model: string;
    providerBaseUrl?: string;
    providerStyle?: string;
    port: number;
    bind: string;
  };
  channels: Array<{ name: string; status: string }>;
  sessions: {
    total: number;
    list: Array<{
      id: string;
      agentType?: string;
      messageCount: number;
      lastActive: string;
    }>;
  };
  agent: {
    toolCount: number;
    mcpServers: string[];
  };
  runs: {
    active: AgentRun[];
    recentHistory: AgentRun[];
  };
  subAgentTypes: Array<{ name: string; description: string }>;
}

export interface GatewayStateOptions {
  tracker: RuntimeTracker;
  channelManager: ChannelManager;
  config: WoclawConfig;
  stack: AgentStack;
  startedAt: Date;
}

export class GatewayState {
  private readonly tracker: RuntimeTracker;
  private readonly channelManager: ChannelManager;
  private readonly config: WoclawConfig;
  private readonly stack: AgentStack;
  private readonly startedAt: Date;

  constructor(options: GatewayStateOptions) {
    this.tracker = options.tracker;
    this.channelManager = options.channelManager;
    this.config = options.config;
    this.stack = options.stack;
    this.startedAt = options.startedAt;
  }

  snapshot(): GatewaySnapshot {
    const masterConfig =
      this.config.agents.master ?? this.config.agents.default;
    const sessions = listSessions();

    return {
      process: {
        pid: process.pid,
        uptimeSeconds: Math.floor(
          (Date.now() - this.startedAt.getTime()) / 1000,
        ),
        memoryMB: Math.round(getMemoryRssMB()),
      },
      config: {
        model: masterConfig?.model ?? "unknown",
        port: this.config.gateway.port,
        bind: this.config.gateway.bind,
      },
      channels: this.channelManager.listNames().map((name) => ({
        name,
        status: "running",
      })),
      sessions: {
        total: sessions.length,
        list: sessions.map(sessionToInfo),
      },
      agent: {
        toolCount: this.stack.registry.definitions.length,
        mcpServers: this.stack.mcpManager.getConnectedNames(),
      },
      runs: {
        active: this.tracker.getActiveRuns(),
        recentHistory: this.tracker.getRecentRuns(),
      },
      subAgentTypes: listSubAgents().map((sa) => ({
        name: sa.name,
        description: sa.description,
      })),
    };
  }
}

function getMemoryRssMB(): number {
  try {
    const usage = process.memoryUsage();
    return usage.rss / 1024 / 1024;
  } catch {
    return 0;
  }
}

function sessionToInfo(session: Session) {
  const lastMsg = session.history[session.history.length - 1];
  return {
    id: session.id,
    agentType: session.agentType,
    messageCount: session.history.length,
    lastActive: lastMsg
      ? new Date().toISOString()
      : session.createdAt.toISOString(),
  };
}
