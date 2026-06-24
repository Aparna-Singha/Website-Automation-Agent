import { Locator, Page } from "playwright";

import { AppConfig } from "../config/config";
import {
  closeBrowser,
  navigateToUrl,
  openBrowser,
  type BrowserSession,
  waitForFormSelectors,
} from "../tools/browserTools";
import { sendKeys } from "../tools/keyboardTool";
import {
  clickOnScreen,
  doubleClick,
  type ScreenPoint,
} from "../tools/mouseTool";
import { scroll as scrollPage, scrollLocatorIntoView } from "../tools/scrollTool";
import { takeScreenshot } from "../tools/screenshotTool";
import {
  BrowserLaunchError,
  ElementNotFoundError,
  FieldInteractionError,
  SubmissionVerificationError,
  TimeoutAutomationError,
  toAutomationError,
} from "../utils/errors";
import { Logger } from "../utils/logger";
import { ActionRecorder } from "./ActionRecorder";
import { AgentMemory } from "./AgentMemory";
import {
  type DetectedElement,
  ElementDetector,
  type FieldTargetDefinition,
} from "./ElementDetector";
import {
  type AgentPlanStep,
  type FillFormTaskDefinition,
  type FieldKey,
  Planner,
} from "./Planner";
import { TaskVerifier } from "./TaskVerifier";
import type {
  AgentFinalStatus,
  AgentRunResult,
  FilledFieldSummary,
  VerificationReport,
} from "./types";
import { toDetectedFieldSnapshot } from "./types";

function isLocator(target: Locator | ScreenPoint): target is Locator {
  return typeof (target as Locator).boundingBox === "function";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createEmptyVerificationReport(): VerificationReport {
  return {
    attempted: false,
    succeeded: false,
    retried: false,
    retryCount: 0,
    failures: [],
  };
}

export class AutomationAgent {
  private session?: BrowserSession;
  private detector?: ElementDetector;
  private currentTask?: FillFormTaskDefinition;
  private readonly decisionLog: string[] = [];
  private readonly screenshotPaths: string[] = [];
  private readonly warnings: string[] = [];
  private readonly nonCriticalFailures: string[] = [];
  private readonly memory = new AgentMemory();
  private readonly verifier: TaskVerifier;
  private actionRecorder: ActionRecorder;
  private detectedFields: Partial<Record<FieldKey, DetectedElement>> = {};
  private filledFieldSummaries: Partial<Record<FieldKey, FilledFieldSummary>> = {};
  private verificationReport: VerificationReport = createEmptyVerificationReport();
  private browserOpenedSuccessfully = false;
  private navigationSucceeded = false;
  private formSubmitted = false;
  private submissionVerified = false;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly planner = new Planner(),
  ) {
    this.verifier = new TaskVerifier(logger);
    this.actionRecorder = this.createActionRecorder();
  }

  public async runTask(task: FillFormTaskDefinition): Promise<AgentRunResult> {
    this.resetRunState();
    this.currentTask = task;
    this.memory.setTaskRunning();

    const startedAt = Date.now();
    const plan = this.planner.buildPlan(task, {
      submit: this.config.runtime.submit,
    });

    let wrappedError:
      | ReturnType<typeof toAutomationError>
      | undefined;

    try {
      for (const step of plan) {
        await this.executeStep(step);
      }
    } catch (error) {
      wrappedError = toAutomationError(error, "Automation task failed.", {
        taskName: task.name,
        targetUrl: task.url,
      });
    } finally {
      await this.close();
    }

    const finalStatus = wrappedError
      ? "FAILED"
      : this.determineCompletionStatus();
    this.memory.setFinalTaskStatus(finalStatus);

    const result = this.buildRunResult(
      startedAt,
      finalStatus,
      wrappedError?.message,
    );

    if (wrappedError) {
      wrappedError.context.runResult = result;
      this.logger.error("Automation task failed.", {
        name: wrappedError.name,
        message: wrappedError.message,
        context: wrappedError.context,
        cause:
          wrappedError.cause instanceof Error
            ? wrappedError.cause.message
            : wrappedError.cause,
      });
      throw wrappedError;
    }

    this.logger.info("Automation task completed.", {
      finalStatus,
      totalExecutionTimeMs: result.totalExecutionTimeMs,
      screenshotCount: result.screenshotPaths.length,
      verificationSucceeded: result.verification.succeeded,
      warnings: result.warnings,
    });

    return result;
  }

  public async open_browser(): Promise<void> {
    await this.actionRecorder.record("open_browser", {}, async () => {
      this.session = await openBrowser(this.config, this.logger);
      this.detector = new ElementDetector(this.page, this.logger, this.config);
      this.browserOpenedSuccessfully = true;
      this.memory.setBrowserStatus("OPEN");
      this.memory.setCurrentUrl(this.page.url());
    });
  }

  public async navigate_to_url(url: string): Promise<void> {
    await this.actionRecorder.record(
      "navigate_to_url",
      { url },
      async () => {
        await navigateToUrl(
          this.page,
          url,
          this.config.navigationTimeoutMs,
          this.logger,
        );
        this.navigationSucceeded = true;
        this.memory.setCurrentUrl(this.page.url());
      },
    );
  }

  public async wait_for_form_fields(selectors: string[]): Promise<void> {
    await this.actionRecorder.record(
      "wait_for_form_fields",
      { selectors },
      async () => {
        await waitForFormSelectors(
          this.page,
          selectors,
          this.config.runtime.formFieldWaitTimeoutMs,
          this.logger,
        );
      },
    );
  }

  public async take_screenshot(label: string): Promise<string> {
    return this.actionRecorder.record(
      "take_screenshot",
      { label },
      async () =>
        takeScreenshot(
          this.page,
          this.config.screenshotDir,
          label,
          this.logger,
        ),
      {
        getScreenshotPath: (filePath) => filePath,
      },
    );
  }

  public async click_on_screen(x: number, y: number): Promise<void> {
    await this.actionRecorder.record(
      "click_on_screen",
      { x, y },
      async () => {
        await clickOnScreen(this.page, x, y, this.logger);
      },
    );
  }

  public async send_keys(value: string, target?: Locator | Page): Promise<void> {
    await this.actionRecorder.record(
      "send_keys",
      {
        textLength: value.length,
        targetType: target && "keyboard" in target ? "page" : "locator",
      },
      async () => {
        await sendKeys(target ?? this.page, value, this.logger, {
          clearExisting: true,
          delayMs: 18,
        });
      },
    );
  }

  public async scroll(pixels: number): Promise<number> {
    return this.actionRecorder.record(
      "scroll",
      { pixels },
      async () =>
        scrollPage(
          this.page,
          {
            pixels,
            retries: this.config.retries.scroll,
            waitAfterMs: 300,
          },
          this.logger,
        ),
    );
  }

  public async double_click(target: Locator | ScreenPoint): Promise<void> {
    const coordinates = isLocator(target)
      ? await target.boundingBox().then((box) =>
          box
            ? {
                x: box.x + box.width / 2,
                y: box.y + box.height / 2,
              }
            : null,
        )
      : target;

    if (!coordinates) {
      throw new TimeoutAutomationError(
        "Cannot double click because no coordinates were available.",
      );
    }

    await this.actionRecorder.record(
      "double_click",
      {
        x: coordinates.x,
        y: coordinates.y,
      },
      async () => {
        await doubleClick(this.page, coordinates.x, coordinates.y, this.logger);
      },
    );
  }

  public async detectField(
    target: FieldTargetDefinition,
  ): Promise<DetectedElement> {
    return this.getDetector().detectField(target);
  }

  public async close(): Promise<void> {
    await closeBrowser(this.session, this.logger);
    this.session = undefined;
    this.detector = undefined;
    this.memory.setBrowserStatus("CLOSED");
  }

  private resetRunState(): void {
    this.session = undefined;
    this.detector = undefined;
    this.currentTask = undefined;
    this.decisionLog.length = 0;
    this.screenshotPaths.length = 0;
    this.warnings.length = 0;
    this.nonCriticalFailures.length = 0;
    this.detectedFields = {};
    this.filledFieldSummaries = {};
    this.verificationReport = createEmptyVerificationReport();
    this.browserOpenedSuccessfully = false;
    this.navigationSucceeded = false;
    this.formSubmitted = false;
    this.submissionVerified = false;
    this.memory.reset();
    this.actionRecorder = this.createActionRecorder();
  }

  private createActionRecorder(): ActionRecorder {
    return new ActionRecorder((action) => {
      this.memory.applyActionRecord(action);

      if (action.screenshotPath) {
        this.screenshotPaths.push(action.screenshotPath);
      }
    });
  }

  private async executeStep(step: AgentPlanStep): Promise<void> {
    this.logger.info("Executing planned step.", {
      id: step.id,
      tool: step.tool,
      description: step.description,
    });

    switch (step.tool) {
      case "open_browser":
        await this.open_browser();
        return;
      case "navigate_to_url":
        await this.navigate_to_url(this.readStringPayload(step, "url"));
        return;
      case "wait_for_form_fields":
        await this.wait_for_form_fields(
          this.readStringArrayPayload(step, "selectors"),
        );
        return;
      case "take_screenshot": {
        const label = this.readStringPayload(step, "label");

        if (this.shouldSkipScreenshot(label)) {
          const reason = this.skipReasonForLabel(label);
          this.actionRecorder.recordSkipped(
            "take_screenshot",
            { label },
            reason,
          );
          this.addDecision(reason);
          return;
        }

        await this.runNonCriticalStep(
          `screenshot:${label}`,
          async () => {
            await this.take_screenshot(label);
          },
        );
        return;
      }
      case "detect_form_fields":
        await this.actionRecorder.record(
          "detect_form_fields",
          {
            scrollStepPixels: this.config.runtime.scrollStepPixels,
            maxScrollSteps: this.config.runtime.maxScrollSteps,
          },
          async () => {
            await this.detectRequiredFields();
          },
        );
        return;
      case "fill_field": {
        const fieldKey = this.readFieldKeyPayload(step, "fieldKey");
        const value = this.readStringPayload(step, "value");

        if (this.config.runtime.dryRun) {
          const reason = `Dry-run mode: would fill the ${fieldKey} field with the configured value.`;
          this.actionRecorder.recordSkipped(
            "fill_field",
            { fieldKey, value },
            reason,
          );
          this.addDecision(
            `Dry-run mode: would fill ${fieldKey} with "${value}".`,
          );
          return;
        }

        await this.actionRecorder.record(
          "fill_field",
          { fieldKey, value },
          async () => {
            const summary = await this.fillField(fieldKey, value);
            this.filledFieldSummaries[fieldKey] = summary;
          },
        );
        return;
      }
      case "verify_fields":
        if (this.config.runtime.dryRun) {
          const reason =
            "Dry-run mode: would verify the typed values after filling, but no fields were modified.";
          this.actionRecorder.recordSkipped("verify_fields", {}, reason);
          this.addDecision(reason);
          return;
        }

        await this.actionRecorder.record("verify_fields", {}, async () => {
          await this.verifyFilledFields();
        });
        return;
      case "submit_form": {
        const selectors = this.readStringArrayPayload(step, "selectors");
        const labels = this.readStringArrayPayload(step, "labels");
        const successTexts = this.readStringArrayPayload(step, "successTexts");

        if (this.config.runtime.dryRun) {
          const reason =
            "Dry-run mode: would submit the form and verify the resulting toast.";
          this.actionRecorder.recordSkipped(
            "submit_form",
            { selectors, labels, successTexts },
            reason,
          );
          this.addDecision(reason);
          return;
        }

        await this.runNonCriticalStep("submit_form", async () => {
          await this.actionRecorder.record(
            "submit_form",
            { selectors, labels, successTexts },
            async () => {
              await this.submitForm(selectors, labels, successTexts);
            },
          );
        });
        return;
      }
      default:
        throw new Error(`Unsupported plan step: ${String(step.tool)}`);
    }
  }

  private async runNonCriticalStep(
    label: string,
    operation: () => Promise<void>,
  ): Promise<void> {
    try {
      await operation();
    } catch (error) {
      const message = `${label} failed, but the agent continued: ${
        error instanceof Error ? error.message : String(error)
      }`;

      this.nonCriticalFailures.push(message);
      this.warnings.push(message);
      this.logger.warn("A non-critical step failed.", {
        label,
        error,
      });
    }
  }

  private async detectRequiredFields(): Promise<void> {
    const task = this.requireTask();
    const maxScrollSteps = this.config.runtime.maxScrollSteps;

    for (
      let scrollStepIndex = 0;
      scrollStepIndex <= maxScrollSteps;
      scrollStepIndex += 1
    ) {
      this.logger.info("Running progressive field detection cycle.", {
        scrollStepIndex,
        maxScrollSteps,
      });

      if (!this.detectedFields.primary) {
        const primary = await this.getDetector().tryDetectField(
          task.fieldTargets.primary,
          { scrollStepIndex },
        );

        if (primary) {
          this.detectedFields.primary = primary;
          this.memory.setDetectedField(
            "primary",
            toDetectedFieldSnapshot(
              "primary",
              task.fieldTargets.primary.friendlyName,
              primary,
            ),
          );
          this.addDecision(primary.decisionReason);
        }
      }

      if (!this.detectedFields.description) {
        const description = await this.getDetector().tryDetectField(
          task.fieldTargets.description,
          { scrollStepIndex },
        );

        if (description) {
          this.detectedFields.description = description;
          this.memory.setDetectedField(
            "description",
            toDetectedFieldSnapshot(
              "description",
              task.fieldTargets.description.friendlyName,
              description,
            ),
          );
          this.addDecision(description.decisionReason);
        }
      }

      if (this.detectedFields.primary && this.detectedFields.description) {
        return;
      }

      if (scrollStepIndex < maxScrollSteps) {
        await this.performDetectionScroll(scrollStepIndex + 1);
      }
    }

    throw new ElementNotFoundError("Unable to detect both required form fields.", {
      primaryDetected: Boolean(this.detectedFields.primary),
      descriptionDetected: Boolean(this.detectedFields.description),
      maxScrollSteps,
    });
  }

  private async performDetectionScroll(nextStepIndex: number): Promise<void> {
    this.addDecision(
      `Fields not fully visible yet, so the agent scrolled down and retried detection at step ${nextStepIndex}.`,
    );
    await this.scroll(this.config.runtime.scrollStepPixels);
  }

  private async fillField(
    fieldKey: FieldKey,
    requestedValue: string,
  ): Promise<FilledFieldSummary> {
    const target = this.requireTask().fieldTargets[fieldKey];
    const detected =
      this.detectedFields[fieldKey] ?? (await this.detectField(target));

    this.detectedFields[fieldKey] = detected;
    this.memory.setDetectedField(
      fieldKey,
      toDetectedFieldSnapshot(fieldKey, target.friendlyName, detected),
    );

    const value =
      fieldKey === "description"
        ? await this.fitValueToValidationLimit(detected.locator, requestedValue)
        : requestedValue;

    for (let attempt = 1; attempt <= this.config.retries.fill; attempt += 1) {
      try {
        await this.interactWithField(fieldKey, detected, value);

        const finalValue = await this.readFieldValue(detected.locator);

        if (finalValue.trim() !== value.trim()) {
          throw new Error("Field value verification failed after typing.");
        }

        const summary: FilledFieldSummary = {
          fieldKey,
          strategy: detected.strategy,
          descriptor: detected.descriptor,
          confidenceLevel: detected.confidenceLevel,
          confidenceScore: detected.confidenceScore,
          value,
        };

        this.addDecision(
          `${target.friendlyName} filled successfully using ${detected.strategy} (${detected.confidenceLevel} confidence, ${detected.confidenceScore}/100).`,
        );
        return summary;
      } catch (error) {
        this.logger.warn("Field interaction attempt failed.", {
          fieldKey,
          strategy: detected.strategy,
          attempt,
          error,
        });

        if (attempt === this.config.retries.fill) {
          throw new FieldInteractionError(
            "Unable to fill the target field after retries.",
            {
              fieldKey,
              strategy: detected.strategy,
              descriptor: detected.descriptor,
            },
            error,
          );
        }

        await this.recoverFieldInteraction(detected);
      }
    }

    throw new FieldInteractionError("Field interaction exhausted all retries.", {
      fieldKey,
    });
  }

  private async interactWithField(
    fieldKey: FieldKey,
    detected: DetectedElement,
    value: string,
  ): Promise<void> {
    if (detected.requiresCoordinateFallback && detected.coordinates) {
      this.addDecision(
        `${fieldKey} field interaction is using fallback coordinate click at (${Math.round(
          detected.coordinates.x,
        )}, ${Math.round(detected.coordinates.y)}).`,
      );
      await this.click_on_screen(detected.coordinates.x, detected.coordinates.y);
      await this.send_keys(value, this.page);
      return;
    }

    await scrollLocatorIntoView(
      detected.locator,
      this.page,
      this.logger,
      this.config.retries.scroll,
    );

    await this.focusField(fieldKey, detected);
    await this.typeIntoField(detected, value);
  }

  private async focusField(
    fieldKey: FieldKey,
    detected: DetectedElement,
  ): Promise<void> {
    try {
      if (fieldKey === "primary" && detected.coordinates) {
        await this.double_click(detected.coordinates);
        return;
      }

      await detected.locator.click({
        timeout: this.config.actionTimeoutMs,
      });
    } catch (error) {
      this.logger.warn("Direct field click failed; attempting coordinate recovery.", {
        fieldKey,
        strategy: detected.strategy,
        error,
      });

      if (!detected.coordinates) {
        throw error;
      }

      await this.click_on_screen(detected.coordinates.x, detected.coordinates.y);
      this.addDecision(
        `${fieldKey} field click was recovered by using the field bounding-box center.`,
      );
    }
  }

  private async typeIntoField(
    detected: DetectedElement,
    value: string,
  ): Promise<void> {
    try {
      await this.send_keys(value, detected.locator);
    } catch (error) {
      this.logger.warn("send_keys failed; clearing the field and retrying once.", {
        strategy: detected.strategy,
        descriptor: detected.descriptor,
        error,
      });

      await detected.locator.fill("");
      await this.send_keys(value, detected.locator);
    }
  }

  private async recoverFieldInteraction(
    detected: DetectedElement,
  ): Promise<void> {
    await scrollLocatorIntoView(
      detected.locator,
      this.page,
      this.logger,
      this.config.retries.scroll,
    ).catch((error: unknown) => {
      this.logger.warn("Recovery scroll failed during field interaction.", {
        strategy: detected.strategy,
        error,
      });
    });

    if (detected.coordinates) {
      await this.click_on_screen(
        detected.coordinates.x,
        detected.coordinates.y,
      ).catch((error: unknown) => {
        this.logger.warn("Recovery click failed during field interaction.", {
          strategy: detected.strategy,
          error,
        });
      });
    }
  }

  private async verifyFilledFields(): Promise<void> {
    const verificationFields = this.getVerificationFields();

    this.verificationReport = await this.verifier.verifyFieldsWithRetry(
      verificationFields,
      async (fieldKey) => {
        await this.reapplyFieldValue(fieldKey);
      },
      this.config.retries.verification,
    );

    if (!this.verificationReport.succeeded) {
      throw new FieldInteractionError(
        "Field verification failed even after one retry.",
        {
          failures: this.verificationReport.failures,
        },
      );
    }

    this.addDecision(
      this.verificationReport.retried
        ? "Field verification succeeded after one recovery retry."
        : "Field verification succeeded on the first attempt.",
    );
  }

  private getVerificationFields(): Array<{
    fieldKey: FieldKey;
    locator: Locator;
    expectedValue: string;
  }> {
    const primary = this.detectedFields.primary;
    const description = this.detectedFields.description;
    const primarySummary = this.filledFieldSummaries.primary;
    const descriptionSummary = this.filledFieldSummaries.description;

    if (!primary || !description || !primarySummary || !descriptionSummary) {
      throw new FieldInteractionError(
        "Cannot verify fields because the detection or fill state is incomplete.",
      );
    }

    return [
      {
        fieldKey: "primary",
        locator: primary.locator,
        expectedValue: primarySummary.value,
      },
      {
        fieldKey: "description",
        locator: description.locator,
        expectedValue: descriptionSummary.value,
      },
    ];
  }

  private async reapplyFieldValue(fieldKey: FieldKey): Promise<void> {
    const detected = this.detectedFields[fieldKey];
    const summary = this.filledFieldSummaries[fieldKey];

    if (!detected || !summary) {
      throw new FieldInteractionError(
        "Cannot recover a field because its detection state is missing.",
        { fieldKey },
      );
    }

    await this.interactWithField(fieldKey, detected, summary.value);
  }

  private async submitForm(
    selectors: string[],
    labels: string[],
    successTexts: string[],
  ): Promise<void> {
    const submitButton = await this.findSubmitButton(selectors, labels);
    await submitButton.scrollIntoViewIfNeeded();
    await submitButton.click({ timeout: this.config.actionTimeoutMs });
    this.formSubmitted = true;

    const evidence = await this.verifySubmission(successTexts);
    this.submissionVerified = true;
    this.addDecision(
      `Submission verified by detecting success feedback: ${evidence}.`,
    );
  }

  private async findSubmitButton(
    selectors: string[],
    labels: string[],
  ): Promise<Locator> {
    for (const selector of selectors) {
      const locator = this.page.locator(selector).first();

      try {
        await locator.waitFor({
          state: "visible",
          timeout: Math.min(
            this.config.actionTimeoutMs,
            this.config.runtime.formFieldWaitTimeoutMs,
          ),
        });
        this.addDecision(`Submit button found by CSS selector ${selector}.`);
        return locator;
      } catch {
        continue;
      }
    }

    for (const label of labels) {
      const locator = this.page.getByRole("button", {
        name: new RegExp(`^${escapeRegExp(label)}$`, "i"),
      });

      try {
        await locator.first().waitFor({
          state: "visible",
          timeout: Math.min(
            this.config.actionTimeoutMs,
            this.config.runtime.formFieldWaitTimeoutMs,
          ),
        });
        this.addDecision(`Submit button found by role/name "${label}".`);
        return locator.first();
      } catch {
        continue;
      }
    }

    throw new ElementNotFoundError("Unable to locate the submit button.", {
      selectors,
      labels,
    });
  }

  private async verifySubmission(successTexts: string[]): Promise<string> {
    const deadline = Date.now() + this.config.runtime.submitVerificationTimeoutMs;
    const expectedFieldValues = Object.values(this.filledFieldSummaries).map(
      (field) => field.value,
    );

    while (Date.now() <= deadline) {
      const toastText = await this.page
        .locator("[data-sonner-toast]")
        .filter({
          hasText: successTexts[0] ?? "",
        })
        .first()
        .textContent()
        .catch(() => null);

      const bodyText = await this.page.locator("body").innerText().catch(() => "");

      const successDetected = successTexts.some((text) => bodyText.includes(text));
      const valuesDetected = expectedFieldValues.every((value) =>
        bodyText.includes(value),
      );

      if (successDetected && valuesDetected) {
        return toastText?.trim() || successTexts[0] || "submission text detected";
      }

      await this.page.waitForTimeout(250);
    }

    throw new SubmissionVerificationError(
      "Form submission could not be verified from toast or result text.",
      {
        successTexts,
        expectedFieldValues,
        timeoutMs: this.config.runtime.submitVerificationTimeoutMs,
      },
    );
  }

  private shouldSkipScreenshot(label: string): boolean {
    if (this.config.runtime.dryRun) {
      return [
        "04-fields-filled",
        "05-verification-success",
        "06-submitted",
      ].includes(label);
    }

    if (label === "06-submitted" && !this.submissionVerified) {
      return true;
    }

    return false;
  }

  private skipReasonForLabel(label: string): string {
    if (label === "04-fields-filled") {
      return "Dry-run mode: form filling was skipped, so 04-fields-filled was not captured.";
    }

    if (label === "05-verification-success") {
      return "Dry-run mode: verification was skipped, so 05-verification-success was not captured.";
    }

    if (label === "06-submitted") {
      if (this.config.runtime.dryRun) {
        return "Dry-run mode: submission was skipped, so 06-submitted was not captured.";
      }

      return "Submit verification did not complete, so 06-submitted was not captured.";
    }

    return "Screenshot skipped by runtime mode.";
  }

  private async fitValueToValidationLimit(
    locator: Locator,
    requestedValue: string,
  ): Promise<string> {
    const maxLength = await this.detectMaxLength(locator);

    if (maxLength && requestedValue.length > maxLength) {
      this.logger.warn("Description value exceeded field max length and was trimmed.", {
        requestedLength: requestedValue.length,
        maxLength,
      });
      return requestedValue.slice(0, maxLength);
    }

    return requestedValue;
  }

  private async detectMaxLength(locator: Locator): Promise<number | null> {
    const maxLengthAttribute = await locator.getAttribute("maxlength");

    if (maxLengthAttribute) {
      const parsed = Number(maxLengthAttribute);

      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }

    const propertyValue = await locator
      .evaluate((element) => {
        if ("maxLength" in element && typeof element.maxLength === "number") {
          return element.maxLength > 0 ? element.maxLength : null;
        }

        return null;
      })
      .catch(() => null);

    if (typeof propertyValue === "number" && propertyValue > 0) {
      return propertyValue;
    }

    const nearbyText = await locator
      .evaluate((element) => element.closest("form")?.textContent ?? "")
      .catch(() => "");

    const counterMatch = nearbyText.match(/(\d+)\s*\/\s*(\d+)\s*characters/i);

    if (counterMatch) {
      const parsed = Number(counterMatch[2]);
      return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
  }

  private async readFieldValue(locator: Locator): Promise<string> {
    return locator.evaluate((element) => {
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement
      ) {
        return element.value;
      }

      return "";
    });
  }

  private determineCompletionStatus(): AgentFinalStatus {
    const requiredChecksPassed = this.browserOpenedSuccessfully &&
      this.navigationSucceeded &&
      Boolean(this.detectedFields.primary) &&
      Boolean(this.detectedFields.description) &&
      (this.config.runtime.dryRun || this.areFieldsFilled()) &&
      (this.config.runtime.dryRun || this.verificationReport.succeeded);

    if (!requiredChecksPassed) {
      return "FAILED";
    }

    if (this.nonCriticalFailures.length > 0) {
      return "PARTIAL_SUCCESS";
    }

    return "SUCCESS";
  }

  private areFieldsFilled(): boolean {
    return Boolean(
      this.filledFieldSummaries.primary && this.filledFieldSummaries.description,
    );
  }

  private get page(): Page {
    if (!this.session) {
      throw new BrowserLaunchError(
        "Browser session is not available. Call open_browser first.",
      );
    }

    return this.session.page;
  }

  private getDetector(): ElementDetector {
    if (!this.detector) {
      throw new BrowserLaunchError(
        "Element detector is not initialized because the browser is not open.",
      );
    }

    return this.detector;
  }

  private requireTask(): FillFormTaskDefinition {
    if (!this.currentTask) {
      throw new Error("No task has been assigned to the automation agent.");
    }

    return this.currentTask;
  }

  private addDecision(decision: string): void {
    this.decisionLog.push(decision);
    this.logger.info("Decision recorded.", { decision });
  }

  private buildRunResult(
    startedAt: number,
    finalStatus: AgentFinalStatus,
    errorMessage?: string,
  ): AgentRunResult {
    const filledFields = (["primary", "description"] as const)
      .map((fieldKey) => this.filledFieldSummaries[fieldKey])
      .filter((field): field is FilledFieldSummary => Boolean(field));
    const executionReport = this.actionRecorder.getExecutionReport();

    return {
      taskName: this.requireTask().name,
      runId: this.config.runId,
      targetUrl: this.requireTask().url,
      logFilePath: this.config.logFilePath,
      screenshotDirectory: this.config.screenshotDir,
      browserOpenedSuccessfully: this.browserOpenedSuccessfully,
      navigationSucceeded: this.navigationSucceeded,
      firstFieldDetected: Boolean(this.detectedFields.primary),
      descriptionFieldDetected: Boolean(this.detectedFields.description),
      fieldsFilled: !this.config.runtime.dryRun && this.areFieldsFilled(),
      submitRequested: this.config.runtime.submit,
      formSubmitted: this.formSubmitted,
      submissionVerified: this.submissionVerified,
      dryRun: this.config.runtime.dryRun,
      screenshotPaths: [...this.screenshotPaths],
      totalExecutionTimeMs: Date.now() - startedAt,
      finalStatus,
      actions: executionReport.actions,
      executionReport,
      decisionLog: [...this.decisionLog],
      filledFields,
      verification: this.verificationReport,
      memoryState: this.memory.snapshot(),
      warnings: [...this.warnings],
      completedAt: new Date().toISOString(),
      errorMessage,
    };
  }

  private readStringPayload(step: AgentPlanStep, key: string): string {
    const value = step.payload?.[key];

    if (typeof value !== "string") {
      throw new Error(`Expected payload key "${key}" to be a string.`);
    }

    return value;
  }

  private readStringArrayPayload(step: AgentPlanStep, key: string): string[] {
    const value = step.payload?.[key];

    if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) {
      throw new Error(`Expected payload key "${key}" to be a string array.`);
    }

    return value;
  }

  private readFieldKeyPayload(step: AgentPlanStep, key: string): FieldKey {
    const value = step.payload?.[key];

    if (value === "primary" || value === "description") {
      return value;
    }

    throw new Error(`Expected payload key "${key}" to contain a valid field key.`);
  }
}
