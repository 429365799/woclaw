import { Bot } from "grammy";
import type { TelegramChannelConfig } from "../../config/schema.js";
import { resolveSecret } from "../../config/index.js";

export interface TelegramConnectivityResult {
  botId: number;
  username?: string;
  firstName: string;
  chatTitle?: string;
  chatType?: string;
}

function describeUnknownError(err: unknown): string {
  const e = err as {
    message?: string;
    code?: string;
    cause?: { code?: string; message?: string };
  };
  const parts = [
    e?.message,
    e?.code,
    e?.cause?.code,
    e?.cause?.message,
  ].filter((x): x is string => Boolean(x && x.trim()));
  return parts.length > 0 ? parts.join(" | ") : String(err);
}

function normalizeProxyEnvFromAllProxy(): {
  applied: boolean;
  source?: string;
} {
  const allProxy = process.env.all_proxy ?? process.env.ALL_PROXY;
  if (!allProxy || allProxy.trim() === "") {
    return { applied: false };
  }

  let applied = false;
  if (!process.env.HTTPS_PROXY && !process.env.https_proxy) {
    process.env.HTTPS_PROXY = allProxy;
    process.env.https_proxy = allProxy;
    applied = true;
  }

  if (!process.env.HTTP_PROXY && !process.env.http_proxy) {
    process.env.HTTP_PROXY = allProxy;
    process.env.http_proxy = allProxy;
    applied = true;
  }

  return { applied, source: allProxy };
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(message)), ms),
    ),
  ]);
}

function resolveProxyUrl(explicit?: string): string | undefined {
  if (explicit) return explicit;
  normalizeProxyEnvFromAllProxy();
  return (
    process.env.HTTPS_PROXY || process.env.https_proxy ||
    process.env.all_proxy || process.env.ALL_PROXY ||
    undefined
  );
}

export async function testTelegramConnectivity(
  config: TelegramChannelConfig,
  opts?: { chatId?: string; proxy?: string },
): Promise<TelegramConnectivityResult> {
  const rawToken = config.botToken;
  if (!rawToken || rawToken.trim() === "") {
    throw new Error("channels.telegram.botToken is missing");
  }

  const token = resolveSecret(rawToken);

  const proxyUrl = resolveProxyUrl(opts?.proxy);
  const insecureTls = config.insecureSkipTlsVerify;

  const bunFetchOpts: Record<string, unknown> = {};
  if (proxyUrl) bunFetchOpts.proxy = proxyUrl;
  if (insecureTls) bunFetchOpts.tls = { rejectUnauthorized: false };

  const bot = new Bot(token, {
    client: {
      sensitiveLogs: false,
      baseFetchConfig: bunFetchOpts as Parameters<typeof globalThis.fetch>[1],
    },
  });

  const TIMEOUT = 15_000;

  let me: Awaited<ReturnType<typeof bot.api.getMe>>;
  try {
    me = await withTimeout(
      bot.api.getMe(),
      TIMEOUT,
      "Telegram getMe timed out",
    );
  } catch (err) {
    throw new Error(`Telegram connectivity failed: ${describeUnknownError(err)}`);
  }

  const result: TelegramConnectivityResult = {
    botId: me.id,
    username: me.username,
    firstName: me.first_name,
  };

  if (opts?.chatId) {
    const chat = await bot.api.getChat(opts.chatId);
    result.chatTitle = "title" in chat ? chat.title : undefined;
    result.chatType = chat.type;
  }

  return result;
}
