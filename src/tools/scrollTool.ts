import { Locator, Page } from "playwright";

import { TimeoutAutomationError } from "../utils/errors";
import { Logger } from "../utils/logger";

export interface ScrollOptions {
  pixels: number;
  retries?: number;
  waitAfterMs?: number;
}

export async function scroll(
  page: Page,
  options: ScrollOptions,
  logger: Logger,
): Promise<number> {
  const pixels = options.pixels;
  const retries = options.retries ?? 1;
  const waitAfterMs = options.waitAfterMs ?? 300;

  let lastScrollY = await page.evaluate(() => window.scrollY);

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    await page.mouse.wheel(0, pixels);
    await page.waitForTimeout(waitAfterMs);

    const currentScrollY = await page.evaluate(() => window.scrollY);

    if (currentScrollY !== lastScrollY) {
      logger.info("Scroll executed successfully.", {
        attempt,
        pixels,
        currentScrollY,
      });
      return currentScrollY;
    }

    logger.warn("Scroll attempt did not change the viewport position.", {
      attempt,
      pixels,
      currentScrollY,
    });

    lastScrollY = currentScrollY;
  }

  throw new TimeoutAutomationError("Scrolling did not move the page after retries.", {
    pixels,
    retries,
  });
}

export async function scrollLocatorIntoView(
  locator: Locator,
  page: Page,
  logger: Logger,
  retries = 3,
): Promise<void> {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);

      if (await locator.isVisible()) {
        logger.info("Locator is visible after scroll into view.", { attempt });
        return;
      }
    } catch (error) {
      logger.warn("Locator scroll into view attempt failed.", {
        attempt,
        error,
      });
    }
  }

  throw new TimeoutAutomationError("Unable to scroll locator into view.", {
    retries,
  });
}
