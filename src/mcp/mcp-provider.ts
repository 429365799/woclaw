import type { ToolProvider, ToolEntry } from "../agent/tools/provider.js";
import type { ToolDefinition } from "../agent/models.js";
import type { McpClientManager, McpServerConfig } from "./client-manager.js";

export class McpProvider implements ToolProvider {
  name: string;
  private tools: ToolEntry[] = [];

  constructor(
    private serverName: string,
    private config: McpServerConfig,
    private manager: McpClientManager,
  ) {
    this.name = `mcp-${serverName}`;
  }

  async init(): Promise<void> {
    if (this.config.transport === "http") {
      await this.manager.connectOneWithHttpFallback(
        this.serverName,
        this.config,
      );
    } else {
      await this.manager.connectAll({ [this.serverName]: this.config });
    }

    const conn = this.manager.getConnection(this.serverName);
    if (!conn) return;

    try {
      const allTools: Array<{
        inputSchema: { type: "object"; properties?: Record<string, object>; required?: string[] };
        name: string;
        description?: string;
      }> = [];

      let cursor: string | undefined;
      do {
        const result = await conn.client.listTools({ cursor });
        allTools.push(...result.tools);
        cursor = result.nextCursor;
      } while (cursor);

      for (const tool of allTools) {
        const prefixedName = `mcp_${this.serverName}_${tool.name}`;

        const definition: ToolDefinition = {
          type: "function",
          function: {
            name: prefixedName,
            description: tool.description ?? `MCP tool from ${this.serverName}`,
            parameters: tool.inputSchema as Record<string, unknown>,
          },
        };

        this.tools.push({
          definition,
          execute: (args) => this.executeTool(tool.name, args),
        });
      }
    } catch (err) {
      console.warn(
        `  MCP: failed to list tools from "${this.serverName}": ${(err as Error).message}`,
      );
    }
  }

  private async executeTool(
    originalName: string,
    args: Record<string, unknown>,
  ): Promise<string> {
    const conn = this.manager.getConnection(this.serverName);
    if (!conn) {
      return `Error: MCP server '${this.serverName}' is not connected`;
    }

    try {
      const result = await conn.client.callTool({
        name: originalName,
        arguments: args,
      });

      if ("toolResult" in result) {
        return JSON.stringify(result.toolResult);
      }

      const content = result.content;
      if (!content || !Array.isArray(content)) {
        return "";
      }

      const textParts = content
        .filter((c): c is { type: "text"; text: string } => c.type === "text")
        .map((c) => c.text);

      const output = textParts.join("\n");

      if (result.isError) {
        return `Error: ${output}`;
      }

      return output || JSON.stringify(content);
    } catch (err) {
      return `Error calling MCP tool "${originalName}": ${(err as Error).message}`;
    }
  }

  getTools(): ToolEntry[] {
    return this.tools;
  }

  async shutdown(): Promise<void> {
    const conn = this.manager.getConnection(this.serverName);
    if (conn) {
      try {
        await conn.client.close();
        conn.connected = false;
      } catch {
        // ignore close errors during shutdown
      }
    }
  }
}
