import type { WoclawConfig } from "./schema.js";

export const defaultConfig: WoclawConfig = {
  agent: {
    model: "gpt-4o",
  },
  agents: {
    master: { model: "gpt-4o" },
    default: { model: "gpt-4o" },
  },
  providers: [
    {
      id: "openai",
      baseUrl: "https://api.openai.com",
      apiKey: "env:OPENAI_API_KEY",
      style: "openai",
    },
  ],
  gateway: {
    port: 10045,
    bind: "loopback",
    verbose: false,
  },
  channels: {
    webchat: { enabled: true },
    telegram: {
      enabled: false,
      allowedUserIds: [],
      allowedChatIds: [],
      insecureSkipTlsVerify: false,
    },
  },
  memory: {
    enabled: true,
    tier1Budget: 40_000,
    tier2Budget: 8_000,
    tier3Budget: 3_000,
  },
  network: {},
  workspace: {},
  mcpServers: {},
};
