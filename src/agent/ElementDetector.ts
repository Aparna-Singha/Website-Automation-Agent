import { Locator, Page } from "playwright";

import { AppConfig } from "../config/config";
import { getLocatorCenter } from "../tools/mouseTool";
import { scrollLocatorIntoView } from "../tools/scrollTool";
import { ElementNotFoundError } from "../utils/errors";
import { Logger } from "../utils/logger";

export type SupportedInputKind = "input" | "textarea";

export interface FieldTargetDefinition {
  key: string;
  friendlyName: string;
  labels: string[];
  placeholders: string[];
  cssSelectors: string[];
  xpaths: string[];
  nearbyText: string[];
  preferredKinds: SupportedInputKind[];
}

export type DetectionStrategy =
  | "accessible-label"
  | "accessible-role"
  | "placeholder"
  | "css-selector"
  | "xpath"
  | "text-proximity"
  | "coordinate-fallback";

export type DetectionConfidenceLevel =
  | "HIGH"
  | "MEDIUM"
  | "FALLBACK"
  | "LAST_RESORT";

export interface DetectionContext {
  scrollStepIndex?: number;
}

export interface DetectedElement {
  locator: Locator;
  strategy: DetectionStrategy;
  descriptor: string;
  decisionReason: string;
  confidenceLevel: DetectionConfidenceLevel;
  confidenceScore: number;
  foundAfterScrolling: boolean;
  scrollStepIndex: number;
  requiresCoordinateFallback: boolean;
  coordinates?: {
    x: number;
    y: number;
  };
}

interface BrowserDetectionResult {
  domIndex: number;
  x: number;
  y: number;
  reason: string;
}

interface StrategyConfidence {
  confidenceLevel: DetectionConfidenceLevel;
  confidenceScore: number;
}

const strategyConfidenceMap: Record<
  DetectionStrategy,
  StrategyConfidence
> = {
  "accessible-label": {
    confidenceLevel: "HIGH",
    confidenceScore: 98,
  },
  "accessible-role": {
    confidenceLevel: "HIGH",
    confidenceScore: 92,
  },
  placeholder: {
    confidenceLevel: "HIGH",
    confidenceScore: 95,
  },
  "css-selector": {
    confidenceLevel: "MEDIUM",
    confidenceScore: 78,
  },
  xpath: {
    confidenceLevel: "MEDIUM",
    confidenceScore: 74,
  },
  "text-proximity": {
    confidenceLevel: "FALLBACK",
    confidenceScore: 55,
  },
  "coordinate-fallback": {
    confidenceLevel: "LAST_RESORT",
    confidenceScore: 35,
  },
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toStrategyLabel(strategy: DetectionStrategy): string {
  switch (strategy) {
    case "accessible-label":
      return "label strategy";
    case "accessible-role":
      return "accessible role strategy";
    case "placeholder":
      return "placeholder strategy";
    case "css-selector":
      return "CSS selector strategy";
    case "xpath":
      return "XPath strategy";
    case "text-proximity":
      return "nearby text proximity strategy";
    case "coordinate-fallback":
      return "fallback coordinate strategy";
  }
}

export class ElementDetector {
  constructor(
    private readonly page: Page,
    private readonly logger: Logger,
    private readonly config: AppConfig,
  ) {}

  public async detectField(
    target: FieldTargetDefinition,
    context: DetectionContext = {},
  ): Promise<DetectedElement> {
    const result = await this.tryDetectField(target, context);

    if (result) {
      return result;
    }

    throw new ElementNotFoundError("Unable to locate the requested form field.", {
      field: target.friendlyName,
      labels: target.labels,
      placeholders: target.placeholders,
      scrollStepIndex: context.scrollStepIndex ?? 0,
    });
  }

  public async tryDetectField(
    target: FieldTargetDefinition,
    context: DetectionContext = {},
  ): Promise<DetectedElement | null> {
    const strategies: Array<
      (
        fieldTarget: FieldTargetDefinition,
        detectionContext: DetectionContext,
      ) => Promise<DetectedElement | null>
    > = [
      this.detectByAccessibleLabel.bind(this),
      this.detectByAccessibleRole.bind(this),
      this.detectByPlaceholder.bind(this),
      this.detectByCssSelector.bind(this),
      this.detectByXPath.bind(this),
      this.detectByTextProximity.bind(this),
      this.detectByCoordinateFallback.bind(this),
    ];

    for (
      let attempt = 1;
      attempt <= this.config.retries.elementDetection;
      attempt += 1
    ) {
      this.logger.info("Attempting intelligent field detection.", {
        field: target.friendlyName,
        attempt,
        scrollStepIndex: context.scrollStepIndex ?? 0,
      });

      for (const strategy of strategies) {
        const result = await strategy(target, context);

        if (result) {
          this.logger.info("Field detected successfully.", {
            field: target.friendlyName,
            strategy: result.strategy,
            descriptor: result.descriptor,
            confidenceLevel: result.confidenceLevel,
            confidenceScore: result.confidenceScore,
            decisionReason: result.decisionReason,
            attempt,
            scrollStepIndex: result.scrollStepIndex,
          });

          return result;
        }
      }

      if (attempt < this.config.retries.elementDetection) {
        await this.page.waitForTimeout(250);
      }
    }

    return null;
  }

  private async detectByAccessibleLabel(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    for (const label of target.labels) {
      const locator = this.page.getByLabel(label, { exact: true });
      const result = await this.prepareDetectionResult(
        locator,
        target,
        context,
        "accessible-label",
        `label="${label}"`,
      );

      if (result) {
        return result;
      }
    }

    return null;
  }

  private async detectByAccessibleRole(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    for (const label of target.labels) {
      const locator = this.page.getByRole("textbox", {
        name: new RegExp(`^${escapeRegExp(label)}$`, "i"),
      });
      const result = await this.prepareDetectionResult(
        locator,
        target,
        context,
        "accessible-role",
        `textbox[name="${label}"]`,
      );

      if (result) {
        return result;
      }
    }

    return null;
  }

  private async detectByPlaceholder(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    for (const placeholder of target.placeholders) {
      const locator = this.page.getByPlaceholder(placeholder, { exact: true });
      const result = await this.prepareDetectionResult(
        locator,
        target,
        context,
        "placeholder",
        `placeholder="${placeholder}"`,
      );

      if (result) {
        return result;
      }
    }

    return null;
  }

  private async detectByCssSelector(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    for (const selector of target.cssSelectors) {
      const locator = this.page.locator(selector);
      const result = await this.prepareDetectionResult(
        locator,
        target,
        context,
        "css-selector",
        selector,
      );

      if (result) {
        return result;
      }
    }

    return null;
  }

  private async detectByXPath(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    for (const selector of target.xpaths) {
      const locator = this.page.locator(`xpath=${selector}`);
      const result = await this.prepareDetectionResult(
        locator,
        target,
        context,
        "xpath",
        selector,
      );

      if (result) {
        return result;
      }
    }

    return null;
  }

  private async detectByTextProximity(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    const result = await this.page.evaluate<
      BrowserDetectionResult | null,
      FieldTargetDefinition
    >((fieldTarget) => {
      const normalize = (value: string): string =>
        value.replace(/\s+/g, " ").trim().toLowerCase();

      const hints = [
        ...fieldTarget.labels,
        ...fieldTarget.placeholders,
        ...fieldTarget.nearbyText,
      ].map(normalize);

      const visibleControls = Array.from(
        document.querySelectorAll("input, textarea"),
      )
        .map((element, domIndex) => ({ element, domIndex }))
        .filter(({ element }) => {
          const tagName = element.tagName.toLowerCase();

          if (
            fieldTarget.preferredKinds.length > 0 &&
            !fieldTarget.preferredKinds.includes(tagName as SupportedInputKind)
          ) {
            return false;
          }

          if (
            element instanceof HTMLInputElement &&
            ["hidden", "checkbox", "radio"].includes(element.type)
          ) {
            return false;
          }

          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element as HTMLElement);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden"
          );
        });

      let bestMatch:
        | {
            domIndex: number;
            x: number;
            y: number;
            score: number;
            reason: string;
          }
        | null = null;

      for (const { element, domIndex } of visibleControls) {
        const rect = element.getBoundingClientRect();
        const tagName = element.tagName.toLowerCase();
        const id = element.getAttribute("id") ?? "";
        const name = element.getAttribute("name") ?? "";
        const placeholder = element.getAttribute("placeholder") ?? "";
        const ariaLabel = element.getAttribute("aria-label") ?? "";

        const labelTexts = new Set<string>();

        const labelCollection =
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement
            ? element.labels
            : null;

        if (labelCollection) {
          for (const label of Array.from(labelCollection)) {
            const text = normalize(label.textContent ?? "");

            if (text) {
              labelTexts.add(text);
            }
          }
        }

        if (id) {
          for (const label of Array.from(document.querySelectorAll("label"))) {
            if ((label as HTMLLabelElement).htmlFor === id) {
              const text = normalize(label.textContent ?? "");

              if (text) {
                labelTexts.add(text);
              }
            }
          }
        }

        const previousSiblingText = normalize(
          element.previousElementSibling?.textContent ?? "",
        );

        if (previousSiblingText) {
          labelTexts.add(previousSiblingText);
        }

        const nearbyContainerText = normalize(
          element.closest("form, section, article, div")?.textContent ?? "",
        );

        const searchableTexts = [
          ...labelTexts,
          normalize(placeholder),
          normalize(ariaLabel),
          normalize(name),
          normalize(id),
          nearbyContainerText,
        ].filter((value) => value.length > 0);

        let score = 0;
        let matchedReason = `visible ${tagName} proximity scan`;

        for (const hint of hints) {
          if (hint.length === 0) {
            continue;
          }

          for (const text of searchableTexts) {
            if (text === hint) {
              score += 100;
              matchedReason = `nearby text exact match "${hint}"`;
            } else if (text.includes(hint)) {
              score += 70;
              matchedReason = `nearby text partial match "${hint}"`;
            }
          }
        }

        if (score >= 60 && (!bestMatch || score > bestMatch.score)) {
          bestMatch = {
            domIndex,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            score,
            reason: matchedReason,
          };
        }
      }

      return bestMatch
        ? {
            domIndex: bestMatch.domIndex,
            x: bestMatch.x,
            y: bestMatch.y,
            reason: bestMatch.reason,
          }
        : null;
    }, target);

    if (!result) {
      return null;
    }

    return this.prepareDetectionResult(
      this.page.locator("input, textarea").nth(result.domIndex),
      target,
      context,
      "text-proximity",
      result.reason,
      {
        x: result.x,
        y: result.y,
      },
    );
  }

  private async detectByCoordinateFallback(
    target: FieldTargetDefinition,
    context: DetectionContext,
  ): Promise<DetectedElement | null> {
    const result = await this.page.evaluate<
      BrowserDetectionResult | null,
      FieldTargetDefinition
    >((fieldTarget) => {
      const normalize = (value: string): string =>
        value.replace(/\s+/g, " ").trim().toLowerCase();

      const hints = [
        ...fieldTarget.labels,
        ...fieldTarget.placeholders,
        ...fieldTarget.nearbyText,
      ].map(normalize);

      const controls = Array.from(document.querySelectorAll("input, textarea"))
        .map((element, domIndex) => ({
          element,
          domIndex,
          rect: element.getBoundingClientRect(),
          tagName: element.tagName.toLowerCase(),
        }))
        .filter(({ element, rect, tagName }) => {
          if (
            fieldTarget.preferredKinds.length > 0 &&
            !fieldTarget.preferredKinds.includes(tagName as SupportedInputKind)
          ) {
            return false;
          }

          if (
            element instanceof HTMLInputElement &&
            ["hidden", "checkbox", "radio"].includes(element.type)
          ) {
            return false;
          }

          const style = window.getComputedStyle(element as HTMLElement);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden"
          );
        });

      const anchors = Array.from(
        document.querySelectorAll("label, legend, p, span, div, h2, h3"),
      )
        .map((element) => ({
          text: normalize(element.textContent ?? ""),
          rect: element.getBoundingClientRect(),
          visible: (() => {
            const style = window.getComputedStyle(element as HTMLElement);
            const rect = element.getBoundingClientRect();
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== "none" &&
              style.visibility !== "hidden"
            );
          })(),
        }))
        .filter(
          ({ text, visible }) =>
            visible &&
            text.length > 0 &&
            hints.some((hint) => text.includes(hint)),
        );

      let bestMatch:
        | {
            domIndex: number;
            x: number;
            y: number;
            score: number;
            reason: string;
          }
        | null = null;

      for (const control of controls) {
        const attributeText = normalize(
          [
            control.element.getAttribute("aria-label") ?? "",
            control.element.getAttribute("placeholder") ?? "",
            control.element.getAttribute("name") ?? "",
            control.element.getAttribute("id") ?? "",
          ].join(" "),
        );

        const attributeBoost = hints.some((hint) => attributeText.includes(hint))
          ? -60
          : 0;

        for (const anchor of anchors) {
          const verticalGap = Math.abs(control.rect.top - anchor.rect.bottom);
          const horizontalGap = Math.abs(control.rect.left - anchor.rect.left);
          const score = verticalGap + horizontalGap + attributeBoost;

          if (!bestMatch || score < bestMatch.score) {
            bestMatch = {
              domIndex: control.domIndex,
              x: control.rect.left + control.rect.width / 2,
              y: control.rect.top + control.rect.height / 2,
              score,
              reason: `nearest bounding box to anchor text "${anchor.text}"`,
            };
          }
        }
      }

      return bestMatch
        ? {
            domIndex: bestMatch.domIndex,
            x: bestMatch.x,
            y: bestMatch.y,
            reason: bestMatch.reason,
          }
        : null;
    }, target);

    if (!result) {
      return null;
    }

    return this.prepareDetectionResult(
      this.page.locator("input, textarea").nth(result.domIndex),
      target,
      context,
      "coordinate-fallback",
      result.reason,
      {
        x: result.x,
        y: result.y,
      },
    );
  }

  private async prepareDetectionResult(
    locatorSource: Locator,
    target: FieldTargetDefinition,
    context: DetectionContext,
    strategy: DetectionStrategy,
    descriptor: string,
    preferredCoordinates?: {
      x: number;
      y: number;
    },
  ): Promise<DetectedElement | null> {
    const locator = await this.pickUsableLocator(locatorSource, target);

    if (!locator) {
      return null;
    }

    try {
      await scrollLocatorIntoView(
        locator,
        this.page,
        this.logger,
        this.config.retries.scroll,
      );
    } catch {
      return null;
    }

    const center = preferredCoordinates ?? (await getLocatorCenter(locator)) ?? undefined;
    const scrollStepIndex = context.scrollStepIndex ?? 0;
    const foundAfterScrolling = scrollStepIndex > 0;
    const confidence = strategyConfidenceMap[strategy];
    const scrollSuffix = foundAfterScrolling
      ? ` after scrolling ${scrollStepIndex} step(s)`
      : "";
    const coordinateSuffix =
      strategy === "coordinate-fallback"
        ? " with fallback coordinate click available"
        : "";

    const decisionReason = `${target.friendlyName} detected using ${toStrategyLabel(
      strategy,
    )} via ${descriptor} with ${confidence.confidenceLevel} confidence (${confidence.confidenceScore}/100)${scrollSuffix}${coordinateSuffix}.`;

    return {
      locator,
      strategy,
      descriptor,
      decisionReason,
      confidenceLevel: confidence.confidenceLevel,
      confidenceScore: confidence.confidenceScore,
      foundAfterScrolling,
      scrollStepIndex,
      requiresCoordinateFallback: strategy === "coordinate-fallback",
      coordinates: center,
    };
  }

  private async pickUsableLocator(
    locatorSource: Locator,
    target: FieldTargetDefinition,
  ): Promise<Locator | null> {
    let count = 0;

    try {
      count = await locatorSource.count();
    } catch {
      return null;
    }

    const maxCandidates = Math.min(count, 8);

    for (let index = 0; index < maxCandidates; index += 1) {
      const candidate = locatorSource.nth(index);

      try {
        await candidate.waitFor({
          state: "visible",
          timeout: Math.min(
            this.config.actionTimeoutMs,
            this.config.runtime.formFieldWaitTimeoutMs,
          ),
        });
      } catch {
        continue;
      }

      const tagName = await candidate
        .evaluate((element) => element.tagName.toLowerCase())
        .catch(() => "");

      if (
        target.preferredKinds.length > 0 &&
        !target.preferredKinds.includes(tagName as SupportedInputKind)
      ) {
        continue;
      }

      if (tagName === "input") {
        const inputType = await candidate
          .evaluate((element) =>
            element instanceof HTMLInputElement ? element.type : "",
          )
          .catch(() => "");

        if (["hidden", "checkbox", "radio"].includes(inputType)) {
          continue;
        }
      }

      return candidate;
    }

    return null;
  }
}
