import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { createLogger } from "../logging/logger.js";

export interface StdioMcpServerConfig {
  transport: "stdio";
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export interface HttpMcpServerConfig {
  transport: "http";
  url: string;
}

export type McpServerConfig = StdioMcpServerConfig | HttpMcpServerConfig;

export interface McpConnection {
  client: Client;
  transport: Transport;
  connected: boolean;
}

export class McpClientManager {
  private connections = new Map<string, McpConnection>();
  private readonly logger = createLogger("mcp");

  async connectAll(
    servers: Record<string, McpServerConfig>,
  ): Promise<void> {
    const entries = Object.entries(servers);
    if (entries.length === 0) return;

    await Promise.all(
      entries.map(([name, config]) => this.connectOne(name, config)),
    );
  }

  private async connectOne(
    name: string,
    config: McpServerConfig,
  ): Promise<void> {
    try {
      const transport = this.createTransport(name, config);
      const client = new Client(
        { name: `woclaw-${name}`, version: "0.1.0" },
      );

      await client.connect(transport);

      this.connections.set(name, { client, transport, connected: true });
      this.logger.info("connected", { server: name });
    } catch (err) {
      this.logger.warn("connect failed", {
        server: name,
        error: (err as Error).message,
      });
    }
  }

  private createTransport(
    _name: string,
    config: McpServerConfig,
  ): Transport {
    if (config.transport === "stdio") {
      return new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: config.env
          ? { ...process.env as Record<string, string>, ...config.env }
          : undefined,
        stderr: "pipe",
      });
    }

    // HTTP: try StreamableHTTP first, constructor doesn't connect yet
    // Actual fallback to SSE happens in connectOne if StreamableHTTP fails
    return new StreamableHTTPClientTransport(new URL(config.url));
  }

  async connectOneWithHttpFallback(
    name: string,
    config: HttpMcpServerConfig,
  ): Promise<void> {
    const url = new URL(config.url);

    try {
      const transport = new StreamableHTTPClientTransport(url);
      const client = new Client(
        { name: `woclaw-${name}`, version: "0.1.0" },
      );
      await client.connect(transport);
      this.connections.set(name, { client, transport, connected: true });
      this.logger.info("connected", {
        server: name,
        transport: "streamable-http",
      });
      return;
    } catch {
      // Fall back to SSE
    }

    try {
      const transport = new SSEClientTransport(url);
      const client = new Client(
        { name: `woclaw-${name}`, version: "0.1.0" },
      );
      await client.connect(transport);
      this.connections.set(name, { client, transport, connected: true });
      this.logger.info("connected", { server: name, transport: "sse" });
    } catch (err) {
      this.logger.warn("connect failed", {
        server: name,
        error: (err as Error).message,
      });
    }
  }

  async disconnectAll(): Promise<void> {
    const CLOSE_TIMEOUT = 5_000;

    await Promise.all(
      [...this.connections.entries()].map(async ([name, conn]) => {
        try {
          await Promise.race([
            conn.client.close(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("close timeout")), CLOSE_TIMEOUT),
            ),
          ]);
        } catch (err) {
          this.logger.warn("forced close", {
            server: name,
            error: (err as Error).message,
          });
        }
        conn.connected = false;
      }),
    );

    this.connections.clear();
  }

  getConnection(name: string): McpConnection | undefined {
    const conn = this.connections.get(name);
    if (conn && conn.connected) return conn;
    return undefined;
  }

  getConnectedNames(): string[] {
    return [...this.connections.entries()]
      .filter(([, conn]) => conn.connected)
      .map(([name]) => name);
  }

  getInstructions(): Array<{ serverName: string; instructions: string }> {
    const result: Array<{ serverName: string; instructions: string }> = [];
    for (const [name, conn] of this.connections) {
      if (!conn.connected) continue;
      const instructions = conn.client.getInstructions();
      if (instructions) {
        result.push({ serverName: name, instructions });
      }
    }
    return result;
  }
}
