type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function parseLevel(input?: string): LogLevel | undefined {
  if (!input) return undefined;
  const value = input.toLowerCase();
  if (value === "debug" || value === "info" || value === "warn" || value === "error") {
    return value;
  }
  return undefined;
}

function normalizeMeta(meta: unknown): string {
  if (meta === undefined) return "";
  if (typeof meta === "string") return ` | ${meta}`;
  try {
    return ` | ${JSON.stringify(meta)}`;
  } catch {
    return " | [unserializable-meta]";
  }
}

function formatLine(level: LogLevel, scope: string, message: string, meta?: unknown): string {
  const ts = new Date().toISOString();
  const lvl = level.toUpperCase().padEnd(5, " ");
  return `${ts} | ${lvl} | ${scope} | ${message}${normalizeMeta(meta)}`;
}

export interface Logger {
  debug(message: string, meta?: unknown): void;
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
}

export interface LoggerOptions {
  minLevel?: LogLevel;
  verbose?: boolean;
}

export function createLogger(scope: string, options?: LoggerOptions): Logger {
  const envLevel = parseLevel(process.env.WOCLAW_LOG_LEVEL);
  const minLevel: LogLevel = options?.verbose
    ? "debug"
    : (options?.minLevel ?? envLevel ?? "info");

  const shouldLog = (level: LogLevel): boolean =>
    LEVEL_ORDER[level] >= LEVEL_ORDER[minLevel];

  const write = (level: LogLevel, message: string, meta?: unknown): void => {
    if (!shouldLog(level)) return;
    const line = formatLine(level, scope, message, meta);
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (message, meta) => write("debug", message, meta),
    info: (message, meta) => write("info", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    error: (message, meta) => write("error", message, meta),
  };
}
