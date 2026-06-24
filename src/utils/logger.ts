import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

type LogLevel = "INFO" | "WARN" | "ERROR" | "DEBUG";

function serializeMeta(meta?: Record<string, unknown>): string {
  if (!meta || Object.keys(meta).length === 0) {
    return "";
  }

  return ` ${JSON.stringify(
    meta,
    (_key, value) => {
      if (value instanceof Error) {
        return {
          name: value.name,
          message: value.message,
          stack: value.stack,
        };
      }

      return value;
    },
    2,
  )}`;
}

export class Logger {
  constructor(
    private readonly logFilePath: string,
    private readonly enableConsoleOutput = true,
  ) {
    mkdirSync(path.dirname(logFilePath), { recursive: true });
  }

  public info(message: string, meta?: Record<string, unknown>): void {
    this.write("INFO", message, meta);
  }

  public warn(message: string, meta?: Record<string, unknown>): void {
    this.write("WARN", message, meta);
  }

  public error(message: string, meta?: Record<string, unknown>): void {
    this.write("ERROR", message, meta);
  }

  public debug(message: string, meta?: Record<string, unknown>): void {
    this.write("DEBUG", message, meta);
  }

  private write(
    level: LogLevel,
    message: string,
    meta?: Record<string, unknown>,
  ): void {
    const timestamp = new Date().toISOString();
    const line = `[${timestamp}] [${level}] ${message}${serializeMeta(meta)}\n`;

    appendFileSync(this.logFilePath, line, "utf8");

    if (!this.enableConsoleOutput) {
      return;
    }

    if (level === "ERROR") {
      console.error(line.trimEnd());
      return;
    }

    if (level === "WARN") {
      console.warn(line.trimEnd());
      return;
    }

    console.log(line.trimEnd());
  }
}
