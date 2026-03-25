import { browserAgent } from "./browser.js";
import type { SubAgentDefinition } from "./types.js";
export type { SubAgentDefinition } from "./types.js";

const registry = new Map<string, SubAgentDefinition>();

export function registerSubAgent(def: SubAgentDefinition): void {
  registry.set(def.name, def);
}

export function getSubAgent(name: string): SubAgentDefinition | undefined {
  return registry.get(name);
}

export function listSubAgents(): SubAgentDefinition[] {
  return Array.from(registry.values());
}

registerSubAgent(browserAgent);
