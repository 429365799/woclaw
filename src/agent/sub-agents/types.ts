export interface SubAgentDefinition {
  name: string;
  description: string;
  systemPrompt: string | (() => Promise<string>);
  allowedCommands?: string[];
  agentConfigKey?: string;
}
