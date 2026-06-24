import type { FieldTargetDefinition } from "./ElementDetector";

export type FieldKey = "primary" | "description";

export type AgentToolName =
  | "open_browser"
  | "navigate_to_url"
  | "wait_for_form_fields"
  | "take_screenshot"
  | "detect_form_fields"
  | "fill_field"
  | "verify_fields"
  | "submit_form";

export interface FillFormTaskDefinition {
  name: string;
  url: string;
  fieldTargets: Record<FieldKey, FieldTargetDefinition>;
  values: Record<FieldKey, string>;
  formReadySelectors: string[];
  submitButtonSelectors: string[];
  submitButtonLabels: string[];
  submissionSuccessTexts: string[];
}

export interface AgentPlanStep {
  id: string;
  tool: AgentToolName;
  description: string;
  payload?: Record<string, unknown>;
}

export class Planner {
  public buildPlan(
    task: FillFormTaskDefinition,
    options: {
      submit: boolean;
    },
  ): AgentPlanStep[] {
    const steps: AgentPlanStep[] = [
      {
        id: "open-browser",
        tool: "open_browser",
        description: "Launch a Chromium browser for the automation session.",
      },
      {
        id: "browser-opened-screenshot",
        tool: "take_screenshot",
        description:
          "Capture the initial browser-opened state for the run report.",
        payload: {
          label: "01-browser-opened",
        },
      },
      {
        id: "navigate-to-target-page",
        tool: "navigate_to_url",
        description: "Navigate to the target shadcn React Hook Form page.",
        payload: {
          url: task.url,
        },
      },
      {
        id: "wait-for-form-fields",
        tool: "wait_for_form_fields",
        description:
          "Try exact form selectors first, then fall back to broader page readiness before detection begins.",
        payload: {
          selectors: task.formReadySelectors,
        },
      },
      {
        id: "page-loaded-screenshot",
        tool: "take_screenshot",
        description:
          "Capture the loaded target page before element detection starts.",
        payload: {
          label: "02-page-loaded",
        },
      },
      {
        id: "detect-form-fields",
        tool: "detect_form_fields",
        description:
          "Detect the required fields using semantic selectors, fallback strategies, and scrolling retries.",
      },
      {
        id: "form-detected-screenshot",
        tool: "take_screenshot",
        description:
          "Capture the page after both required form fields are detected.",
        payload: {
          label: "03-form-detected",
        },
      },
      {
        id: "fill-primary-field",
        tool: "fill_field",
        description:
          "Fill the first text field, supporting Name, Bug Title, or Title.",
        payload: {
          fieldKey: "primary",
          value: task.values.primary,
        },
      },
      {
        id: "fill-description-field",
        tool: "fill_field",
        description:
          "Fill the description field while respecting validation limits.",
        payload: {
          fieldKey: "description",
          value: task.values.description,
        },
      },
      {
        id: "fields-filled-screenshot",
        tool: "take_screenshot",
        description: "Capture the form after the fields have been filled.",
        payload: {
          label: "04-fields-filled",
        },
      },
      {
        id: "verify-fields",
        tool: "verify_fields",
        description:
          "Verify that both fields contain the expected values and retry once if needed.",
      },
      {
        id: "verification-success-screenshot",
        tool: "take_screenshot",
        description:
          "Capture the verified form state after successful validation of typed values.",
        payload: {
          label: "05-verification-success",
        },
      },
    ];

    if (options.submit) {
      steps.push({
        id: "submit-form",
        tool: "submit_form",
        description: "Submit the target form and verify the success feedback.",
        payload: {
          selectors: task.submitButtonSelectors,
          labels: task.submitButtonLabels,
          successTexts: task.submissionSuccessTexts,
        },
      });
      steps.push({
        id: "submitted-screenshot",
        tool: "take_screenshot",
        description:
          "Capture the submitted state after the success result is visible.",
        payload: {
          label: "06-submitted",
        },
      });
    }

    return steps;
  }
}
