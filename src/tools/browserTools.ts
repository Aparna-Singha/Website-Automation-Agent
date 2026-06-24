import { Browser, BrowserContext, Page, chromium } from "playwright";

import { AppConfig } from "../config/config";
import {
  BrowserLaunchError,
  NavigationError,
  TimeoutAutomationError,
} from "../utils/errors";
import { Logger } from "../utils/logger";

export interface BrowserSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

const readinessFallbackTexts = [
  "React Hook Form",
  "Bug Report",
  "Description",
  "Submit",
];

export async function openBrowser(
  config: AppConfig,
  logger: Logger,
): Promise<BrowserSession> {
  try {
    const browser = await chromium.launch({
      headless: config.headless,
      slowMo: config.slowMoMs > 0 ? config.slowMoMs : undefined,
    });

    const context = await browser.newContext({
      viewport: config.viewport,
    });

    const page = await context.newPage();
    page.setDefaultNavigationTimeout(config.navigationTimeoutMs);
    page.setDefaultTimeout(config.actionTimeoutMs);

    logger.info("Browser launched successfully.", {
      headless: config.headless,
      viewport: config.viewport,
    });

    return { browser, context, page };
  } catch (error) {
    throw new BrowserLaunchError(
      "Failed to launch Playwright Chromium browser.",
      {
        headless: config.headless,
      },
      error,
    );
  }
}

export async function navigateToUrl(
  page: Page,
  url: string,
  timeoutMs: number,
  logger: Logger,
): Promise<void> {
  try {
    logger.info("Navigating to target URL.", { url });

    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });

    if (response && !response.ok()) {
      throw new NavigationError("Target URL returned a non-success status.", {
        url,
        status: response.status(),
        statusText: response.statusText(),
      });
    }

    await page
      .waitForLoadState("networkidle", { timeout: Math.min(timeoutMs, 15_000) })
      .catch(() => {
        logger.warn(
          "Page did not reach networkidle before the timeout window; continuing with DOM content.",
          { url },
        );
      });

    logger.info("Navigation completed.", {
      url,
      status: response?.status() ?? "unknown",
    });
  } catch (error) {
    if (error instanceof NavigationError) {
      throw error;
    }

    if (
      error instanceof Error &&
      `${error.name} ${error.message}`.toLowerCase().includes("timeout")
    ) {
      throw new TimeoutAutomationError(
        "Timed out while navigating to the target URL.",
        { url, timeoutMs },
        error,
      );
    }

    throw new NavigationError("Failed to navigate to the target URL.", { url }, error);
  }
}

export async function waitForFormSelectors(
  page: Page,
  selectors: string[],
  timeoutMs: number,
  logger: Logger,
): Promise<void> {
  const filteredSelectors = selectors.filter((selector) => selector.trim().length > 0);

  if (filteredSelectors.length === 0) {
    return;
  }

  const combinedSelector = filteredSelectors.join(", ");

  try {
    logger.info("Trying exact form selectors first for fast readiness confirmation.", {
      selectors: filteredSelectors,
      timeoutMs,
    });

    await page.waitForSelector(combinedSelector, {
      state: "visible",
      timeout: timeoutMs,
    });

    logger.info("Exact selector readiness succeeded.", {
      selectors: filteredSelectors,
    });

    logger.info(
      "Intelligent detection will continue with semantic and fallback strategies after exact selector readiness.",
    );
    return;
  } catch (error) {
    logger.warn(
      "Exact selector readiness failed; falling back to broad page readiness instead of failing early.",
      {
        selectors: filteredSelectors,
        timeoutMs,
        error,
      },
    );
  }

  const broadReadinessSucceeded = await waitForBroadPageReadiness(
    page,
    timeoutMs,
    logger,
  );

  if (broadReadinessSucceeded) {
    logger.info(
      "Broad page readiness succeeded. Intelligent detection will continue even though exact selectors were unavailable.",
    );
    return;
  }

  logger.warn(
    "Broad page readiness could not fully confirm the expected content, but intelligent detection will continue because field detection is the real source of truth.",
    {
      readinessFallbackTexts,
    },
  );
}

async function waitForBroadPageReadiness(
  page: Page,
  timeoutMs: number,
  logger: Logger,
): Promise<boolean> {
  try {
    await page.locator("body").waitFor({
      state: "visible",
      timeout: Math.min(timeoutMs, 5_000),
    });

    logger.info("Broad page readiness fallback confirmed that body is visible.");
  } catch (error) {
    logger.warn(
      "Broad page readiness fallback could not confirm body visibility before the timeout window.",
      {
        timeoutMs,
        error,
      },
    );
    return false;
  }

  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    const matchedText = readinessFallbackTexts.find((text) =>
      bodyText.includes(text),
    );

    if (matchedText) {
      logger.info("Broad page readiness succeeded from visible page text.", {
        matchedText,
      });
      return true;
    }

    await page.waitForTimeout(250);
  }

  logger.warn(
    "Broad page readiness fallback did not find the expected page text within the timeout window.",
    {
      readinessFallbackTexts,
      timeoutMs,
    },
  );

  return false;
}

export async function closeBrowser(
  session: BrowserSession | undefined,
  logger: Logger,
): Promise<void> {
  if (!session) {
    return;
  }

  await session.context.close().catch((error: unknown) => {
    logger.warn("Failed to close browser context cleanly.", { error });
  });

  await session.browser.close().catch((error: unknown) => {
    logger.warn("Failed to close browser cleanly.", { error });
  });

  logger.info("Browser session closed.");
}
