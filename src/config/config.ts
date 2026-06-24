import { config as loadEnv } from "dotenv";
import { mkdirSync } from "node:fs";
import path from "node:path";

loadEnv();

export interface AppConfig {
  projectRoot: string;
  runId: string;
  targetUrl: string;
  headless: boolean;
  slowMoMs: number;
  navigationTimeoutMs: number;
  actionTimeoutMs: number;
  viewport: {
    width: number;
    height: number;
  };
  retries: {
    elementDetection: number;
    scroll: number;
    fill: number;
    verification: number;
  };
  screenshotRootDir: string;
  screenshotDir: string;
  logRootDir: string;
  logFilePath: string;
  runtime: {
    dryRun: boolean;
    submit: boolean;
    formFieldWaitTimeoutMs: number;
    submitVerificationTimeoutMs: number;
    scrollStepPixels: number;
    maxScrollSteps: number;
  };
  formValues: {
    firstField: string;
    description: string;
  };
}

export interface CliOptions {
  headless?: boolean;
  dryRun?: boolean;
  submit?: boolean;
  slowMoMs?: number;
  showHelp: boolean;
  unknownArgs: string[];
}

const projectRoot = process.cwd();

function readNumber(name: string, fallback: number): number {
  const rawValue = process.env[name];

  if (!rawValue) {
    return fallback;
  }

  const parsed = Number(rawValue);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const rawValue = process.env[name];

  if (!rawValue) {
    return fallback;
  }

  return rawValue.trim().toLowerCase() === "true";
}

function resolveProjectPath(relativeOrAbsolutePath: string): string {
  return path.isAbsolute(relativeOrAbsolutePath)
    ? relativeOrAbsolutePath
    : path.resolve(projectRoot, relativeOrAbsolutePath);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function buildRunId(date = new Date()): string {
  return `run-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

function inferLogRootDir(): string {
  if (process.env.LOG_DIR) {
    return resolveProjectPath(process.env.LOG_DIR);
  }

  if (process.env.LOG_FILE) {
    return path.dirname(resolveProjectPath(process.env.LOG_FILE));
  }

  return resolveProjectPath("logs");
}

function buildBaseConfig(): AppConfig {
  const runId = buildRunId();
  const screenshotRootDir = resolveProjectPath(
    process.env.SCREENSHOT_DIR ?? "screenshots",
  );
  const logRootDir = inferLogRootDir();

  return {
    projectRoot,
    runId,
    targetUrl:
      process.env.TARGET_URL ??
      "https://ui.shadcn.com/docs/forms/react-hook-form",
    headless: readBoolean("HEADLESS", false),
    slowMoMs: readNumber("SLOW_MO_MS", 75),
    navigationTimeoutMs: readNumber("NAVIGATION_TIMEOUT_MS", 45_000),
    actionTimeoutMs: readNumber("ACTION_TIMEOUT_MS", 12_000),
    viewport: {
      width: readNumber("VIEWPORT_WIDTH", 1440),
      height: readNumber("VIEWPORT_HEIGHT", 1080),
    },
    retries: {
      elementDetection: readNumber("ELEMENT_RETRY_COUNT", 3),
      scroll: readNumber("SCROLL_RETRY_COUNT", 3),
      fill: readNumber("FILL_RETRY_COUNT", 2),
      verification: readNumber("VERIFICATION_RETRY_COUNT", 1),
    },
    screenshotRootDir,
    screenshotDir: path.resolve(screenshotRootDir, runId),
    logRootDir,
    logFilePath: path.resolve(logRootDir, `agent-${runId}.log`),
    runtime: {
      dryRun: readBoolean("DRY_RUN", false),
      submit: readBoolean("SUBMIT_FORM", false),
      formFieldWaitTimeoutMs: readNumber("FORM_FIELD_WAIT_TIMEOUT_MS", 15_000),
      submitVerificationTimeoutMs: readNumber(
        "SUBMIT_VERIFICATION_TIMEOUT_MS",
        8_000,
      ),
      scrollStepPixels: readNumber("SCROLL_STEP_PIXELS", 260),
      maxScrollSteps: readNumber("MAX_SCROLL_STEPS", 6),
    },
    formValues: {
      firstField:
        process.env.FIRST_FIELD_VALUE ?? "Automated Agent Test",
      description:
        process.env.DESCRIPTION_VALUE ??
        "This form was filled automatically by an intelligent Playwright automation agent.",
    },
  };
}

export const appConfig: AppConfig = buildBaseConfig();

export function ensureRuntimeDirectories(config: AppConfig = appConfig): void {
  mkdirSync(config.screenshotDir, { recursive: true });
  mkdirSync(path.dirname(config.logFilePath), { recursive: true });
}

export function parseCliOptions(args: string[]): CliOptions {
  const options: CliOptions = {
    showHelp: false,
    unknownArgs: [],
  };

  for (const argument of args) {
    if (argument === "--headless") {
      options.headless = true;
      continue;
    }

    if (argument === "--headed") {
      options.headless = false;
      continue;
    }

    if (argument === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (argument === "--submit") {
      options.submit = true;
      continue;
    }

    if (argument === "--help" || argument === "-h") {
      options.showHelp = true;
      continue;
    }

    if (argument.startsWith("--slow-mo=")) {
      const parsed = Number(argument.split("=")[1]);

      if (Number.isFinite(parsed) && parsed >= 0) {
        options.slowMoMs = parsed;
      } else {
        options.unknownArgs.push(argument);
      }

      continue;
    }

    options.unknownArgs.push(argument);
  }

  return options;
}

export function applyCliOverrides(
  config: AppConfig,
  cliOptions: CliOptions,
): AppConfig {
  return {
    ...config,
    headless: cliOptions.headless ?? config.headless,
    slowMoMs: cliOptions.slowMoMs ?? config.slowMoMs,
    runtime: {
      ...config.runtime,
      dryRun: cliOptions.dryRun ?? config.runtime.dryRun,
      submit: cliOptions.submit ?? config.runtime.submit,
    },
  };
}

export function createRunScopedConfig(
  config: AppConfig,
  date = new Date(),
): AppConfig {
  const runId = buildRunId(date);

  return {
    ...config,
    runId,
    screenshotDir: path.resolve(config.screenshotRootDir, runId),
    logFilePath: path.resolve(config.logRootDir, `agent-${runId}.log`),
  };
}
