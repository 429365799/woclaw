import { join } from "path";
import { homedir } from "os";
import { mkdir } from "fs/promises";
import {
  configSchema,
  type WoclawConfig,
  type ProviderConfig,
  type EmbeddingRef,
  type EmbeddingHttpConfig,
  type MemoryConfigFile,
} from "./schema.js";
import { defaultConfig } from "./defaults.js";
import { createLogger } from "../logging/logger.js";

const WOCLAW_DIR = join(homedir(), ".woclaw");
const CONFIG_FILE = join(WOCLAW_DIR, "woclaw.json");
const logger = createLogger("config");

export function getWoclawDir(): string {
  return WOCLAW_DIR;
}

/** 临时文件统一目录（截图、工具产出等不应写入 workspace/skills 目录） */
export function getWoclawTempDir(): string {
  return join(WOCLAW_DIR, "temp");
}

export async function ensureWoclawTempDir(): Promise<void> {
  await mkdir(getWoclawTempDir(), { recursive: true });
}

/** Resolve secret values: "env:VAR_NAME" -> process.env.VAR_NAME, otherwise return as-is */
export function resolveSecret(value: string): string {
  if (value.startsWith("env:")) {
    const varName = value.slice(4).trim();
    const resolved = process.env[varName];
    if (resolved === undefined || resolved === "") {
      throw new Error(`Environment variable ${varName} is not set`);
    }
    return resolved;
  }
  return value;
}

/** @deprecated Use resolveSecret — kept for backward compatibility */
export function resolveApiKey(apiKeyConfig: string): string {
  return resolveSecret(apiKeyConfig);
}

export function getConfigPath(): string {
  return CONFIG_FILE;
}

export function migrateOldConfig(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  if (raw.agents) return raw;
  const agent = raw.agent as Record<string, unknown> | undefined;
  if (!agent?.model) return raw;
  return {
    ...raw,
    agents: { default: { model: agent.model } },
  };
}

export function resolveProviderById(
  id: string | undefined,
  providers: ProviderConfig[],
): ProviderConfig {
  if (!id) return providers[0];
  const found = providers.find((p) => p.id === id);
  if (!found) {
    logger.warn(`provider "${id}" not found, fallback to providers[0]`);
    return providers[0];
  }
  return found;
}

/** Merge embedding ref with shared provider entry (baseUrl + apiKey from providers[]) */
export function resolveEmbeddingForHttp(
  ref: EmbeddingRef,
  providers: ProviderConfig[],
): EmbeddingHttpConfig {
  const p = resolveProviderById(ref.provider, providers);
  return {
    baseUrl: p.baseUrl,
    apiKey: resolveSecret(p.apiKey),
    model: ref.model,
    dimensions: ref.dimensions,
  };
}

/** 顶层 embedding 优先；否则使用 contextCompression.embedding（与 template 一致） */
export function resolveEmbeddingRefFromConfig(
  config: WoclawConfig,
): EmbeddingRef | undefined {
  if (config.embedding !== undefined) return config.embedding;
  return config.contextCompression?.embedding;
}

/**
 * 在已解析的 `memory`（含 Zod 默认）上叠加 `contextCompression.memory`。
 * 仅写在 contextCompression 里时（与 template 一致）：用嵌套字段覆盖默认值。
 * 若同时配置顶层 `memory` 与 `contextCompression.memory`，同名字段以后者为准。
 */
export function resolveMemoryFileFromConfig(config: WoclawConfig): MemoryConfigFile {
  const base: MemoryConfigFile = { ...config.memory };
  const extra = config.contextCompression?.memory;
  if (!extra) return base;
  if (extra.enabled !== undefined) base.enabled = extra.enabled;
  if (extra.tier1Budget !== undefined) base.tier1Budget = extra.tier1Budget;
  if (extra.tier2Budget !== undefined) base.tier2Budget = extra.tier2Budget;
  if (extra.tier3Budget !== undefined) base.tier3Budget = extra.tier3Budget;
  return base;
}

export async function loadConfig(
  overrides?: Partial<WoclawConfig>,
): Promise<WoclawConfig> {
  let fileConfig: Record<string, unknown> = {};

  const file = Bun.file(CONFIG_FILE);
  if (await file.exists()) {
    try {
      fileConfig = await file.json();
    } catch {
      logger.error(`could not parse ${CONFIG_FILE}, using defaults`);
    }
  }

  fileConfig = migrateOldConfig(fileConfig);

  const merged = deepMerge(defaultConfig, fileConfig, overrides ?? {});
  const result = configSchema.safeParse(merged);

  if (!result.success) {
    logger.error("config validation failed", result.error.format());
    return defaultConfig;
  }

  return result.data;
}

export async function getConfigValue(key: string): Promise<unknown> {
  const config = await loadConfig();
  return getNestedValue(config, key);
}

export async function setConfigValue(
  key: string,
  value: unknown,
): Promise<void> {
  let existing: Record<string, unknown> = {};

  const file = Bun.file(CONFIG_FILE);
  if (await file.exists()) {
    try {
      existing = await file.json();
    } catch {
      existing = {};
    }
  }

  setNestedValue(existing, key, value);

  await Bun.write(CONFIG_FILE, JSON.stringify(existing, null, 2) + "\n");
}

export async function listConfig(): Promise<Record<string, unknown>> {
  const config = await loadConfig();
  return flatten(config as Record<string, unknown>);
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split(".");
  let current: unknown = obj;
  for (const key of keys) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function setNestedValue(
  obj: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const keys = path.split(".");
  let current = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (!(key in current) || typeof current[key] !== "object") {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  const parsed = tryParseValue(value);
  current[keys[keys.length - 1]] = parsed;
}

function tryParseValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  const num = Number(value);
  if (!isNaN(num) && value.trim() !== "") return num;
  return value;
}

function deepMerge(...objects: Record<string, unknown>[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const obj of objects) {
    for (const [key, value] of Object.entries(obj)) {
      if (
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        typeof result[key] === "object" &&
        result[key] !== null
      ) {
        result[key] = deepMerge(
          result[key] as Record<string, unknown>,
          value as Record<string, unknown>,
        );
      } else if (value !== undefined) {
        result[key] = value;
      }
    }
  }
  return result;
}

function flatten(
  obj: Record<string, unknown>,
  prefix = "",
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(result, flatten(value as Record<string, unknown>, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}
