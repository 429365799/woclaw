import type { ServerWebSocket } from "bun";
import { join } from "path";
import { parseWsMessage } from "../../gateway/protocol.js";
import type { ClientData } from "../../gateway/router.js";
import { createLogger } from "../../logging/logger.js";

export interface WebChatHandlerOptions {
  verbose: boolean;
  handleMessage: (
    ws: ServerWebSocket<ClientData>,
    msg: import("../../gateway/protocol.js").WsMessage,
  ) => Promise<void>;
}

const webchatPath = join(import.meta.dir, "index.html");

export async function serveWebChat(): Promise<Response> {
  const file = Bun.file(webchatPath);
  if (await file.exists()) {
    return new Response(file, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  return new Response(
    "<h1>Woclaw Gateway</h1><p>WebChat not found.</p>",
    { headers: { "content-type": "text/html" } },
  );
}

export function createWebSocketHandler(opts: WebChatHandlerOptions) {
  const logger = createLogger("webchat", { verbose: opts.verbose });

  return {
    open(ws: ServerWebSocket<ClientData>) {
      if (opts.verbose) {
        logger.debug("client connected", { clientId: ws.data.id });
      }
    },

    async message(ws: ServerWebSocket<ClientData>, raw: string | Buffer) {
      const text =
        typeof raw === "string" ? raw : new TextDecoder().decode(raw);
      const msg = parseWsMessage(text);

      if (!msg) {
        ws.send(
          JSON.stringify({
            error: {
              code: "invalid_message",
              message: "Could not parse message",
            },
          }),
        );
        return;
      }

      if (opts.verbose) {
        logger.debug("message received", {
          clientId: ws.data.id,
          method: msg.method,
        });
      }

      await opts.handleMessage(ws, msg);
    },

    close(ws: ServerWebSocket<ClientData>) {
      if (opts.verbose) {
        logger.debug("client disconnected", { clientId: ws.data.id });
      }
    },
  };
}
