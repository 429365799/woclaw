import type { Channel, ChannelBridge } from "./channel.js";
import { createLogger, type Logger } from "../logging/logger.js";

export class ChannelManager {
  private readonly channels: Channel[] = [];
  private readonly logger: Logger;

  constructor(
    private readonly bridge: ChannelBridge,
    opts?: { verbose?: boolean },
  ) {
    this.logger = createLogger("channels", { verbose: opts?.verbose });
  }

  register(channel: Channel): void {
    this.channels.push(channel);
    this.logger.debug("registered channel", { channel: channel.name });
  }

  async startAll(): Promise<void> {
    for (const ch of this.channels) {
      try {
        this.logger.info("starting channel", { channel: ch.name });
        await ch.start(this.bridge);
        this.logger.info("channel started", { channel: ch.name });
      } catch (err) {
        this.logger.error("channel start failed", {
          channel: ch.name,
          error: (err as Error).message ?? String(err),
        });
      }
    }
  }

  async stopAll(): Promise<void> {
    for (const ch of [...this.channels].reverse()) {
      try {
        this.logger.info("stopping channel", { channel: ch.name });
        await ch.stop();
        this.logger.info("channel stopped", { channel: ch.name });
      } catch (err) {
        this.logger.error("channel stop failed", {
          channel: ch.name,
          error: (err as Error).message ?? String(err),
        });
      }
    }
  }

  listNames(): string[] {
    return this.channels.map((c) => c.name);
  }
}
