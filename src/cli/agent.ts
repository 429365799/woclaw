import type { Command } from "commander";
import { loadConfig } from "../config/index.js";
import { Methods } from "../gateway/protocol.js";

export function registerAgentCommand(program: Command): void {
  program
    .command("agent")
    .description("Send a message to the Agent via Gateway")
    .requiredOption("-m, --message <text>", "Message to send")
    .option("--url <url>", "Gateway WebSocket URL", "ws://127.0.0.1:10045/ws")
    .action(async (opts) => {
      const config = await loadConfig();
      const url = opts.url ?? `ws://127.0.0.1:${config.gateway.port}/ws`;

      const ws = new WebSocket(url);

      ws.addEventListener("error", () => {
        console.error(
          "Error: could not connect to Gateway. Is it running? (woclaw gateway)",
        );
        process.exit(1);
      });

      ws.addEventListener("open", () => {
        ws.send(
          JSON.stringify({
            method: Methods.CHAT_SEND,
            id: "cli-1",
            params: { message: opts.message },
          }),
        );
      });

      ws.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(String(event.data));

          if (data.method === Methods.CHAT_STREAM) {
            process.stdout.write(data.params?.delta ?? "");
          } else if (data.method === Methods.TOOL_CALL) {
            process.stdout.write(
              `\n[tool: ${data.params?.name}]\n`,
            );
          } else if (data.method === Methods.TOOL_RESULT) {
            const result = data.params?.result ?? "";
            const preview = typeof result === "string" ? result.slice(0, 200) : JSON.stringify(result).slice(0, 200);
            process.stdout.write(`[result: ${preview}]\n`);
          } else if (data.method === Methods.CHAT_DONE) {
            process.stdout.write("\n");
            ws.close();
            process.exit(0);
          } else if (data.error) {
            console.error(`\nError: ${data.error.message}`);
            ws.close();
            process.exit(1);
          }
        } catch {
          // ignore malformed messages
        }
      });
    });
}
