import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { AutomationAgent } from "../src/agent/AutomationAgent";
import { Planner } from "../src/agent/Planner";
import {
  appConfig,
  createRunScopedConfig,
  ensureRuntimeDirectories,
} from "../src/config/config";
import { fillShadcnForm, shadcnFormTargets } from "../src/tasks/fillShadcnForm";
import { Logger } from "../src/utils/logger";

function buildTestConfig(offsetMs: number) {
  const config = createRunScopedConfig(
    {
      ...appConfig,
      headless: true,
      slowMoMs: 0,
    },
    new Date(Date.now() + offsetMs),
  );

  ensureRuntimeDirectories(config);
  return config;
}

test.describe("Website Automation Agent", () => {
  test("navigates to the target page and finds the required fields", async () => {
    const config = buildTestConfig(1_000);
    const logger = new Logger(
      path.resolve(config.projectRoot, "logs/test-agent.log"),
      false,
    );

    const agent = new AutomationAgent(config, logger, new Planner());

    try {
      await agent.open_browser();
      await agent.navigate_to_url(config.targetUrl);
      await agent.wait_for_form_fields([
        "#form-rhf-demo-title",
        "#form-rhf-demo-description",
      ]);

      const primaryField = await agent.detectField(shadcnFormTargets.primary);
      const descriptionField = await agent.detectField(
        shadcnFormTargets.description,
      );

      await expect(primaryField.locator).toBeVisible();
      await expect(primaryField.locator).toBeEditable();
      await expect(descriptionField.locator).toBeVisible();
      await expect(descriptionField.locator).toBeEditable();

      expect(primaryField.strategy.length).toBeGreaterThan(0);
      expect(descriptionField.strategy.length).toBeGreaterThan(0);
      expect(primaryField.decisionReason.length).toBeGreaterThan(0);
      expect(descriptionField.decisionReason.length).toBeGreaterThan(0);
      expect(primaryField.confidenceScore).toBeGreaterThan(0);
      expect(descriptionField.confidenceScore).toBeGreaterThan(0);
    } finally {
      await agent.close();
    }
  });

  test("produces a structured dry-run result with agent memory and skipped fill actions", async () => {
    const config = buildTestConfig(2_000);
    const logger = new Logger(
      path.resolve(config.projectRoot, "logs/test-dry-run.log"),
      false,
    );

    const result = await fillShadcnForm(
      {
        ...config,
        runtime: {
          ...config.runtime,
          dryRun: true,
          submit: true,
        },
      },
      logger,
    );

    expect(result.finalStatus).toBe("SUCCESS");
    expect(result.firstFieldDetected).toBe(true);
    expect(result.descriptionFieldDetected).toBe(true);
    expect(result.fieldsFilled).toBe(false);
    expect(result.submitRequested).toBe(true);
    expect(result.submissionVerified).toBe(false);
    expect(result.screenshotPaths.length).toBe(3);
    expect(result.decisionLog.length).toBeGreaterThan(0);
    expect(result.verification.attempted).toBe(false);
    expect(result.memoryState.finalTaskStatus).toBe("SUCCESS");
    expect(result.executionReport.skippedActions).toBeGreaterThan(0);
    expect(
      result.actions.some(
        (action) =>
          action.actionName === "fill_field" && action.status === "skipped",
      ),
    ).toBe(true);
  });

  test("continues intelligent detection when exact form selectors are unavailable", async () => {
    const config = buildTestConfig(3_000);
    const logFilePath = path.resolve(
      config.projectRoot,
      `logs/test-readiness-fallback-${config.runId}.log`,
    );
    const logger = new Logger(logFilePath, false);

    const agent = new AutomationAgent(config, logger, new Planner());

    try {
      await agent.open_browser();
      await agent.navigate_to_url(config.targetUrl);
      await agent.wait_for_form_fields([
        "#missing-title-selector",
        "#missing-description-selector",
      ]);

      const primaryField = await agent.detectField(shadcnFormTargets.primary);
      const descriptionField = await agent.detectField(
        shadcnFormTargets.description,
      );

      await expect(primaryField.locator).toBeVisible();
      await expect(descriptionField.locator).toBeVisible();
    } finally {
      await agent.close();
    }

    const logContent = readFileSync(logFilePath, "utf8");

    expect(logContent).toContain("Exact selector readiness failed");
    expect(logContent).toContain("Broad page readiness succeeded");
    expect(logContent).toContain("Intelligent detection will continue");
  });
});
