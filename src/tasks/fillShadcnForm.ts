import { AutomationAgent } from "../agent/AutomationAgent";
import type { FieldTargetDefinition } from "../agent/ElementDetector";
import { Planner, type FillFormTaskDefinition } from "../agent/Planner";
import type { AgentRunResult } from "../agent/types";
import type { AppConfig } from "../config/config";
import { Logger } from "../utils/logger";

export const shadcnFormTargets: Record<"primary" | "description", FieldTargetDefinition> =
  {
    primary: {
      key: "primary",
      friendlyName: "First field",
      labels: ["Name", "Bug Title", "Title"],
      placeholders: [
        "Enter your name",
        "Login button not working on mobile",
        "Bug title",
        "Title",
      ],
      cssSelectors: [
        'input[name="name"]',
        'input[id="name"]',
        'input[name="title"]',
        'input[id="title"]',
        "#form-rhf-demo-title",
        'input[aria-label*="title" i]',
        'input[placeholder*="title" i]',
        "input[type='text']",
      ],
      xpaths: [
        "//label[contains(normalize-space(.), 'Name')]/following::*[self::input or self::textarea][1]",
        "//label[contains(normalize-space(.), 'Bug Title')]/following::*[self::input or self::textarea][1]",
        "//label[contains(normalize-space(.), 'Title')]/following::*[self::input or self::textarea][1]",
      ],
      nearbyText: [
        "Bug Report",
        "Provide a concise title for your bug report",
      ],
      preferredKinds: ["input"],
    },
    description: {
      key: "description",
      friendlyName: "Description field",
      labels: ["Description"],
      placeholders: [
        "I'm having an issue with the login button on mobile.",
        "Include steps to reproduce, expected behavior, and what actually happened.",
        "Describe the issue",
      ],
      cssSelectors: [
        'textarea[name="description"]',
        'textarea[id="description"]',
        "#form-rhf-demo-description",
        'textarea[aria-label*="description" i]',
        "textarea",
      ],
      xpaths: [
        "//label[contains(normalize-space(.), 'Description')]/following::*[self::textarea or self::input][1]",
        "//*[contains(normalize-space(.), 'Description')]/following::*[self::textarea][1]",
      ],
      nearbyText: [
        "0/100 characters",
        "Include steps to reproduce",
      ],
      preferredKinds: ["textarea"],
    },
  };

export function createFillShadcnFormTask(
  config: AppConfig,
): FillFormTaskDefinition {
  return {
    name: "fill-shadcn-react-hook-form",
    url: config.targetUrl,
    fieldTargets: shadcnFormTargets,
    formReadySelectors: [
      "#form-rhf-demo-title",
      "#form-rhf-demo-description",
      'input[name="title"]',
      'textarea[name="description"]',
    ],
    submitButtonSelectors: [
      'button[form="form-rhf-demo"]',
      'button[type="submit"]',
    ],
    submitButtonLabels: ["Submit", "Save", "Save Preferences"],
    submissionSuccessTexts: ["You submitted the following values"],
    values: {
      primary: config.formValues.firstField,
      description: config.formValues.description,
    },
  };
}

export async function fillShadcnForm(
  config: AppConfig,
  logger: Logger,
): Promise<AgentRunResult> {
  const planner = new Planner();
  const agent = new AutomationAgent(config, logger, planner);
  const task = createFillShadcnFormTask(config);

  return agent.runTask(task);
}
