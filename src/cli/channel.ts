import type { Command } from "commander";
import { loadConfig } from "../config/index.js";
import { createLogger } from "../logging/logger.js";
import { testTelegramConnectivity } from "../channels/telegram/connectivity.js";

export function registerChannelCommand(program: Command): void {
  const channelCmd = program
    .command("channel")
    .description("Channel operations (connectivity checks, diagnostics)");

  channelCmd
    .command("test <name>")
    .description("Test channel connectivity")
    .option("--chat-id <id>", "Validate bot access to specific chat/channel id")
    .action(async (name: string, opts: { chatId?: string }) => {
      const logger = createLogger("channel-test");
      const target = name.toLowerCase();

      if (target !== "telegram") {
        logger.error(`unsupported channel "${name}". only "telegram" is available now.`);
        process.exit(1);
      }

      const config = await loadConfig();
      const telegramConfig = config.channels.telegram;

      if (!telegramConfig.enabled) {
        logger.warn("channels.telegram.enabled is false; testing anyway with current token config");
      }

      logger.info("testing telegram connectivity...");
      try {
        const result = await testTelegramConnectivity(telegramConfig, {
          chatId: opts.chatId,
          proxy: config.network?.proxy,
        });

        logger.info("telegram api reachable", {
          botId: result.botId,
          username: result.username,
          firstName: result.firstName,
        });

        if (opts.chatId) {
          logger.info("chat access validated", {
            chatId: opts.chatId,
            chatType: result.chatType,
            chatTitle: result.chatTitle,
          });
        } else {
          logger.info('tip: add --chat-id "<id>" to verify specific channel access');
        }
      } catch (err) {
        logger.error("telegram connectivity test failed", {
          error: (err as Error).message ?? String(err),
          chatId: opts.chatId,
        });
        process.exit(1);
      }
    });
}
