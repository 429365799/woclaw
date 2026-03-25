import type { RuntimeChunk } from "../agent/runtime.js";

/** Bridge from external platforms to Agent (session + run loop). */
export interface ChannelBridge {
  /** Composite key: `channelName:platformUserId` (e.g. `telegram:12345`). */
  chat(compositeKey: string, text: string): AsyncIterable<RuntimeChunk>;
  resetSession(compositeKey: string): void;
  abort(compositeKey: string): void;
}

export interface Channel {
  readonly name: string;
  start(bridge: ChannelBridge): Promise<void>;
  stop(): Promise<void>;
}
