import { join } from "path";
import { randomUUID } from "crypto";
import { mkdir } from "fs/promises";
import type { ToolProvider, ToolEntry } from "../agent/tools/provider.js";
import type { ToolDefinition } from "../agent/models.js";
import type { McpClientManager, McpServerConfig } from "./client-manager.js";
import { getWoclawTempDir } from "../config/index.js";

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

      const parts: string[] = [];

      for (const block of content) {
        if (block.type === "text") {
          parts.push((block as { type: "text"; text: string }).text);
        } else if (block.type === "image") {
          const img = block as { type: "image"; data: string; mimeType: string };
          const saved = await this.saveImageToTemp(img.data, img.mimeType);
          if (saved) {
            parts.push(`![screenshot](/temp/${saved})`);
          }
        }
      }

      const output = parts.join("\n");

      if (result.isError) {
        return `Error: ${output}`;
      }

      return output || JSON.stringify(content);
    } catch (err) {
      return `Error calling MCP tool "${originalName}": ${(err as Error).message}`;
    }
  }

  private async saveImageToTemp(
    base64Data: string,
    mimeType: string,
  ): Promise<string | null> {
    const extMap: Record<string, string> = {
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/gif": ".gif",
      "image/webp": ".webp",
    };
    const ext = extMap[mimeType] ?? ".png";
    const filename = `screenshot-${randomUUID().slice(0, 8)}${ext}`;
    const tempDir = getWoclawTempDir();

    try {
      await mkdir(tempDir, { recursive: true });
      const filePath = join(tempDir, filename);
      const buffer = Buffer.from(base64Data, "base64");
      await Bun.write(filePath, buffer);
      return filename;
    } catch {
      return null;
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
