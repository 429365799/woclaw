import { randomUUID } from "crypto";
import type { AgentRuntime } from "../../agent/runtime.js";
import { createRouter, type ClientData } from "../../gateway/router.js";
import { createWebSocketHandler, serveWebChat } from "./handler.js";
import { handleSkillsHttp } from "./skills-http.js";
import { handleSoulHttp } from "./soul-http.js";
import { handleTempFileHttp } from "./temp-http.js";
import type { Channel, ChannelBridge } from "../channel.js";

export class WebChatChannel implements Channel {
  readonly name = "webchat";
  private server: Bun.Server<ClientData> | null = null;

  constructor(
    private readonly opts: {
      enabled: boolean;
      agent: AgentRuntime;
      port: number;
      bind: "loopback" | "all";
      verbose: boolean;
    },
  ) {}

  get listenPort(): number | undefined {
    return this.server?.port;
  }

  async start(_bridge: ChannelBridge): Promise<void> {
    if (!this.opts.enabled) return;

    const router = createRouter(this.opts.agent);
    const wsHandler = createWebSocketHandler({
      verbose: this.opts.verbose,
      handleMessage: router.handleMessage,
    });

    this.server = Bun.serve<ClientData>({
      port: this.opts.port,
      hostname: this.opts.bind === "loopback" ? "127.0.0.1" : "0.0.0.0",

      async fetch(req, server) {
        const url = new URL(req.url);

        if (url.pathname === "/ws") {
          const upgraded = server.upgrade(req, {
            data: { id: randomUUID() },
          });
          if (upgraded) return undefined;
          return new Response("WebSocket upgrade failed", { status: 400 });
        }

        if (url.pathname === "/" || url.pathname === "/index.html") {
          return serveWebChat();
        }

        const tempRes = handleTempFileHttp(req);
        if (tempRes) return tempRes;

        const skillsRes = await handleSkillsHttp(req);
        if (skillsRes) return skillsRes;

        const soulRes = await handleSoulHttp(req);
        if (soulRes) return soulRes;

        return new Response("Not Found", { status: 404 });
      },

      websocket: wsHandler,
    });
  }

  async stop(): Promise<void> {
    this.server?.stop();
    this.server = null;
  }
}
