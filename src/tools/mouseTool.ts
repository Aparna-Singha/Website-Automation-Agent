import { Locator, Page } from "playwright";

import { Logger } from "../utils/logger";

export interface ScreenPoint {
  x: number;
  y: number;
}

export async function clickOnScreen(
  page: Page,
  x: number,
  y: number,
  logger: Logger,
): Promise<void> {
  await page.mouse.click(x, y);
  logger.info("Mouse click executed.", { x, y });
}

export async function doubleClick(
  page: Page,
  x: number,
  y: number,
  logger: Logger,
): Promise<void> {
  await page.mouse.dblclick(x, y);
  logger.info("Mouse double click executed.", { x, y });
}

export async function getLocatorCenter(
  locator: Locator,
): Promise<ScreenPoint | null> {
  const box = await locator.boundingBox();

  if (!box) {
    return null;
  }

  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}
