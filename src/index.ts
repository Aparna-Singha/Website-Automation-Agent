import type { AgentRunResult } from "./agent/types";
import {
  appConfig,
  applyCliOverrides,
  createRunScopedConfig,
  ensureRuntimeDirectories,
  parseCliOptions,
} from "./config/config";
import { fillShadcnForm } from "./tasks/fillShadcnForm";
import { AutomationError } from "./utils/errors";
import { Logger } from "./utils/logger";

function printHelp(): void {
  console.log(`Website Automation Agent

Usage:
  npm run dev -- [options]
  npm run start -- [options]

Options:
  --headless        Run Chromium in headless mode
  --headed          Run Chromium with a visible window
  --dry-run         Detect fields and log intended actions without filling
  --submit          Submit the form after filling and verify the result
  --slow-mo=300     Add Playwright slow motion in milliseconds
  --help, -h        Show this help text
`);
}

function printRunSummary(result: AgentRunResult): void {
  console.table([
    { Metric: "Run ID", Value: result.runId },
    { Metric: "Target URL", Value: result.targetUrl },
    {
      Metric: "Browser Opened",
      Value: result.browserOpenedSuccessfully ? "Yes" : "No",
    },
    {
      Metric: "Navigation Succeeded",
      Value: result.navigationSucceeded ? "Yes" : "No",
    },
    {
      Metric: "First Field Detected",
      Value: result.firstFieldDetected ? "Yes" : "No",
    },
    {
      Metric: "Description Field Detected",
      Value: result.descriptionFieldDetected ? "Yes" : "No",
    },
    {
      Metric: "Fields Filled",
      Value: result.fieldsFilled ? "Yes" : "No",
    },
    {
      Metric: "Verification Succeeded",
      Value: result.verification.succeeded ? "Yes" : "No",
    },
    {
      Metric: "Submit Requested",
      Value: result.submitRequested ? "Yes" : "No",
    },
    {
      Metric: "Submission Verified",
      Value: result.submissionVerified ? "Yes" : "No",
    },
    {
      Metric: "Execution Time (ms)",
      Value: String(result.totalExecutionTimeMs),
    },
    {
      Metric: "Final Status",
      Value: result.finalStatus,
    },
  ]);

  console.table([
    {
      Metric: "Total Actions",
      Value: String(result.executionReport.totalActions),
    },
    {
      Metric: "Successful Actions",
      Value: String(result.executionReport.successfulActions),
    },
    {
      Metric: "Failed Actions",
      Value: String(result.executionReport.failedActions),
    },
    {
      Metric: "Skipped Actions",
      Value: String(result.executionReport.skippedActions),
    },
    {
      Metric: "Recorded Action Duration (ms)",
      Value: String(result.executionReport.totalDurationMs),
    },
    {
      Metric: "Log File",
      Value: result.logFilePath,
    },
    {
      Metric: "Screenshot Folder",
      Value: result.screenshotDirectory,
    },
  ]);

  console.table(
    result.actions.map((action) => ({
      Action: action.actionName,
      Status: action.status,
      Timestamp: action.timestamp,
      "Duration (ms)": action.durationMs,
      Screenshot: action.screenshotPath ?? "-",
      Error: action.errorMessage ?? "-",
    })),
  );

  if (result.filledFields.length > 0) {
    console.table(
      result.filledFields.map((field) => ({
        Field: field.fieldKey,
        Strategy: field.strategy,
        Descriptor: field.descriptor,
        Confidence: `${field.confidenceLevel} (${field.confidenceScore}/100)`,
        Value: field.value,
      })),
    );
  }

  if (result.decisionLog.length > 0) {
    console.table(
      result.decisionLog.map((decision, index) => ({
        Step: index + 1,
        Decision: decision,
      })),
    );
  }

  console.table([
    {
      Memory: "Current URL",
      Value: result.memoryState.currentUrl,
    },
    {
      Memory: "Browser Status",
      Value: result.memoryState.browserStatus,
    },
    {
      Memory: "Last Screenshot",
      Value: result.memoryState.lastScreenshotPath ?? "-",
    },
    {
      Memory: "Completed Actions",
      Value: result.memoryState.completedActions.join(", ") || "-",
    },
    {
      Memory: "Failed Actions",
      Value: result.memoryState.failedActions.join(", ") || "-",
    },
    {
      Memory: "Final Task Status",
      Value: result.memoryState.finalTaskStatus,
    },
  ]);

  if (result.screenshotPaths.length > 0) {
    console.table(
      result.screenshotPaths.map((screenshotPath, index) => ({
        Screenshot: index + 1,
        Path: screenshotPath,
      })),
    );
  }

  if (result.warnings.length > 0) {
    console.table(
      result.warnings.map((warning, index) => ({
        Warning: index + 1,
        Details: warning,
      })),
    );
  }
}

const cliOptions = parseCliOptions(process.argv.slice(2));
const scopedConfig = createRunScopedConfig(
  applyCliOverrides(appConfig, cliOptions),
);

async function main(): Promise<void> {
  if (cliOptions.showHelp) {
    printHelp();
    return;
  }

  ensureRuntimeDirectories(scopedConfig);

  const logger = new Logger(scopedConfig.logFilePath);

  if (cliOptions.unknownArgs.length > 0) {
    logger.warn("Unknown CLI arguments were ignored.", {
      unknownArgs: cliOptions.unknownArgs,
    });
  }

  logger.info("Starting Website Automation Agent.", {
    runId: scopedConfig.runId,
    targetUrl: scopedConfig.targetUrl,
    headless: scopedConfig.headless,
    dryRun: scopedConfig.runtime.dryRun,
    submit: scopedConfig.runtime.submit,
    slowMoMs: scopedConfig.slowMoMs,
  });

  const result = await fillShadcnForm(scopedConfig, logger);
  printRunSummary(result);
}

main().catch((error: unknown) => {
  ensureRuntimeDirectories(scopedConfig);
  const logger = new Logger(scopedConfig.logFilePath);

  logger.error("Fatal startup failure.", {
    error,
  });

  if (error instanceof AutomationError) {
    const runResult = error.context.runResult;

    if (runResult && typeof runResult === "object") {
      printRunSummary(runResult as AgentRunResult);
    }
  }

  const exitMessage =
    error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error";

  console.error(exitMessage);
  process.exitCode = 1;
});
