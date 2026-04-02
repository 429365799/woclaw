import {
  loadConfig,
  defaultConfig,
  resolveProviderById,
  ensureWoclawTempDir,
  type WoclawConfig,
} from "../config/index.js";
import { createAgentStack, type AgentStack } from "../bootstrap/master-agent.js";
import { createChannelBridge } from "../channels/bridge.js";
import { setDispatchTracker, setDispatchConfig } from "../agent/tools/dispatch.js";
import { ChannelManager } from "../channels/manager.js";
import { WebChatChannel } from "../channels/webchat/channel.js";
import { TelegramChannel } from "../channels/telegram/channel.js";
import { testTelegramConnectivity } from "../channels/telegram/connectivity.js";
import { createLogger, type Logger } from "../logging/logger.js";
import { RuntimeTracker, withTracking } from "./tracker.js";
import { GatewayState } from "./state.js";
import { startControlPlane, type ControlPlaneServer } from "./control-plane.js";
import { getSocketPath, cleanupAllFiles } from "./daemon.js";

export interface GatewayHandle {
  state: GatewayState;
  shutdown: () => Promise<void>;
  logger: Logger;
  webChatPort?: number;
}

export interface StartGatewayOptions {
  overrides?: Partial<WoclawConfig>;
}

export async function startGateway(
  options?: StartGatewayOptions,
): Promise<GatewayHandle> {
  const config = await loadConfig(options?.overrides);
  await ensureWoclawTempDir();
  const logger = createLogger("gateway", { verbose: config.gateway.verbose });

  const ch = config.channels;
  const proxyUrl = config.network?.proxy || undefined;

  if (!ch.webchat.enabled && !ch.telegram.enabled) {
    throw new Error(
      "No channels enabled. Set channels.webchat.enabled and/or channels.telegram.enabled in ~/.woclaw/woclaw.json",
    );
  }

  if (ch.telegram.enabled && (!ch.telegram.botToken || ch.telegram.botToken.trim() === "")) {
    throw new Error(
      "channels.telegram.enabled is true but channels.telegram.botToken is missing in ~/.woclaw/woclaw.json",
    );
  }

  const connectivityResults: Array<Record<string, unknown>> = [];

  if (ch.webchat.enabled) {
    const result = {
      channel: "webchat",
      status: "ok",
      detail: "local server channel, connectivity checked at server bind phase",
    };
    connectivityResults.push(result);
    logger.info("channel connectivity ok", result);
  }

  let telegramConnectivityOk = false;
  if (ch.telegram.enabled) {
    try {
      const tg = await testTelegramConnectivity(ch.telegram, { proxy: proxyUrl });
      const result = {
        channel: "telegram",
        status: "ok",
        botId: tg.botId,
        username: tg.username,
      };
      connectivityResults.push(result);
      logger.info("channel connectivity ok", result);
      telegramConnectivityOk = true;
    } catch (e) {
      const result = {
        channel: "telegram",
        status: "degraded",
        error: (e as Error).message ?? String(e),
      };
      connectivityResults.push(result);
      logger.warn("telegram connectivity check failed, will still attempt to start channel", result);
      telegramConnectivityOk = true;
    }
  }

  logger.info("channel connectivity summary", { results: connectivityResults });

  const tracker = new RuntimeTracker();
  setDispatchTracker(tracker);

  const masterConfig = config.agents.master ?? config.agents.default;
  const providers =
    config.providers.length > 0 ? config.providers : defaultConfig.providers;
  const dispatchProvider = resolveProviderById(masterConfig.provider, providers);
  setDispatchConfig({ modelId: masterConfig.model, provider: dispatchProvider });

  let stack: AgentStack;
  try {
    stack = await createAgentStack(config);
  } catch (e) {
    throw new Error((e as Error).message);
  }

  const trackedAgent = withTracking(stack.agent, tracker);

  const bridge = createChannelBridge(trackedAgent, { tracker });
  const manager = new ChannelManager(bridge, { verbose: config.gateway.verbose });

  let webChat: WebChatChannel | undefined;
  if (ch.webchat.enabled) {
    webChat = new WebChatChannel({
      enabled: true,
      agent: trackedAgent,
      port: config.gateway.port,
      bind: config.gateway.bind,
      verbose: config.gateway.verbose,
    });
    manager.register(webChat);
  }

  if (ch.telegram.enabled && telegramConnectivityOk) {
    manager.register(
      new TelegramChannel({
        enabled: true,
        config: ch.telegram,
        verbose: config.gateway.verbose,
        proxy: proxyUrl,
      }),
    );
  }

  try {
    await manager.startAll();
  } catch (e) {
    await manager.stopAll();
    await stack.shutdown();
    throw new Error(`Failed to start channels: ${(e as Error).message ?? String(e)}`);
  }

  const startedAt = new Date();

  const state = new GatewayState({
    tracker,
    channelManager: manager,
    config,
    stack,
    startedAt,
  });

  let controlPlane: ControlPlaneServer | undefined;
  const shutdownGateway = async () => {
    controlPlane?.close();
    await manager.stopAll();
    await stack.shutdown();
  };

  controlPlane = await startControlPlane({
    socketPath: getSocketPath(),
    state,
    onShutdown: async () => {
      logger.info("shutdown requested", { source: "control-plane" });
      await shutdownGateway();
      cleanupAllFiles();
      process.exit(0);
    },
  });

  const host = config.gateway.bind === "loopback" ? "127.0.0.1" : "0.0.0.0";

  logger.info("gateway started", { channels: manager.listNames(), host });
  if (webChat?.listenPort !== undefined) {
    logger.info("webchat endpoints ready", {
      http: `http://${host}:${webChat.listenPort}/`,
      ws: `ws://${host}:${webChat.listenPort}/ws`,
    });
  }
  logger.info("model selected", { model: masterConfig.model });
  if (dispatchProvider) {
    logger.info("provider selected", { baseUrl: dispatchProvider.baseUrl, style: dispatchProvider.style });
  }

  const mcpNames = stack.mcpManager.getConnectedNames();
  if (mcpNames.length > 0) {
    logger.info("mcp connected", { servers: mcpNames });
  }

  if (config.gateway.verbose) logger.debug("verbose mode enabled");
  logger.info("control plane ready", { socket: getSocketPath() });

  return {
    state,
    logger,
    webChatPort: webChat?.listenPort,
    shutdown: async () => {
      await shutdownGateway();
      cleanupAllFiles();
    },
  };
}
