import { Bot, type Context } from "grammy";
import type { TelegramChannelConfig } from "../../config/schema.js";
import { resolveSecret } from "../../config/index.js";
import type { Channel, ChannelBridge } from "../channel.js";
import { splitTelegramChunks } from "./chunks.js";
import { createLogger, type Logger } from "../../logging/logger.js";

export function telegramCompositeKey(chatId: number): string {
  return `telegram:${chatId}`;
}

function isAccessAllowed(
  userId: number | undefined,
  chatId: number,
  cfg: TelegramChannelConfig,
): boolean {
  const hasUsers = cfg.allowedUserIds.length > 0;
  const hasChats = cfg.allowedChatIds.length > 0;
  if (!hasUsers && !hasChats) return true;
  if (hasUsers && (userId === undefined || !cfg.allowedUserIds.includes(userId))) {
    return false;
  }
  if (hasChats && !cfg.allowedChatIds.includes(chatId)) {
    return false;
  }
  return true;
}

export class TelegramChannel implements Channel {
  readonly name = "telegram";
  private bot: Bot | undefined;
  private active = false;
  private readonly logger: Logger;

  constructor(
    private readonly opts: {
      enabled: boolean;
      config: TelegramChannelConfig;
      verbose: boolean;
      proxy?: string;
    },
  ) {
    this.logger = createLogger("telegram", { verbose: this.opts.verbose });
  }

  async start(bridge: ChannelBridge): Promise<void> {
    if (!this.opts.enabled) return;

    const rawToken = this.opts.config.botToken;
    if (!rawToken || rawToken.trim() === "") {
      throw new Error(
        "Telegram channel enabled but channels.telegram.botToken is missing",
      );
    }

    const token = resolveSecret(rawToken);
    const insecureTls = this.opts.config.insecureSkipTlsVerify;
    if (insecureTls) {
      this.logger.warn("telegram TLS verification is disabled (insecure mode)");
    }

    const proxyUrl =
      this.opts.proxy ||
      process.env.HTTPS_PROXY || process.env.https_proxy ||
      process.env.all_proxy || process.env.ALL_PROXY ||
      undefined;

    const bunFetchOpts: Record<string, unknown> = {};
    if (proxyUrl) {
      bunFetchOpts.proxy = proxyUrl;
      this.logger.info("using proxy for telegram api", { proxy: proxyUrl });
    }
    if (insecureTls) {
      bunFetchOpts.tls = { rejectUnauthorized: false };
    }

    const hasFetchOpts = Object.keys(bunFetchOpts).length > 0;

    const bot = new Bot(token, {
      client: {
        sensitiveLogs: false,
        baseFetchConfig: hasFetchOpts
          ? (bunFetchOpts as Omit<
              NonNullable<Parameters<typeof fetch>[1]>,
              "method" | "headers" | "body"
            >)
          : undefined,
      },
    });
    this.bot = bot;
    this.active = true;

    // Claim exclusive polling: drop any pending getUpdates session from a
    // previous process that didn't shut down cleanly (prevents 409 Conflict).
    try {
      await bot.api.deleteWebhook({ drop_pending_updates: true });
      this.logger.info("telegram session claimed (previous polling cleared)");
    } catch (e) {
      this.logger.warn("failed to clear previous polling session", {
        error: (e as Error).message,
      });
    }

    this.logger.info("telegram bot initialized");

    const cfg = this.opts.config;

    bot.catch((err) => {
      this.logger.error("bot middleware error", {
        error: String(err),
      });
    });

    bot.command("start", async (ctx) => {
      await ctx.reply(
        "Woclaw 已连接。直接发消息对话；/reset 可清空本会话历史。",
      );
    });

    bot.command("reset", async (ctx) => {
      const chat = ctx.chat;
      if (!chat) return;
      bridge.resetSession(telegramCompositeKey(chat.id));
      await ctx.reply("已重置本会话。");
    });

    bot.on("message:text", async (ctx) => {
      try {
        await this.handleMessage(ctx, cfg, bridge);
      } catch (err) {
        this.logger.error("unhandled message handler error", {
          error: (err as Error).message ?? String(err),
        });
      }
    });

    bot.on("channel_post:text", async (ctx) => {
      try {
        await this.handleChannelPost(ctx, bridge);
      } catch (err) {
        this.logger.error("unhandled channel post handler error", {
          error: (err as Error).message ?? String(err),
        });
      }
    });

    this.startPollingWithRetry(bot);
    this.logger.info("telegram long polling started");
  }

  private async handleMessage(
    ctx: Context & { chat: NonNullable<Context["chat"]>; from: Context["from"] },
    cfg: TelegramChannelConfig,
    bridge: ChannelBridge,
  ): Promise<void> {
    const chat = ctx.chat;
    const from = ctx.from;

    if (!isAccessAllowed(from?.id, chat.id, cfg)) {
      this.logger.warn("message denied by allowlist", {
        userId: from?.id,
        chatId: chat.id,
      });
      return;
    }

    let text = ctx.message?.text?.trim() ?? "";
    if (text.startsWith("/")) return;

    this.logger.info("telegram message received", {
      chatId: chat.id,
      userId: from?.id,
      text,
    });

    const botUsername = ctx.me.username;
    if (botUsername) {
      text = text.replace(new RegExp(`@${botUsername}\\b`, "gi"), "").trim();
    }
    if (text.length === 0) return;

    const key = telegramCompositeKey(chat.id);
    const typingMs = 4000;
    const sendTyping = () =>
      ctx.api.sendChatAction(chat.id, "typing").catch(() => {});
    const typingTimer = setInterval(sendTyping, typingMs);
    sendTyping();

    try {
      let fullText = "";
      for await (const chunk of bridge.chat(key, text)) {
        if (chunk.type === "text") {
          fullText += chunk.content;
        }
      }
      const trimmed = fullText.trim();
      if (trimmed.length === 0) {
        await ctx.reply("（无文本回复）");
      } else {
        const parts = splitTelegramChunks(fullText, 4096);
        for (const part of parts) {
          await ctx.reply(part);
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        await ctx.reply("已中止。").catch(() => {});
      } else {
        this.logger.error("chat handling failed", {
          chatId: chat.id,
          error: (err as Error).message ?? String(err),
        });
        await ctx.reply(`错误: ${(err as Error).message ?? String(err)}`).catch(() => {});
      }
    } finally {
      clearInterval(typingTimer);
    }
  }

  private async handleChannelPost(ctx: Context, bridge: ChannelBridge): Promise<void> {
    const chat = ctx.chat;
    if (!chat) return;
    const text = (ctx.channelPost as { text?: string })?.text?.trim() ?? "";
    if (text.startsWith("/")) return;

    const key = telegramCompositeKey(chat.id);
    let fullText = "";
    for await (const chunk of bridge.chat(key, text)) {
      if (chunk.type === "text") {
        fullText += chunk.content;
      }
    }
    const trimmed = fullText.trim();
    if (trimmed.length === 0) return;
    const parts = splitTelegramChunks(fullText, 4096);
    for (const part of parts) {
      await ctx.api.sendMessage(chat.id, part);
    }
  }

  private startPollingWithRetry(bot: Bot, attempt = 0): void {
    const MAX_RETRIES = 3;
    const BACKOFF_MS = [2000, 5000, 10000];

    void bot.start({
      onStart: (botInfo) => {
        this.logger.info("telegram polling started with bot identity", {
          id: botInfo.id,
          username: botInfo.username,
        });
      },
    }).catch((err) => {
      if (!this.active) return;

      const msg = (err as Error).message ?? String(err);
      const is409 = msg.includes("409") || msg.includes("Conflict");

      if (is409 && attempt < MAX_RETRIES) {
        const delay = BACKOFF_MS[attempt] ?? 10000;
        this.logger.warn(
          `polling 409 conflict, retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`,
        );
        setTimeout(() => {
          if (!this.active) return;
          void bot.api.deleteWebhook({ drop_pending_updates: true }).catch(() => {});
          this.startPollingWithRetry(bot, attempt + 1);
        }, delay);
      } else {
        this.logger.error("polling stopped unexpectedly", { error: msg });
      }
    });
  }

  async stop(): Promise<void> {
    this.active = false;
    if (this.bot) {
      this.logger.info("stopping telegram bot");
      const STOP_TIMEOUT = 5000;
      try {
        await Promise.race([
          this.bot.stop(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("bot.stop() timed out")), STOP_TIMEOUT),
          ),
        ]);
      } catch (e) {
        this.logger.warn("telegram bot stop issue", {
          error: (e as Error).message,
        });
      }
      this.bot = undefined;
      this.logger.info("telegram bot stopped");
    }
  }
}
