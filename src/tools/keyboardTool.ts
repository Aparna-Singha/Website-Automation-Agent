import { Locator, Page } from "playwright";

import { Logger } from "../utils/logger";

export interface SendKeysOptions {
  clearExisting?: boolean;
  delayMs?: number;
}

function isLocator(value: Page | Locator): value is Locator {
  return !("keyboard" in value);
}

async function clearFocusedField(page: Page): Promise<void> {
  await page.keyboard.press("Control+A").catch(() => undefined);
  await page.keyboard.press("Meta+A").catch(() => undefined);
  await page.keyboard.press("Backspace").catch(() => undefined);
}

export async function sendKeys(
  target: Page | Locator,
  text: string,
  logger: Logger,
  options: SendKeysOptions = {},
): Promise<void> {
  const { clearExisting = true, delayMs = 20 } = options;

  if (isLocator(target)) {
    await target.focus();

    if (clearExisting) {
      await target.press("Control+A").catch(() => undefined);
      await target.press("Meta+A").catch(() => undefined);
      await target.press("Backspace").catch(() => undefined);
    }

    await target.type(text, { delay: delayMs });
    logger.info("Keys sent to locator.", {
      textLength: text.length,
    });
    return;
  }

  if (clearExisting) {
    await clearFocusedField(target);
  }

  await target.keyboard.type(text, { delay: delayMs });
  logger.info("Keys sent to active element.", {
    textLength: text.length,
  });
}
