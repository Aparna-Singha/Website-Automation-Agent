import { Browser, BrowserContext, Page, chromium } from "playwright";

import { AppConfig } from "../config/config";
import {
  BrowserLaunchError,
  FormReadinessError,
  NavigationError,
  TimeoutAutomationError,
} from "../utils/errors";
import { Logger } from "../utils/logger";

export interface BrowserSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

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
    logger.info("Waiting for target form selectors to become visible.", {
      selectors: filteredSelectors,
      timeoutMs,
    });

    await page.waitForSelector(combinedSelector, {
      state: "visible",
      timeout: timeoutMs,
    });

    logger.info("Target form selectors detected and visible.", {
      selectors: filteredSelectors,
    });
  } catch (error) {
    throw new FormReadinessError(
      "Timed out while waiting for target form selectors to be available.",
      {
        selectors: filteredSelectors,
        timeoutMs,
      },
      error,
    );
  }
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
