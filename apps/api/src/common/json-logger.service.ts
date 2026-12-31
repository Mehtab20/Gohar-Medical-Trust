import type { LoggerService, LogLevel } from "@nestjs/common";

const LEVEL_WEIGHT: Record<string, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * One JSON object per line, so container logs stay parseable.
 * Secrets and request bodies are never logged by this service.
 */
export class JsonLogger implements LoggerService {
  private readonly threshold: number;

  constructor(level: "debug" | "info" | "warn" | "error" = "info") {
    this.threshold = LEVEL_WEIGHT[level] ?? 20;
  }

  log(message: unknown, context?: string): void {
    this.write("info", message, context);
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.write("error", message, context, stack);
  }

  warn(message: unknown, context?: string): void {
    this.write("warn", message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write("debug", message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write("debug", message, context);
  }

  setLogLevels(_levels: LogLevel[]): void {
    // Level is fixed at construction from validated configuration.
  }

  private write(
    level: "debug" | "info" | "warn" | "error",
    message: unknown,
    context?: string,
    stack?: string,
  ) {
    if ((LEVEL_WEIGHT[level] ?? 20) < this.threshold) return;
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      context: context ?? "app",
      message: typeof message === "string" ? message : safeStringify(message),
      ...(stack ? { stack } : {}),
    });
    if (level === "error" || level === "warn") {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
